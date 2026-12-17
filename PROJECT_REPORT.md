# Smart Flood Detection & Road Safety Monitoring System

**Project Report**

---

## 1. Abstract

Flooding at low-lying road sections and water channels often goes unnoticed until it is already dangerous for vehicles and pedestrians. This project presents a low-cost flood detection and road safety monitoring system built around an Arduino Uno and an HC-SR04 ultrasonic sensor, paired with a real-time web dashboard. The sensor is mounted horizontally on an elevated pole beside a water channel and measures the distance to the water surface. Because the water surface rises towards the sensor as the channel fills, the measured distance acts as an indicator of flood risk. The reading is streamed over USB serial to a Node.js backend, classified against three calibrated physical markings (Safe, Warning and Danger), and displayed live on a control-room style dashboard. Three LEDs on the model mirror the on-screen status. The system also derives a flood risk index and a road-condition warning, logs alerts, and can run in simulation mode when no hardware is available. The result is an affordable, easy-to-understand demonstration of how a single ultrasonic sensor and a web application can provide early warning of rising water.

---

## 2. Introduction

Urban and rural roads frequently pass through low-lying areas beside drains, canals or streams. During heavy rain, water can rise quickly and make such stretches unsafe, yet there is usually no local indicator of how deep or how fast the water is rising. Commercial flood sensors are expensive and often designed for large-scale deployment, which makes them unsuitable for a small colony, campus or school project.

This project addresses that gap with a simple physical model and a software dashboard. The model represents a road beside a water channel with three painted markings — green (safe), yellow (warning) and red (danger). An ultrasonic sensor on an elevated pole measures how far the water surface is from the sensor. A microcontroller reads this distance, lights the appropriate LED, and sends the value to a computer, where a web dashboard shows the live water level, flood status and a road-safety message.

The system is intended as an **educational demonstration and experimental indicator**. It is not a certified water-depth or road-safety instrument, and it must never be used to decide whether a real road is passable.

---

## 3. Objectives

1. To detect the rise of water in a channel using a low-cost ultrasonic sensor.
2. To classify the water level into Safe, Warning and Danger zones based on calibrated markings.
3. To indicate the current status locally using three coloured LEDs on the model.
4. To display the live reading, status and trend on a web dashboard in real time.
5. To warn about road safety by translating the flood status into a road condition (Safe / Caution / Flooded).
6. To allow the system to be demonstrated without hardware through a clearly labelled simulation mode.

---

## 4. System Components

### Hardware

| Component | Purpose |
| --- | --- |
| Arduino Uno | Reads the sensor and controls the LEDs |
| HC-SR04 ultrasonic sensor | Measures the distance to the water surface |
| Green, yellow and red LEDs | Local status indication on the model |
| Elevated pole and water channel model | Holds the sensor and provides the three markings |
| USB cable | Power and serial communication with the computer |

**Pin connections:** TRIG → D9, ECHO → D10, green LED → D5, yellow LED → D6, red LED → D7. Serial communication runs at 9600 baud.

### Software

| Layer | Technology |
| --- | --- |
| Frontend dashboard | Next.js 16, React 19, TypeScript, Tailwind CSS, Recharts |
| Backend | Node.js, custom HTTP server, Express-style REST API, Socket.IO, serialport |
| Communication | USB serial (sensor → server), WebSockets (server → dashboard) |
| Storage | JSON files in a local `.data/` folder for settings and alert history |

The entire application runs as a **single Node.js process** on `http://localhost:5678`. That one process serves the dashboard, hosts the REST API and Socket.IO, and owns the serial port, so the dashboard and the hardware always show the same data.

---

## 5. Methodology and Working

1. **Measurement.** The Arduino triggers the HC-SR04 and measures the echo time. The distance to the water surface is calculated using the speed of sound and printed to the serial port as a newline-terminated value, for example `25.6`.
2. **Data transfer.** The Node.js backend reads the serial port, parses each frame and validates it. Malformed frames, zero or negative values (no echo) and out-of-range readings are rejected and recorded as sensor errors rather than being treated as 0 cm.
3. **Classification.** The accepted distance is compared with the calibrated thresholds. Since the water rises towards the sensor, a **smaller** distance means a **higher** water level.
4. **Visualisation.** The reading, status, animated water channel, trend graph and alerts are broadcast to the browser over Socket.IO and rendered on the dashboard.
5. **Local indication.** In parallel, the Arduino lights the LED matching the current zone, so the model works even without the website.

### Detection logic

The three thresholds are the actual sensor readings recorded while the water sat on each painted marking, and the server enforces the order `danger < warning < safe`.

| Status | Condition (default values) | LED | Road condition |
| --- | --- | --- | --- |
| Safe | distance > 30 cm | Green | Safe |
| Warning | 15 cm < distance ≤ 30 cm | Yellow | Caution |
| Danger | distance ≤ 15 cm | Red | Flooded |

### Derived indicators

- **Water on markings (%)** — where the water sits between the safe and danger markings.
- **Flood risk index (%)** — an indicative 0–100 index with reference points at the safe (0 %), warning (50 %) and danger (85 %) markings.
- **Road condition** — Safe, Caution or Flooded, mapped directly from the status.

Neither derived value is a true water depth; the measured distance remains the primary parameter.

---

## 6. Results and Discussion

The completed system successfully detected changes in water level on the model and switched between all three states. When water was added, the measured distance decreased, the dashboard moved from Safe to Warning and then to Danger, the corresponding LED lit up, and a road warning appeared. When the water was removed, the reading rose and the system returned to Safe. The animated channel and graph tracked the change smoothly, and the alert log recorded each transition.

The system also handled practical failure cases: unplugging the board produced a danger alert, a silent sensor triggered a warning after 15 seconds, and invalid serial frames were shown as sensor errors instead of false low-water readings. Simulation mode allowed the complete dashboard to be demonstrated without any hardware, with every simulated reading clearly labelled so that it could not be mistaken for real data.

The main limitation is that the HC-SR04 measures distance to the nearest reflecting surface, so foam, debris, wind or a tilted mount can cause unstable readings. The sensor must be mounted horizontally and perpendicular to the water. In addition, the system is local and wired to a computer; it does not yet send remote alerts.

---

## 7. Conclusion and Future Scope

This project demonstrates that a low-cost ultrasonic sensor combined with a well-designed web dashboard can provide a clear, real-time indication of rising water and a meaningful road-safety warning. The three-level classification, calibrated markings, local LEDs and live graph make the system easy to understand and suitable for demonstration.

Future improvements include adding a Wi-Fi module (such as an ESP32) so the system can operate without a computer, sending SMS or mobile notifications when the danger level is reached, adding a rain sensor for earlier prediction, supporting multiple monitoring points, and logging historical data for long-term analysis. With these additions, the prototype could be extended towards a practical early-warning system for local roads and channels.