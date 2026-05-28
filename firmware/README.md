# PyroSentry firmware

## Required libraries (Arduino Library Manager)

| Library | Author |
| --- | --- |
| `ESP32Servo` | Kevin Harrington / John K. Bennett |
| `ArduinoJson` | Benoit Blanchon |

Everything else (`WiFi`, `HTTPClient`, `WiFiClientSecure`) ships with the ESP32 Arduino core — no Firebase library needed. We hit the Realtime Database REST API directly.

## Board setup (Arduino IDE)

1. **File → Preferences → Additional boards URL:**
   `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
2. **Tools → Board → Boards Manager** → install **esp32** by Espressif.
3. **Tools → Board → ESP32 Dev Module**.
4. **Tools → Upload Speed → 921600** (drop to 115200 if uploads fail).

## Configure

Open [`firmware.ino`](firmware.ino) and set:

```cpp
const char* WIFI_SSID     = "your-wifi";
const char* WIFI_PASSWORD = "your-pass";

// From the Firebase console -> databaseURL.
// Strip "https://" and the trailing "/" -- just the host.
const char* FIREBASE_HOST = "your-project-default-rtdb.asia-southeast1.firebasedatabase.app";

// Optional. Leave empty if your DB rules are public (test mode).
const char* FIREBASE_AUTH = "";
```

If your flame sensor's digital output is HIGH on detection (some boards are inverted), flip:

```cpp
const int FLAME_ACTIVE_LEVEL = LOW;   // or HIGH
```

## Pin map

| Function | ESP32 pin |
| --- | --- |
| IR flame sensor digital out | GPIO 33 |
| Servo signal | GPIO 13 |
| Buzzer + | GPIO 32 |
| TB6612FNG AIN1 | GPIO 26 |
| TB6612FNG AIN2 | GPIO 27 |
| TB6612FNG STBY | GPIO 14 |
| TB6612FNG PWMA | 3V3 (full speed) |
| TB6612FNG A01/A02 | water pump |

## Firebase setup (one-time)

1. <https://console.firebase.google.com> → Add project (skip Analytics).
2. **Build → Realtime Database → Create**, pick a region, start in **Test mode**.
3. **Rules** tab, paste, **Publish**:
   ```json
   {
     "rules": {
       "status":  { ".read": true, ".write": true },
       "control": { ".read": true, ".write": true },
       "logs":    { ".read": true, ".write": true }
     }
   }
   ```
4. **Project settings → Your apps → `</>`** to register a web app — copy that `firebaseConfig` block into `docs/js/firebase-config.js`.

## Flashing

Upload, then **Tools → Serial Monitor @ 115200**. You should see:

```
[PyroSentry] boot
[WiFi] Connecting to ...
[WiFi] Online @ 192.168.x.x
[FB] Host: your-project-default-rtdb.asia-southeast1.firebasedatabase.app
[PyroSentry] ready
```

Then open the dashboard — the status pill goes green and telemetry starts streaming.

## Data shape

**`/status` (ESP32 → DB, every 250 ms):**
```json
{
  "angle": 87, "fire": false, "fireAngle": -1,
  "pump": false, "buzzer": false, "mode": "auto",
  "uptime": 312, "totalFires": 1, "totalPumpRuns": 1,
  "pumpRuntimeMs": 4250, "rssi": -54, "freeHeap": 218400,
  "ip": "192.168.1.42", "t": 1717000000000
}
```

**`/control` (dashboard → DB, polled by ESP32 every 400 ms):**
```json
{
  "autoMode": true,
  "manualAngle": 90,
  "manualPump": false,
  "manualBuzzer": false,
  "resetAt": 1717000000000,
  "requestedAt": 1717000000000
}
```

**`/logs/<auto-key>` (ESP32 → DB, on events):**
```json
{ "lvl": "fire", "msg": "Flame detected at 47°", "t": 1717000000000 }
```

## Troubleshooting

- **`[WiFi] Failed`** — wrong SSID/password, or the ESP32 can't see the AP. Try a phone hotspot to confirm the board itself is fine.
- **Status pill stays on "Connecting…"** — open the serial monitor; if you see no `[FB]` errors but the dashboard is silent, double-check that `FIREBASE_HOST` matches *exactly* what's in `docs/js/firebase-config.js → databaseURL`. They must be the same project.
- **`fbPut` returns 401 / 403** — your Realtime Database rules aren't public. Use the test-mode rules above or set `FIREBASE_AUTH` to a database secret.
- **"Always detecting fire"** — flip `FLAME_ACTIVE_LEVEL` to `HIGH`.
- **Servo jitters at boot** — keep the servo on its own 5 V if you can; the sketch already calls `ESP32PWM::allocateTimer(0)`. If you swap the servo pin, allocate a different timer index.
- **Pump never spins** — TB6612FNG `STBY` must be HIGH; the sketch handles this. Confirm the motor supply (VM) is 5–6 V with shared ground.
