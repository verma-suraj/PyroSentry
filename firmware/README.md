# PyroSentry firmware

## Required libraries (Arduino Library Manager)

| Library | Author |
| --- | --- |
| `ESP32Servo` | Kevin Harrington / John K. Bennett |
| `WebSockets` | Markus Sattler |
| `ArduinoJson` | Benoit Blanchon |
| `PubSubClient` | Nick O'Leary |

## Board setup (Arduino IDE)

1. **File → Preferences → Additional boards URL:**
   `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`
2. **Tools → Board → Boards Manager** → install **esp32** by Espressif.
3. **Tools → Board → ESP32 Dev Module**.
4. **Tools → Upload Speed → 921600** (or 115200 if your USB cable is flaky).

## Configure

Open [`firmware.ino`](firmware.ino) and set:

```cpp
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
```

If your flame sensor's digital output is HIGH on detection (some boards are inverted), change:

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

## Flashing

Upload, then open **Tools → Serial Monitor @ 115200**. You'll see:

```
[PyroSentry] boot
[WiFi] Connecting to ...
[WiFi] Online @ 192.168.x.x
[PyroSentry] ready
```

Put that IP into the dashboard's **Connect** dialog.

## Transports

The firmware publishes the same state packet on **both** transports simultaneously, 10 Hz each:

| Transport | URL | When to use |
| --- | --- | --- |
| Local WebSocket | `ws://<esp-ip>:81/` | Same WiFi, dashboard opened over `http://` |
| MQTT (cloud) | `pyrosentry/<DEVICE_KEY>/state` on `broker.emqx.io` | Anywhere with internet, including GitHub Pages HTTPS |

The device key is a 6-char hex code derived from the ESP32 chip MAC. The firmware prints it in a big banner on boot. Override it by setting `DEVICE_KEY_OVERRIDE` at the top of the sketch.

## Protocol

**State (ESP32 → browser, 10 Hz):**
```json
{
  "type": "state",
  "angle": 87, "fire": false, "fireAngle": -1,
  "pump": false, "buzzer": false, "mode": "auto",
  "uptime": 312, "totalFires": 1, "totalPumpRuns": 1,
  "pumpRuntimeMs": 4250, "rssi": -54, "freeHeap": 218400,
  "ip": "192.168.1.42"
}
```

**Commands (browser → ESP32):**
```json
{ "cmd": "mode",   "auto": true|false }
{ "cmd": "angle",  "value": 0..180 }    // manual mode only
{ "cmd": "pump",   "on": true|false }   // manual mode only
{ "cmd": "buzzer", "on": true|false }   // manual mode only
{ "cmd": "reset" }
{ "cmd": "ping" }
```

## Troubleshooting

- **Servo jitters at boot** — ESP32Servo on some pins shares timers; the sketch already calls `allocateTimer(0)`. If you swap pins, allocate a different timer index.
- **Pump never spins** — TB6612FNG `STBY` must be HIGH for any output. The sketch handles this whenever the pump turns on.
- **"Always detecting fire"** — flip `FLAME_ACTIVE_LEVEL` to `HIGH`.
- **MQTT shows `Lost · no data` on the dashboard** — open the serial monitor and confirm you see `[MQTT] Connecting as ... ok`. If you see `fail (rc=-2)`, your WiFi blocks outbound port 1883; try a hotspot.
- **WS connects but no data** — confirm port `81` is reachable; some routers isolate IoT clients.
- **Two dashboards see each other's commands** — make sure each ESP32 has a unique device key (default behaviour, since the key is derived from the chip MAC).
