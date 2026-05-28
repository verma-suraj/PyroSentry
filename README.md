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

The ESP32 streams telemetry into Firebase Realtime Database. The dashboard subscribes to it with the Firebase JS SDK (which uses a long-lived WebSocket under the hood), so updates feel instant — radar sweep, fire alerts, pump state, event log, all live, from anywhere with internet, straight from the GitHub Pages HTTPS URL.

If Firebase isn't configured yet (`docs/js/firebase-config.js` still has placeholders), the dashboard automatically runs in demo mode — handy for showing the UI before you wire up your project.

### Database layout

| Path | Direction | What's there |
| --- | --- | --- |
| `/pyrosentry/status` | ESP32 → dashboard | Current telemetry: angle, fire, pump, mode, rssi, uptime, counters |
| `/pyrosentry/control` | dashboard → ESP32 | Desired state: autoMode, manualAngle, manualPump, manualBuzzer, resetAt |
| `/pyrosentry/logs/<auto>` | ESP32 → dashboard | Append-only event log entries with server timestamps |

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
│       ├── firebase-config.js   <- put your Firebase keys here
│       ├── app.js               <- ES module, talks to Firebase
│       ├── connection.js, radar.js, charts.js, audio.js, log.js, simulator.js
├── firmware/
│   ├── firmware.ino       ESP32 sketch (uses Firebase REST API)
│   └── README.md
├── hardware/
│   ├── connections.md     Wiring guide
│   └── BOM.md             Bill of materials
├── _config.yml            GitHub Pages site config
└── README.md
```

## Quick start

The Firebase project is already wired in — both [`docs/js/firebase-config.js`](docs/js/firebase-config.js) and `FIREBASE_HOST` in [`firmware/firmware.ino`](firmware/firmware.ino) point at the existing `smart-ev-charger-90cea` project. PyroSentry's data lives under `/pyrosentry/*` so it doesn't collide with the EV charger's `/status`, `/control`, `/logs`.

1. **Wire it up.** See [hardware/connections.md](hardware/connections.md).
2. **Open the Realtime Database rules** in the Firebase console and make sure `/pyrosentry` is readable + writable. Either add a rule for it on top of your existing block:
   ```json
   {
     "rules": {
       "status":     { ".read": true, ".write": true },
       "control":    { ".read": true, ".write": true },
       "logs":       { ".read": true, ".write": true },
       "pyrosentry": { ".read": true, ".write": true }
     }
   }
   ```
   …or just go full test mode:
   ```json
   { "rules": { ".read": true, ".write": true } }
   ```
3. **Set WiFi credentials** at the top of `firmware/firmware.ino` (`WIFI_SSID` / `WIFI_PASSWORD`).
4. **Flash the firmware.** Arduino IDE → board: **ESP32 Dev Module** → Upload. Libraries: **ESP32Servo**, **ArduinoJson**. No Firebase library — the sketch hits the REST API directly.
5. **Open the dashboard** (GitHub Pages URL or `docs/index.html`). Within a few seconds the status pill at the top goes `LIVE · smart-ev-charger-90cea`, the radar starts sweeping, the event log fills up. Done.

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

> **Why Firebase?** GitHub Pages is HTTPS, the ESP32 normally speaks plain `ws://`, and browsers block that combination as mixed content. Firebase Realtime Database is HTTPS-native on both sides — the ESP32 pushes over `https://`, the dashboard subscribes over `wss://` via the Firebase SDK — so the GitHub Pages link gets real ESP32 data with zero CORS or mixed-content drama.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| **A** | Auto mode |
| **M** | Manual mode |
| **P** | Toggle pump (manual mode) |
| **←** / **→** | Aim servo ±5° (manual mode) |

## Tech stack

- **Firmware:** Arduino / C++ on ESP32 — ESP32Servo, ArduinoJson, built-in HTTPClient + WiFiClientSecure for Firebase REST
- **Dashboard:** Vanilla JS + ES modules, Canvas2D radar, Chart.js, Web Audio API, Speech Synthesis API
- **Backend:** Firebase Realtime Database (free Spark tier is more than enough)
- **Layout:** CSS grid, glassmorphism, fully responsive

## License

MIT — do whatever, attribution appreciated.
