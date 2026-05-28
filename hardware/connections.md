# Wiring guide

```
                    ┌──────────────────────────┐
                    │         ESP32            │
                    │                          │
   ┌─ IR FLAME ─────┤ GPIO 33   (DO)           │
   │   VCC → 3V3 ───┤ 3V3                      │
   │   GND → GND ───┤ GND                      │
                    │                          │
   ┌─ SERVO ────────┤ GPIO 13   (signal)       │
   │   VCC → 5V ────┤ VIN/5V                   │
   │   GND → GND ───┤ GND                      │
                    │                          │
   ┌─ BUZZER (+) ───┤ GPIO 32                  │
   │   BUZZER (–) ──┤ GND                      │
                    │                          │
                    │      TB6612FNG           │
                    │   ┌────────────────┐     │
   GPIO 26 ─────────┼──>│ AIN1           │     │
   GPIO 27 ─────────┼──>│ AIN2           │     │
   GPIO 14 ─────────┼──>│ STBY           │     │
        3V3 ────────┼──>│ PWMA (full)    │     │
        3V3 ────────┼──>│ VCC  (logic)   │     │
       5–6V ────────┼──>│ VM   (motor)   │     │
        GND ────────┼──>│ GND            │     │
                    │   │ A01 ── pump (+)│     │
                    │   │ A02 ── pump (–)│     │
                    │   └────────────────┘     │
                    └──────────────────────────┘
```

## Pin summary

| Signal | ESP32 | Notes |
| --- | --- | --- |
| IR sensor DO | GPIO 33 | LOW when flame detected (KY-026 default) |
| Servo PWM | GPIO 13 | 50 Hz, 500–2400 µs pulse |
| Buzzer + | GPIO 32 | Active buzzer (just HIGH/LOW) |
| TB6612 AIN1 | GPIO 26 | Direction A |
| TB6612 AIN2 | GPIO 27 | Direction B (held LOW) |
| TB6612 STBY | GPIO 14 | HIGH = driver enabled |
| TB6612 PWMA | 3V3 | Pump always runs at full speed |
| TB6612 VM | 5–6 V | Pump supply |
| TB6612 VCC | 3V3 | Logic supply |

## Power

- **Don't** run the water pump off the ESP32's 5V rail. Use a separate 5–6V supply (battery pack or DC adapter) feeding the TB6612FNG `VM` pin.
- **Share grounds.** ESP32 GND, motor-supply GND, and TB6612FNG GND must all be tied together.
- **Servo current** — small SG90 servos can usually be powered off the ESP32 VIN. For MG90 or anything beefier, give the servo its own 5V line and connect grounds.

## Sensor mounting

The IR flame sensor and the pump nozzle sit on the same servo horn so they share a bearing. When the sensor detects flame, the firmware halts the sweep at that exact angle and turns the pump on — aiming the pump at the flame as a direct consequence of the sweep stopping.

## Calibration

Most IR flame sensor boards have a small trimpot that sets the digital-out threshold. Use a lighter at ~30 cm:

1. Move the trimpot until the on-board LED **lights up** when the lighter is in front.
2. Move it back just enough that the LED **goes off** with the lighter removed.

If the sweep stops randomly without a flame, the threshold is too sensitive. If it never stops, it's not sensitive enough.
