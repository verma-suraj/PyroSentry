/*
 * PyroSentry - ESP32 Fire Detection & Suppression Bot
 * ----------------------------------------------------
 * Servo sweeps 0-180 with an IR flame sensor on top.
 * When fire is detected the sweep halts, the buzzer
 * sounds, and the TB6612FNG drives a water pump.
 * State is streamed to a browser dashboard over
 * WebSocket so the UI looks far more advanced than
 * the hardware actually is.
 *
 * Libraries (install via Arduino Library Manager):
 *   - ESP32Servo
 *   - WebSockets        by Markus Sattler
 *   - ArduinoJson       by Benoit Blanchon
 */

#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>
#include <ArduinoJson.h>
#include <ESP32Servo.h>

// ===================== USER CONFIG =====================
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";

// Flame sensor: most KY-026 / IR flame modules pull the
// digital pin LOW when a flame is detected. If yours is
// inverted, flip the value below.
const int FLAME_ACTIVE_LEVEL = LOW;

// Sweep timing (ms per degree). Lower = faster sweep.
const int SWEEP_STEP_DELAY_MS = 25;

// How long to keep pumping after the flame disappears.
const unsigned long PUMP_HOLDOVER_MS = 4000;

// ===================== PIN MAP ========================
#define PIN_IR_SENSOR   33
#define PIN_SERVO       13
#define PIN_BUZZER      32
#define PIN_MOTOR_AIN1  26
#define PIN_MOTOR_AIN2  27
#define PIN_MOTOR_STBY  14
// TB6612FNG PWMA is tied to 3V3 -> motor always full speed
// when AIN1/AIN2 are driven.

// ===================== STATE ==========================
Servo scanServo;
WebServer http(80);
WebSocketsServer ws(81);

int   currentAngle = 0;
bool  sweepForward = true;
bool  fireDetected = false;
int   fireAngle    = -1;
bool  pumpActive   = false;
bool  buzzerActive = false;
bool  autoMode     = true;
int   manualAngle  = 90;

unsigned long lastSweepStep   = 0;
unsigned long fireSeenAt      = 0;
unsigned long lastBroadcast   = 0;
unsigned long bootMillis      = 0;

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

// ===================== WEBSOCKET ======================
void broadcastState() {
  StaticJsonDocument<384> doc;
  doc["type"]            = "state";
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

  String payload;
  serializeJson(doc, payload);
  ws.broadcastTXT(payload);
}

void handleCommand(uint8_t client, const String& msg) {
  StaticJsonDocument<256> doc;
  if (deserializeJson(doc, msg)) return;

  const char* cmd = doc["cmd"];
  if (!cmd) return;

  if      (strcmp(cmd, "mode") == 0)   { autoMode = doc["auto"] | true; }
  else if (strcmp(cmd, "angle") == 0)  { manualAngle = doc["value"] | 90; if (!autoMode) moveServo(manualAngle); }
  else if (strcmp(cmd, "pump") == 0)   { if (!autoMode) setPump(doc["on"] | false); }
  else if (strcmp(cmd, "buzzer") == 0) { if (!autoMode) setBuzzer(doc["on"] | false); }
  else if (strcmp(cmd, "reset") == 0)  {
    totalFires = 0;
    totalPumpRuns = 0;
    totalPumpRuntime = 0;
  }
  else if (strcmp(cmd, "ping") == 0) {
    StaticJsonDocument<64> pong;
    pong["type"] = "pong";
    String out;
    serializeJson(pong, out);
    ws.sendTXT(client, out);
  }

  broadcastState();
}

void onWsEvent(uint8_t client, WStype_t type, uint8_t* payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED: {
      Serial.printf("[WS] Client %u connected\n", client);
      broadcastState();
      break;
    }
    case WStype_DISCONNECTED:
      Serial.printf("[WS] Client %u disconnected\n", client);
      break;
    case WStype_TEXT: {
      String msg = String((char*)payload);
      handleCommand(client, msg);
      break;
    }
    default: break;
  }
}

// ===================== HTTP (info page) ===============
void handleRoot() {
  String html = "<!doctype html><meta charset=utf-8>"
                "<title>PyroSentry</title>"
                "<style>body{font-family:system-ui;background:#0a0e14;color:#e6f1ff;"
                "padding:40px;max-width:640px;margin:auto}h1{color:#ff6b35}"
                "a{color:#00d4ff}code{background:#1a1f2e;padding:2px 6px;border-radius:4px}</style>"
                "<h1>PyroSentry Node</h1>"
                "<p>This ESP32 is a PyroSentry firefighting node. Open the dashboard and connect to:</p>"
                "<p><code>ws://" + WiFi.localIP().toString() + ":81</code></p>"
                "<p>Dashboard: <a href='https://YOUR-USERNAME.github.io/PyroSentry/'>github.io/PyroSentry</a></p>";
  http.send(200, "text/html", html);
}

void handleStatusJson() {
  StaticJsonDocument<256> doc;
  doc["angle"]  = currentAngle;
  doc["fire"]   = fireDetected;
  doc["pump"]   = pumpActive;
  doc["mode"]   = autoMode ? "auto" : "manual";
  doc["uptime"] = (millis() - bootMillis) / 1000;
  String out;
  serializeJson(doc, out);
  http.send(200, "application/json", out);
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

  http.on("/", handleRoot);
  http.on("/status", handleStatusJson);
  http.begin();

  ws.begin();
  ws.onEvent(onWsEvent);

  bootMillis = millis();
  Serial.println("[PyroSentry] ready");
}

void loop() {
  http.handleClient();
  ws.loop();

  bool flameNow = (digitalRead(PIN_IR_SENSOR) == FLAME_ACTIVE_LEVEL);

  if (autoMode) {
    if (flameNow) {
      if (!fireDetected) {
        fireDetected = true;
        fireAngle    = currentAngle;
        totalFires++;
        Serial.printf("[FIRE] detected @ %d deg\n", fireAngle);
      }
      fireSeenAt = millis();
      setPump(true);
      setBuzzer(true);
    } else if (fireDetected && (millis() - fireSeenAt > PUMP_HOLDOVER_MS)) {
      Serial.println("[FIRE] cleared");
      fireDetected = false;
      fireAngle    = -1;
      setPump(false);
      setBuzzer(false);
    }

    if (!fireDetected && (millis() - lastSweepStep >= SWEEP_STEP_DELAY_MS)) {
      lastSweepStep = millis();
      currentAngle += sweepForward ? 1 : -1;
      if (currentAngle >= 180) { currentAngle = 180; sweepForward = false; }
      if (currentAngle <= 0)   { currentAngle = 0;   sweepForward = true;  }
      scanServo.write(currentAngle);
    }
  } else {
    // Manual mode - dashboard drives everything, but we
    // still surface the flame reading in telemetry.
    if (flameNow != fireDetected) {
      fireDetected = flameNow;
      if (flameNow) { fireAngle = currentAngle; totalFires++; }
      else          { fireAngle = -1; }
    }
  }

  if (millis() - lastBroadcast >= 100) {
    lastBroadcast = millis();
    broadcastState();
  }
}
