# PyroSentry

> **Autonomous fire-detection & suppression bot — ESP32 hardware + advanced web command center.**

PyroSentry is a small ESP32 project: a servo sweeps an IR flame sensor across 180°, and when a flame is spotted it halts on the bearing, fires up the buzzer and switches a water pump on through a TB6612FNG driver. The interesting bit isn't the hardware — it's the dashboard the bot streams its telemetry to.

| Component | Role |
| --- | --- |
| **ESP32** | Brain. Hosts WebSocket + HTTP server. |
| **SG90 / MG90 servo** | 180° scanning turret. |
| **IR / KY-026 flame sensor** | Detects flame as the head sweeps. |
| **TB6612FNG** | Drives the water pump. |
| **5V water pump** | Suppression. |
| **Active buzzer** | Audible alarm. |

## Live dashboard

Open `docs/index.html` directly, or host it on GitHub Pages and visit:

```
https://<your-username>.github.io/PyroSentry/
```

The dashboard runs in **demo mode** out of the box. Click **Connect** and pick one of two transports:

- **CLOUD (MQTT)** — Enter the ESP32's device key (printed on its serial monitor at boot). Both the bot and the dashboard bridge through `broker.emqx.io` over secure WebSockets, so this works straight from the GitHub Pages HTTPS URL, from any network, even from a phone. This is the recommended path.
- **LOCAL (WS)** — Enter the ESP32's IP address. Lower latency, but only works on the same WiFi and only when the dashboard is opened over `http://` (i.e. locally or from the ESP32 itself, not from the GitHub Pages HTTPS link).

### Features
- Animated 180° radar with fading target pings
- Pulsing fire alert banner with voice readout
- Auto / Manual mode toggle with on-screen and keyboard control
- Servo target slider, pump and buzzer overrides
- Real-time threat / pump / detection stat cards
- Detection heatmap (hits per bearing)
- Live RSSI + free-heap telemetry chart (Chart.js)
- Event log with timestamps
- Web Audio API alarm tones + speech synthesis announcements
- Cyberpunk military theme, mobile-responsive, installable as a PWA

## Pin map

| Function | ESP32 pin |
| --- | --- |
| IR flame sensor (digital out) | **GPIO 33** |
| Servo signal | **GPIO 13** |
| Buzzer + | **GPIO 32** |
| TB6612FNG `AIN1` | **GPIO 26** |
| TB6612FNG `AIN2` | **GPIO 27** |
| TB6612FNG `STBY` | **GPIO 14** |
| TB6612FNG `PWMA` | **3V3** (always-on, full speed) |
| TB6612FNG `A01`/`A02` | water pump leads |
| `VM` | pump supply (5–6V) |
| `VCC` | 3V3 (logic) |
| `GND` | common ground |

> The IR module's digital pin should be pulled **LOW** when flame is detected (default for KY-026 / most IR flame boards). If yours is inverted, change `FLAME_ACTIVE_LEVEL` in `firmware/firmware.ino`.

## Project layout

```
PyroSentry/
├── docs/                  GitHub Pages root (the dashboard)
│   ├── index.html
│   ├── manifest.json
│   ├── .nojekyll
│   ├── css/
│   └── js/
├── firmware/
│   ├── firmware.ino       ESP32 sketch
│   └── README.md
├── hardware/
│   ├── connections.md     Wiring guide
│   └── BOM.md             Bill of materials
├── _config.yml            GitHub Pages site config
└── README.md
```

## Quick start

1. **Wire it up.** See [hardware/connections.md](hardware/connections.md).
2. **Flash the firmware.**
   ```
   cd firmware
   # Open firmware.ino in Arduino IDE
   # Install: ESP32Servo, WebSockets (Markus Sattler), ArduinoJson, PubSubClient
   # Set WIFI_SSID / WIFI_PASSWORD at the top
   # Tools → Board → ESP32 Dev Module → Upload
   ```
3. Open **Tools → Serial Monitor @ 115200** and grab the **device key** the firmware prints:
   ```
   ==============================
     DEVICE KEY: A1B2C3
   ==============================
   ```
4. **Open the dashboard** (your GitHub Pages URL or `docs/index.html` locally).
5. Click **Connect → CLOUD (MQTT)**, paste the device key, hit **Connect**. You're live.

## Host it on GitHub Pages

1. Create a new repo and push this folder.
   ```
   git init
   git add .
   git commit -m "PyroSentry initial commit"
   git branch -M main
   git remote add origin https://github.com/<you>/PyroSentry.git
   git push -u origin main
   ```
2. Repo **Settings → Pages → Source: `main` / `/docs`** → Save.
3. After ~1 minute your dashboard is live at `https://<you>.github.io/PyroSentry/`.

> **Why two transports?** GitHub Pages forces HTTPS, but the ESP32's local WebSocket is plain `ws://`, which browsers block as mixed content. The MQTT path solves this — both sides talk to a public broker over secure WebSockets (`wss://`), so the GitHub Pages URL gets live telemetry from anywhere. The local WS path is kept around for low-latency on-network demos.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| **A** | Auto mode |
| **M** | Manual mode |
| **P** | Toggle pump (manual mode) |
| **←** / **→** | Aim servo ±5° (manual mode) |

## Tech stack

- **Firmware:** Arduino / C++ on ESP32, ESP32Servo, WebSocketsServer, ArduinoJson, PubSubClient (MQTT)
- **Dashboard:** Vanilla JS, Canvas2D radar, Chart.js, mqtt.js, Web Audio API, Speech Synthesis API
- **Broker:** `broker.emqx.io` (free public MQTT — ESP32 on `:1883` plain TCP, dashboard on `wss://:8084/mqtt`)
- **Layout:** CSS grid, glassmorphism, fully responsive

## License

MIT — do whatever, attribution appreciated.
