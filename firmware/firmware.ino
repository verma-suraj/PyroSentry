/*
 * PyroSentry - ESP32 Fire Detection & Suppression Bot
 * ----------------------------------------------------
 * Servo sweeps 0-180 with an IR flame sensor on top.
 * When fire is detected the sweep halts, the buzzer
 * sounds, and the TB6612FNG drives a water pump.
 *
 * Telemetry is pushed to Firebase Realtime Database
 * over HTTPS. The dashboard subscribes via the Firebase
 * JS SDK, which uses a streaming WebSocket internally,
 * so updates feel instant. This setup works straight
 * from the GitHub Pages HTTPS URL with no mixed-content
 * issues.
 *
 * Database layout:
 *   /status       <- ESP32 writes telemetry (overwrite, ~5 Hz)
 *   /control      <- Dashboard writes desired state; ESP32 reads (~3 Hz)
 *   /logs/<auto>  <- ESP32 appends event log entries
 *
 * Libraries (install via Arduino Library Manager):
 *   - ESP32Servo
 *   - ArduinoJson       by Benoit Blanchon
 * (No Firebase library needed - we use the REST API
 *  via the built-in WiFiClientSecure + HTTPClient.)
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>

// ===================== USER CONFIG =====================
const char* WIFI_SSID     = "surajverma";
const char* WIFI_PASSWORD = "987654321";

// Firebase Realtime Database host. Same project as the
// Smart EV Charger app - we just live under a different
// subtree (see FB_BASE below).
const char* FIREBASE_HOST = "smart-ev-charger-90cea-default-rtdb.asia-southeast1.firebasedatabase.app";

// Optional database secret (legacy auth token). Leave empty
// for test-mode rules. With test-mode rules below this works
// out of the box.
const char* FIREBASE_AUTH = "";

// All PyroSentry data lives under this path so the EV
// charger app's /status, /control, /logs aren't touched.
// Must match DB_PREFIX in docs/js/firebase-config.js.
#define FB_BASE "/pyrosentry"

// Flame sensor: most KY-026 / IR flame modules pull the
// digital pin LOW when a flame is detected. If yours is
// inverted, flip the value below.
const int FLAME_ACTIVE_LEVEL = LOW;

// Sweep timing (ms per degree). Lower = faster sweep.
const int SWEEP_STEP_DELAY_MS = 25;

// How long to keep pumping after the flame disappears.
const unsigned long PUMP_HOLDOVER_MS = 4000;

// Firebase write/read cadence
const unsigned long STATUS_PUSH_MS  = 250;   // status PUT
const unsigned long CONTROL_POLL_MS = 400;   // control GET

// ===================== PIN MAP ========================
#define PIN_IR_SENSOR   33
#define PIN_SERVO       13
#define PIN_BUZZER      32
#define PIN_MOTOR_AIN1  26
#define PIN_MOTOR_AIN2  27
#define PIN_MOTOR_STBY  14

// ===================== STATE ==========================
Servo scanServo;
WiFiClientSecure fbClient;
HTTPClient       fbHttp;

int   currentAngle = 0;
bool  sweepForward = true;
bool  fireDetected = false;
int   fireAngle    = -1;
bool  pumpActive   = false;
bool  buzzerActive = false;
bool  autoMode     = true;

unsigned long lastSweepStep   = 0;
unsigned long fireSeenAt      = 0;
unsigned long lastStatusPush  = 0;
unsigned long lastControlPoll = 0;
unsigned long bootMillis      = 0;
unsigned long lastResetAt     = 0;  // server timestamp last applied

unsigned int totalFires        = 0;
unsigned int totalPumpRuns     = 0;
unsigned long totalPumpRuntime = 0;
unsigned long pumpStartedAt    = 0;

// ===================== HARDWARE HELPERS ===============
void setPump(bool on) {
  if (on && !pumpActive) {
    pumpStartedAt = millis();
    totalPumpRuns++;
  } else if (!on && pumpActive) {
    totalPumpRuntime += (millis() - pumpStartedAt);
  }
  pumpActive = on;
  digitalWrite(PIN_MOTOR_STBY, on ? HIGH : LOW);
  digitalWrite(PIN_MOTOR_AIN1, on ? HIGH : LOW);
  digitalWrite(PIN_MOTOR_AIN2, LOW);
}

void setBuzzer(bool on) {
  buzzerActive = on;
  digitalWrite(PIN_BUZZER, on ? HIGH : LOW);
}

void moveServo(int angle) {
  angle = constrain(angle, 0, 180);
  currentAngle = angle;
  scanServo.write(angle);
}

// ===================== WIFI ===========================
void connectWifi() {
  Serial.print("[WiFi] Connecting to ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  unsigned long started = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - started < 30000) {
    delay(400);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("[WiFi] Online @ ");
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("[WiFi] Failed - running offline");
  }
}

// ===================== FIREBASE (REST) ================
String fbUrl(const char* path) {
  String u = "https://";
  u += FIREBASE_HOST;
  u += path;
  u += ".json";
  if (FIREBASE_AUTH && strlen(FIREBASE_AUTH) > 0) {
    u += "?auth=";
    u += FIREBASE_AUTH;
  }
  return u;
}

bool fbPut(const char* path, const String& json) {
  if (WiFi.status() != WL_CONNECTED) return false;
  fbHttp.setReuse(true);
  fbHttp.begin(fbClient, fbUrl(path));
  fbHttp.addHeader("Content-Type", "application/json");
  int code = fbHttp.sendRequest("PUT", (uint8_t*)json.c_str(), json.length());
  fbHttp.end();
  return code >= 200 && code < 300;
}

bool fbGet(const char* path, String& out) {
  if (WiFi.status() != WL_CONNECTED) return false;
  fbHttp.setReuse(true);
  fbHttp.begin(fbClient, fbUrl(path));
  int code = fbHttp.GET();
  bool ok = (code == 200);
  if (ok) out = fbHttp.getString();
  fbHttp.end();
  return ok;
}

bool fbPost(const char* path, const String& json) {
  if (WiFi.status() != WL_CONNECTED) return false;
  fbHttp.setReuse(true);
  fbHttp.begin(fbClient, fbUrl(path));
  fbHttp.addHeader("Content-Type", "application/json");
  int code = fbHttp.POST(json);
  fbHttp.end();
  return code >= 200 && code < 300;
}

// ===================== STATUS PUSH ====================
void pushStatus() {
  StaticJsonDocument<384> doc;
  doc["angle"]           = currentAngle;
  doc["fire"]            = fireDetected;
  doc["fireAngle"]       = fireAngle;
  doc["pump"]            = pumpActive;
  doc["buzzer"]          = buzzerActive;
  doc["mode"]            = autoMode ? "auto" : "manual";
  doc["uptime"]          = (millis() - bootMillis) / 1000;
  doc["totalFires"]      = totalFires;
  doc["totalPumpRuns"]   = totalPumpRuns;
  doc["pumpRuntimeMs"]   = totalPumpRuntime + (pumpActive ? (millis() - pumpStartedAt) : 0);
  doc["rssi"]            = WiFi.RSSI();
  doc["freeHeap"]        = ESP.getFreeHeap();
  doc["ip"]              = WiFi.localIP().toString();
  // server timestamp marker - dashboard uses this for "last seen"
  JsonObject ts = doc.createNestedObject("t");
  ts[".sv"] = "timestamp";

  String body;
  serializeJson(doc, body);
  fbPut(FB_BASE "/status", body);
}

// ===================== LOG PUSH =======================
void pushLog(const char* level, const String& msg) {
  StaticJsonDocument<192> doc;
  doc["lvl"] = level;
  doc["msg"] = msg;
  JsonObject ts = doc.createNestedObject("t");
  ts[".sv"] = "timestamp";

  String body;
  serializeJson(doc, body);
  fbPost(FB_BASE "/logs", body);
}

// ===================== CONTROL POLL ===================
void pollControl() {
  String resp;
  if (!fbGet(FB_BASE "/control", resp)) return;
  if (resp.length() == 0 || resp == "null") return;

  StaticJsonDocument<384> doc;
  if (deserializeJson(doc, resp)) return;

  bool newAuto = doc["autoMode"] | true;
  autoMode = newAuto;

  int   wantAngle  = doc["manualAngle"]  | 90;
  bool  wantPump   = doc["manualPump"]   | false;
  bool  wantBuzz   = doc["manualBuzzer"] | false;

  if (!autoMode) {
    moveServo(wantAngle);
    setPump(wantPump);
    setBuzzer(wantBuzz);
  }

  // One-shot reset: dashboard writes resetAt = serverTimestamp().
  // ESP32 applies once per new timestamp.
  unsigned long resetAt = doc["resetAt"] | 0UL;
  if (resetAt > 0 && resetAt != lastResetAt) {
    lastResetAt = resetAt;
    totalFires = 0;
    totalPumpRuns = 0;
    totalPumpRuntime = 0;
    pushLog("info", "Stats cleared from dashboard");
    Serial.println("[CTRL] stats reset");
  }
}

// ===================== SETUP/LOOP =====================
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[PyroSentry] boot");

  pinMode(PIN_IR_SENSOR, INPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_MOTOR_AIN1, OUTPUT);
  pinMode(PIN_MOTOR_AIN2, OUTPUT);
  pinMode(PIN_MOTOR_STBY, OUTPUT);
  setPump(false);
  setBuzzer(false);

  ESP32PWM::allocateTimer(0);
  scanServo.setPeriodHertz(50);
  scanServo.attach(PIN_SERVO, 500, 2400);
  moveServo(0);

  connectWifi();

  fbClient.setInsecure();   // skip cert validation - fine for test mode

  Serial.print("[FB] Host: ");
  Serial.println(FIREBASE_HOST);

  bootMillis = millis();
  pushLog("info", "PyroSentry online");
  Serial.println("[PyroSentry] ready");
}

void loop() {
  bool flameNow = (digitalRead(PIN_IR_SENSOR) == FLAME_ACTIVE_LEVEL);

  if (autoMode) {
    if (flameNow) {
      if (!fireDetected) {
        fireDetected = true;
        fireAngle    = currentAngle;
        totalFires++;
        Serial.printf("[FIRE] @ %d deg\n", fireAngle);
        pushLog("fire", String("Flame detected at ") + fireAngle + String((char)0xC2) + String((char)0xB0));
      }
      fireSeenAt = millis();
      if (!pumpActive)  { setPump(true);  pushLog("pump", "Pump engaged"); }
      if (!buzzerActive) setBuzzer(true);
    } else if (fireDetected && (millis() - fireSeenAt > PUMP_HOLDOVER_MS)) {
      Serial.println("[FIRE] cleared");
      fireDetected = false;
      fireAngle    = -1;
      if (pumpActive)  { setPump(false);  pushLog("info", "Pump disengaged"); }
      if (buzzerActive) setBuzzer(false);
      pushLog("clear", "Area clear, sweep resumed");
    }

    if (!fireDetected && (millis() - lastSweepStep >= SWEEP_STEP_DELAY_MS)) {
      lastSweepStep = millis();
      currentAngle += sweepForward ? 1 : -1;
      if (currentAngle >= 180) { currentAngle = 180; sweepForward = false; }
      if (currentAngle <= 0)   { currentAngle = 0;   sweepForward = true;  }
      scanServo.write(currentAngle);
    }
  } else {
    if (flameNow != fireDetected) {
      fireDetected = flameNow;
      if (flameNow) {
        fireAngle = currentAngle;
        totalFires++;
        pushLog("fire", String("Manual: flame at ") + currentAngle);
      } else {
        fireAngle = -1;
      }
    }
  }

  if (millis() - lastStatusPush >= STATUS_PUSH_MS) {
    lastStatusPush = millis();
    pushStatus();
  }
  if (millis() - lastControlPoll >= CONTROL_POLL_MS) {
    lastControlPoll = millis();
    pollControl();
  }
}
