# Smart Flood Detection & Road Safety Monitoring System

A local, production-quality monitoring dashboard for an Arduino Uno + HC-SR04
ultrasonic sensor. The sensor sits on an elevated pole beside a water channel,
**perfectly horizontal**, facing the water. The app reads the distance to the
water surface over USB serial, classifies it against three **calibrated**
physical markings (Safe / Warning / Danger), and streams everything to a
real-time control-room style web dashboard on **`http://localhost:5678`**.

> ### ⚠️ Demonstration system
> The ultrasonic reading is an **experimental indicator**. It is **not** a
> certified water-depth or road-safety measurement. Never use it to decide
> whether a real road is passable. All simulated / mock data is clearly labelled
> in the UI.

---

## Table of contents

1. [Features](#features)
2. [Hardware](#hardware)
3. [Requirements](#requirements)
4. [Installation](#installation)
5. [Development commands](#development-commands)
6. [Project structure](#project-structure)
7. [Connecting the Arduino](#connecting-the-arduino)
8. [Serial data format](#serial-data-format)
9. [How to change the baud rate](#how-to-change-the-baud-rate)
10. [Calibration & flood thresholds](#calibration--flood-thresholds)
11. [Detection logic](#detection-logic)
12. [Simulation mode](#simulation-mode)
13. [Mock feed script](#mock-feed-script)
14. [REST API](#rest-api)
15. [Socket.IO events](#socketio-events)
16. [Troubleshooting](#troubleshooting)
17. [Notes](#notes)

---

## Features

| Area | What you get |
| --- | --- |
| **Real serial I/O** | Real `serialport` connection to the Arduino over USB, port discovery, connect/disconnect, graceful unplug handling |
| **Live dashboard** | Big distance readout, current flood status, three-level indicator, animated water channel, road-safety warning, live graph, connection status, alert history |
| **Calibration** | Record the sensor reading at each of the three physical markings; status and visuals are driven by *your* measurements |
| **Three-level indicator** | Green / Yellow / Red lamps that mirror the LEDs on the Arduino model |
| **Animated water channel** | Water surface rises as the measured distance falls, and always lines up with the marking it is sitting on |
| **Simulation mode** | Built-in generator so the dashboard works with no hardware |
| **Mock feed script** | Standalone Node script that injects labelled mock readings while the real serial path keeps working |
| **Alerts** | Warning level, danger level, returned to safe, invalid data, sensor disconnected, silent sensor, calibration changes |
| **Persistence** | Settings and the alert log are stored in `.data/` and survive a restart |
| **Responsive** | Works on a desktop control-room screen and on a phone |

---

## Hardware

- **Arduino Uno**
- **HC-SR04** ultrasonic sensor — mounted on an elevated pole beside the water
  channel, **perfectly horizontal**, facing the water surface
- **USB serial** connection (9600 baud by default)
- **Three physical water-level markings**: Safe, Warning, Danger
- **Three LEDs**: Green, Yellow, Red (mirrored on the dashboard)

| HC-SR04 / LED | Arduino pin |
| --- | --- |
| TRIG | D9 |
| ECHO | D10 |
| Green LED (safe) | D5 |
| Yellow LED (warning) | D6 |
| Red LED (danger) | D7 |

A ready-to-upload sketch is included at [`arduino/flood_monitor.ino`](arduino/flood_monitor.ino).

---

## Requirements

- **Node.js 20+** (developed and tested on Node 26)
- **pnpm** (`npm i -g pnpm`)
- Optional: an Arduino Uno + HC-SR04 connected over USB

---

## Installation

```bash
# from the project folder
pnpm install
```

`pnpm` is the package manager for this project. On pnpm 10+/12+ the native
build scripts that `serialport` and `tsx` need must be approved; this is already
declared in `pnpm-workspace.yaml` (`allowBuilds`), so a plain `pnpm install`
works. If pnpm still reports *"Ignored build scripts"*, run:

```bash
pnpm approve-builds --all
pnpm install
```

---

## Development commands

| Command | What it does |
| --- | --- |
| `pnpm dev` | Starts the **frontend and backend together** on `http://localhost:5678` (Next.js + REST API + Socket.IO + serial) with hot reload |
| `pnpm build` | Production build |
| `pnpm start` | Runs the production build on `http://localhost:5678` |
| `pnpm mock` | Shortcut for `node scripts/mock-feed.mjs` |
| `pnpm typecheck` | `tsc --noEmit` |

Open **`http://localhost:5678`**. The REST API lives under the same origin at
`/api/...`, and Socket.IO at `/socket.io`.

Environment overrides (optional):

```bash
PORT=5678 HOST=localhost pnpm dev     # change the bind address / port
```

On Windows PowerShell: `$env:PORT=5678; pnpm dev`

---

## Project structure

```
smart-flood-monitoring/
├── arduino/
│   └── flood_monitor.ino        # Arduino Uno + HC-SR04 + 3 LED sketch
├── scripts/
│   └── mock-feed.mjs            # standalone mock data feed (plain Node)
├── server/                      # backend - NOT part of the Next.js bundle
│   ├── index.ts                 # custom HTTP server: Next + REST + Socket.IO
│   ├── core.ts                  # monitoring engine / single source of truth
│   ├── serial.ts                # SerialPort manager (one connection at a time)
│   ├── processing.ts            # frame parsing + distance classification
│   ├── simulator.ts             # built-in simulation generator
│   ├── settings-store.ts        # settings/alert persistence (.data/)
│   ├── realtime.ts              # Socket.IO service
│   ├── api.ts                   # REST router
│   ├── config.ts, errors.ts, emitter.ts, logger.ts, utils.ts
├── shared/                      # code shared by backend and frontend
│   ├── types.ts                 # all contracts + defaults/limits
│   └── settings.ts              # settings validation + calibration maths
├── src/                         # frontend (Next.js App Router)
│   ├── app/                     # layout, page, globals.css
│   ├── components/ui/           # shadcn/ui primitives
│   ├── components/dashboard/    # dashboard sections
│   ├── components/providers/    # Socket.IO + state provider
│   ├── hooks/
│   └── lib/                     # api client, formatting, risk tones
└── .data/                       # runtime state (settings.json, alerts.json)
```

There is exactly **one** Node process: the custom server owns the HTTP listener,
serves the REST API, hosts Socket.IO, and owns the serial port. Next.js only
renders the React app, which means there is no second port and no proxy.

---

## Connecting the Arduino

1. **Wire it up** as shown in [Hardware](#hardware) and upload
   `arduino/flood_monitor.ino` with the Arduino IDE.
2. **Set the thresholds** in the sketch (`SAFE_DISTANCE`, `WARNING_DISTANCE`,
   `DANGER_DISTANCE`) — see [Calibration](#calibration--flood-thresholds).
3. **Plug in the USB cable.** The board appears as e.g. `COM5` (Windows) or
   `/dev/ttyUSB0` (Linux/macOS).
4. **Start the app**: `pnpm dev`.
5. In the dashboard, pick the port in the **Serial port** dropdown (the app
   suggests the most likely Arduino) and press **Connect**.
6. The header switches to *Monitoring*, the Serial tile shows the port and baud
   rate, and readings start streaming into the graph.

The app:
- enumerates ports through the serialport library and exposes them at
  `GET /api/serial/ports`,
- refuses a second simultaneous connection,
- detects an unplug / lost device and logs a **danger** alert,
- warns if the device goes quiet for 15 seconds,
- never crashes on malformed input.

---

## Serial data format

The backend accepts **newline-delimited** frames (`\n`, `\r\n` tolerated).
Supported shapes:

```text
25.6
{"distance":25.6}
{"distance":25.6,"waterLevel":14.4}
```

- `distance` (cm) is the primary parameter. Aliases accepted:
  `distance`, `distanceCm`, `distance_cm`, `dist`, `cm`, `value`.
- `waterLevel` is **optional** and only displayed when the firmware explicitly
  sends it (aliases: `waterLevel`, `water_level`, `waterLevelCm`, `level`).
  The project never invents a water depth from an uncalibrated "tank height".
- **Rejected frames** (never interpreted as 0 cm): empty/blank lines, malformed
  JSON, missing or non-numeric distance, `0` / negative values (an HC-SR04
  "no echo"), and values outside the configured valid range. They are counted,
  shown as **SENSOR ERROR**, and logged as *invalid data* alerts.

---

## How to change the baud rate

The default is **9600** and it must match the sketch (`Serial.begin(9600)`).

Change it in either place:

1. **Dashboard** → **Settings** → *Serial connection* → **Baud rate** →
   **Save settings** (or use the baud-rate dropdown in the control bar).
2. **API**:

```bash
curl -X POST http://localhost:5678/api/settings \
  -H "content-type: application/json" \
  -d "{\"baudRate\":115200}"
```

Then reconnect. Remember to change `Serial.begin(...)` in the sketch too.

---

## Calibration & flood thresholds

The three thresholds are **not arbitrary percentages** — they are the actual
sensor readings taken while the water sits on each painted marking.

### Record them from the dashboard (recommended)

1. Open **Settings** (top-right button or the *Calibrate* button on the water
   card).
2. Put the water on the **green** marking, let the reading settle, press
   **Record** next to *Green — Safe marking*.
3. Repeat for the **yellow** (warning) and **red** (danger) markings.
4. Press **Save calibration**.

The dashboard then stores the three values plus a calibration timestamp and
drives the status, the road warning and the animated channel from them.

- Any **manual** edit of a distance value without pressing *Save calibration*
  marks the setup as **Not calibrated** again — the UI says so, so an unproven
  scale is never presented as a real water level.
- **Clear calibration** removes the timestamp.

### Or set them by hand / via the API

```bash
curl -X POST http://localhost:5678/api/settings \
  -H "content-type: application/json" \
  -d "{\"safeDistance\":60,\"warningDistance\":30,\"dangerDistance\":15,\"calibratedAt\":1750000000000}"
```

Rules enforced by the server (and by the settings form):

```
dangerDistance  <  warningDistance  <  safeDistance
```

- `safeDistance` — reading on the **green** marking. Top (empty) end of the
  visual scale.
- `warningDistance` — reading on the **yellow** marking.
- `dangerDistance` — reading on the **red** marking.
- Keep the sketch constants and the dashboard values in sync.

---

## Detection logic

The water surface gets **closer** to the sensor as the water rises, so the
measured distance **decreases**. Defaults:

| Status | Rule | Default |
| --- | --- | --- |
| 🟢 **SAFE** | `distance > warningDistance` | `> 30 cm` |
| 🟡 **WARNING** | `dangerDistance < distance ≤ warningDistance` | `15–30 cm` |
| 🔴 **DANGER** | `distance ≤ dangerDistance` | `≤ 15 cm` |

Derived indicators:

- **Water on markings (%)** — where the water sits between the calibrated safe
  and danger markings (`0 %` = safe marking, `100 %` = danger marking).
- **Flood risk index (%)** — an indicative 0–100 index bent at the three
  markings (safe 0 %, warning 50 %, danger 85 %, water at the sensor 100 %).
- **Road condition** — `SAFE` / `CAUTION` / `FLOODED`, mapped from the status.

Neither derived value is a water depth. The measured distance is the primary
parameter; `tankHeight − distance` is never used.

---

## Simulation mode

Works with no hardware attached.

- Start / stop from the control bar (**Simulation**) or from **Settings**.
- The simulator produces realistic distance sweeps that visit **SAFE**,
  **WARNING** and **DANGER**, plus the occasional HC-SR04 "missed echo" so the
  SENSOR ERROR path is exercised.
- Every simulated reading is labelled **Simulated** and the dashboard shows a
  banner while it runs.
- Starting the simulator **disconnects any real device**, and connecting a real
  device stops the simulator, so simulated and live data are never mixed.

### Keyboard simulation control

The dashboard can be driven straight from the keyboard — useful for demos and
for driving every connected browser from one laptop:

| Key | Action |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | Toggle keyboard simulation control mode |
| <kbd>W</kbd> | Water rises (distance decreases) |
| <kbd>S</kbd> | Water falls (distance increases) |
| <kbd>F</kbd> | Flood downburst (rapid rise) |

Keyboard control uses the **same pipeline** as every other source
(`POST /api/simulation/set-distance` → core → Socket.IO), so all dashboards
connected to the same backend — laptop, phone, second tab — update in real
time. While it is active the readings are labelled **Simulated** everywhere,
genuine serial frames are held back, and any stop path (toggling the shortcut,
**Stop simulation**, or connecting a real device) restores normal behaviour.

### Simulation-control authorization

The simulation-control endpoints (`POST /api/simulation/*`, plus the
`simulationMode` key of `POST /api/settings`) can be locked with a shared
token:

- Set `SIMULATION_CONTROL_TOKEN` on the server (a Render env var). While it is
  **unset** the controls stay open, exactly as before.
- When set, those requests must send the token in the `x-simulation-token`
  header (or `authorization: Bearer <token>`); anything else gets `403`.
- The token lives **only** in the server environment — never in frontend
  source. The operator types it once in the browser when prompted and it is
  kept in `sessionStorage` for that tab.
- Viewing the dashboard and all `GET` endpoints never require a token.

---

## Mock feed script

Sometimes you want to feed the dashboard from your *own* script (a different
generator, a recording, or a hardware simulation running elsewhere). For that
there is a standalone script that needs **no dependencies** and runs with plain
`node`:

```bash
pnpm mock
# or
node scripts/mock-feed.mjs
```

```text
  Mock feed -> Smart Flood Detection dashboard
  server      http://localhost:5678
  scenario    sweep   interval 1000 ms
  thresholds  safe 60 cm | warning 30 cm | danger 15 cm  (calibrated)
  press Ctrl+C to stop

  →  42.31 cm   SAFE    sent 12
  →  18.90 cm   WARNING sent 31
  →  11.24 cm   DANGER  sent 44
```

Common options:

```bash
node scripts/mock-feed.mjs --scenario rise   --interval 700
node scripts/mock-feed.mjs --scenario pulse  --duration 60
node scripts/mock-feed.mjs --scenario fixed  --distance 12
node scripts/mock-feed.mjs --scenario random --invalid-rate 0.1
node scripts/mock-feed.mjs --url http://localhost:5678 --keep-sim --quiet
```

| Option | Meaning |
| --- | --- |
| `--scenario` | `sweep` (default), `rise`, `pulse`, `random`, `fixed` |
| `--interval` | milliseconds between readings (default `1000`) |
| `--distance` | value for `--scenario fixed` |
| `--cycle` | seconds per sweep (default `45`) |
| `--invalid-rate` | chance of a rejected frame, `0`–`1` (default `0.02`) |
| `--duration` | stop automatically after N seconds |
| `--keep-sim` | do not stop the built-in simulator on start |
| `--quiet` | only print warnings and the summary |

**How it works and what it will not break**

- Readings are posted to `POST /api/mock/ingest` and flow through the *same*
  pipeline as real frames; they are tagged `source: "mock"` and shown as
  **Mock feed** everywhere (badge, banner, alert log).
- The **serial path is never touched**. Stop the script (Ctrl+C) and, if an
  Arduino is connected, hardware data takes over immediately — the dashboard
  simply follows whichever readings are arriving.
- Starting the script stops the built-in **simulator** so two generators never
  fight (disable with `--keep-sim`).
- On exit it calls `POST /api/mock/stop` so the alert log records that the feed
  stopped.
- Any script can do the same:

```bash
curl -X POST http://localhost:5678/api/mock/ingest \
  -H "content-type: application/json" -d "{\"distance\":22.4}"

# bare frame, exactly like the Arduino would print it
curl -X POST http://localhost:5678/api/mock/ingest \
  -H "content-type: text/plain" --data "22.4"
```

---

## REST API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Server status, uptime, serial + simulation state, stats |
| `GET` | `/api/serial/ports` | Available ports (+ a suggested Arduino port) |
| `POST` | `/api/serial/connect` | `{ "port": "COM5", "baudRate": 9600 }` |
| `POST` | `/api/serial/disconnect` | Close the port |
| `GET` | `/api/sensor/latest` | Latest snapshot + the last 50 readings |
| `GET` | `/api/alerts` | Alert log |
| `POST` | `/api/alerts/clear` | Clear the alert log |
| `GET` | `/api/settings` | Current settings |
| `POST` | `/api/settings` | Validated partial update |
| `POST` | `/api/simulation/start` | Start the built-in simulator |
| `POST` | `/api/simulation/stop` | Stop the built-in simulator |
| `POST` | `/api/simulation/set-distance` | `{ "distance": 42 }` — keyboard simulation step (labelled **Simulated**) |
| `POST` | `/api/simulation/stop-keyboard` | Release keyboard control and restore normal readings |

> The four `/api/simulation/*` routes and the `simulationMode` key of
> `POST /api/settings` require the controller token **only when**
> `SIMULATION_CONTROL_TOKEN` is set on the server (see
> [Simulation-control authorization](#simulation-control-authorization)).
| `POST` | `/api/mock/ingest` | Inject one frame (JSON `{"distance":25.6}` or a bare frame) |
| `POST` | `/api/mock/stop` | Notify that the external feed stopped |

Errors are returned as `{ "error": { "code", "message", "details" } }`; settings
validation returns `400` with per-field `details`.

---

## Socket.IO events

Server → client (path `/socket.io`):

| Event | Payload |
| --- | --- |
| `sensor:data` | a `SensorReading` (distance, risk, road condition, source, raw frame…) |
| `sensor:status` | full `MonitorSnapshot` (serial, simulation, stats, settings) |
| `sensor:connected` | `{ port, baudRate, at }` |
| `sensor:disconnected` | `{ port, reason, at }` |
| `sensor:error` | `{ message, code, at }` |
| `sensor:alert` | an `Alert` |
| `alerts:history` | `Alert[]` (sent on connect) |
| `sensor:history` | the last 50 readings (sent on connect) |

Client → server: `client:hello` (ack). The client reconnects automatically with
backoff and re-hydrates from REST if the socket is unavailable.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| **No ports listed** | Replug the board, press the rescan button, check the USB cable (some are power-only), close the Arduino IDE serial monitor (it locks the port) |
| **`Access denied` / port busy** | The Arduino IDE serial monitor or another tool already owns the port |
| **Connected but no readings** | Wrong baud rate (must match `Serial.begin`), wrong port, or the sketch is not sending newline-terminated frames. The dashboard raises a *No sensor data* alert after 15 s |
| **`SENSOR ERROR`** | Invalid frames (no echo, malformed JSON, out of the valid range). Readings are never treated as 0 cm — check the sensor wiring/target |
| **Everything reads SAFE** | The sensor is aimed at the far wall or the thresholds are wrong — re-calibrate |
| **Readings jump around** | HC-SR04 needs a stable, close-to-perpendicular target (and, in this project, a horizontal mount on the pole) |
| **"Ignored build scripts" on install** | `pnpm approve-builds --all && pnpm install` |
| **Port 5678 in use** | Stop the other process or run with `PORT=5679 pnpm dev` |
| **OneDrive slows the install** | This folder may live inside OneDrive; excluding `node_modules` and `.next` from sync speeds everything up |

---

## Notes

- **TypeScript everywhere**: backend, frontend and the shared contracts are all
  typed from a single `shared/types.ts`, and `pnpm typecheck` / `pnpm build` are
  clean.
- **No dummy fallbacks in real mode.** When a serial port is connected the
  dashboard shows exactly what the hardware sends; when it is not, nothing is
  fabricated — you either see *no data*, the (labelled) simulator, or the
  (labelled) mock feed.
- **Runtime data** lives in `.data/` (`settings.json`, `alerts.json`) and is
  git-ignored.
- **Architecture**: a single Node process runs Next.js, the REST API, Socket.IO
  and the serial port, so the dashboard and the hardware always agree.

---

### License / attribution

Built for a school / engineering project demonstration. "shadcn/ui" style
components are local source files in `src/components/ui/`, icons come from
[lucide](https://lucide.dev/), charts from [Recharts](https://recharts.org/).
