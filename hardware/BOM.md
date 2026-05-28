# Bill of materials

| # | Part | Qty | Notes |
| - | --- | - | --- |
| 1 | ESP32 DevKit V1 (38-pin) | 1 | Any ESP32 with WiFi |
| 2 | SG90 / MG90 servo motor | 1 | 180° sweep |
| 3 | IR flame sensor module (KY-026 or similar) | 1 | Digital output |
| 4 | TB6612FNG motor driver breakout | 1 | Dual H-bridge, only one channel used |
| 5 | 5 V mini submersible water pump | 1 | ~3 W |
| 6 | Active 5 V buzzer | 1 | |
| 7 | 5–6 V power supply for the pump | 1 | Battery pack or DC adapter |
| 8 | Jumper wires (male-male, male-female) | 30+ | |
| 9 | Servo horn / 3D-printed mount | 1 | Holds sensor + nozzle on servo |
| 10 | Silicone tube | ~30 cm | From pump outlet to nozzle |
| 11 | Reservoir (small bottle / cup) | 1 | |
| 12 | Micro-USB cable | 1 | To program the ESP32 |

## Optional upgrades

- Add an **OLED** (SSD1306 I²C on GPIO 21/22) to mirror the dashboard's status locally.
- Swap the IR module for a **3-pin analog flame sensor** to graph flame intensity on the dashboard.
- Add an **18650 + boost converter** to make it portable.
- Add an **ESP32-CAM** node and stream snapshots into the dashboard.
