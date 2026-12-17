# Laptop-controlled, phone-displayed live sensor simulation — design

Date: 2026-12-17 · Status: approved (approach confirmed by the two answered questions)

## Intent

An operator drives simulated ultrasonic readings from a laptop keyboard
(`Ctrl+Shift+S`, then `W`/`S`/`F`) on the deployed dashboard; a phone opened to
the **same URL** shows those readings live with no interaction. Everything flows
through the existing Render backend — no second controller service, no parallel
transport.

## Current state (verified at HEAD `db854e9`)

- The full pipeline already exists and is the one to preserve:
  `simulation-control.tsx` → `POST /api/simulation/set-distance` →
  `MonitorCore.setSimulationDistance` → `handleFrame(raw, "simulation")` →
  core events → `attachRealtime` `io.emit("sensor:data"/"sensor:status")` → every
  connected socket → `MonitorProvider`.
- Deployment: Vercel serves the frontend
  (`smart-flood-detection-yoboiisine.vercel.app`, `NEXT_PUBLIC_BACKEND_URL` set);
  Render runs the backend (`smart-flood-detection-83ow.onrender.com`, live at
  HEAD, auto-deploys from `yoboiisine/smart-flood-detection` `main`). Both devices
  open the Vercel URL and share the one Render backend.
- Gaps found:
  1. All four `/api/simulation/*` POST routes (and `simulationMode` via
     `POST /api/settings`) are publicly callable with no authorization.
  2. `keyboardControlActive` is never cleared by `connectSerial()` or
     `stopSimulation()` → after keyboard simulation, real serial frames are
     silently dropped by `handleFrame` (returns `"empty"`). Simulation interferes
     with genuine hardware ingestion.
  3. During keyboard control `simulation.running` stays `false`, so the UI shows
     "Idle / No device connected" and no Simulated banner/badge — simulated
     readings are not clearly labelled (`SOURCE_LABELS` in `water-level-card.tsx`
     is dead code).
  4. No test infrastructure exists at all.

## Goals

- Keep the existing data pipeline byte-for-byte where possible (reuse
  `setSimulationDistance`, reading ingestion, `sensor:data`, `sensor:status`).
- Authorize simulation controls with an optional shared token; ordinary viewing
  stays open.
- Simulated readings are always labelled; stopping simulation (any path) fully
  restores normal behaviour, including hardware ingestion.
- Add tests for the multi-client event flow and simulation authorization.
- Verify laptop→phone on two independent browser sessions against the deployed
  backend; check the phone viewport.

## Non-goals

- No second backend/controller, no new WebSocket layer, no duplicate ingestion
  pipeline, no new API routes, no replacement of the keyboard controls.
- No auth on viewing (GET) endpoints, serial connect, or the mock-feed script.
- No visual redesign.

## Approaches considered (auth)

1. **Optional shared token (chosen, user-approved):** `SIMULATION_CONTROL_TOKEN`
   server env var. When set, simulation-control requests must carry it (timing-safe
   compare, `403` otherwise); when unset, controls behave exactly as today and a
   warning is logged. Nothing secret lives in frontend source — the operator types
   the token once in the UI (sessionStorage). Acceptance works on Render
   immediately; setting one env var turns enforcement on.
2. Always enforce (token generated + logged at boot if unset): rejected — blocks
   the deployed acceptance workflow until the operator retrieves a token.
3. Fail-closed in production only: rejected for the same reason.

## Design

### Authorization (`server/api.ts`, `server/errors.ts`)

- New helper `forbidden(message)` in `server/errors.ts` → `403`, code `forbidden`.
- `requireSimulationController(req)` in `server/api.ts`:
  - Reads `process.env.SIMULATION_CONTROL_TOKEN` at request time (test-friendly,
    no module-load constant). Empty/unset → allow (fail-open, logged once at
    startup).
  - Accepts the token from `x-simulation-token` header or
    `authorization: Bearer <token>`; compared with `crypto.timingSafeEqual`
    over equal-length buffers.
- Guarded routes: `POST /api/simulation/start|stop|set-distance|stop-keyboard`
  and, inside `POST /api/settings`, only the `simulationMode` key (a patch that
  changes it requires the token; other settings edits stay open).
- All other routes unchanged; viewing (`GET`) never requires a token.

### Frontend token handling (`src/lib/api.ts`, `simulation-control.tsx`)

- `api.ts`: token read from `sessionStorage["flood.controllerToken"]` and sent
  as `x-simulation-token` on simulation-control requests only. No `NEXT_PUBLIC_*`
  secret, nothing hardcoded.
- `simulation-control.tsx`: on a `403` from `setSimulationDistance`, prompt once
  for the token (`window.prompt`), store it in sessionStorage, retry the request;
  a failed attempt shows the existing notification overlay with the error.
  Keyboard behaviour otherwise untouched.

### Simulation integrity (`shared/types.ts`, `server/core.ts`)

- `SimulationStatus` gains `keyboardControlled: boolean`
  (`{ running, startedAt, keyboardControlled }`); `running` keeps meaning
  "built-in generator timer is ticking".
- `setSimulationDistance`: sets `keyboardControlled: true` (stops the built-in
  timer as today), emits a snapshot when the flag transitions.
- `stopKeyboardSimulation`: clears `keyboardControlled`.
- `stopSimulation`: also clears `keyboardControlActive`/`keyboardControlled`
  (any stop path restores normal behaviour).
- `startSimulation`: clears `keyboardControlled` (built-in generator takes over).
- `connectSerial`: clears `keyboardControlActive`/`keyboardControlled` **before**
  opening the port, so genuine hardware frames are never rejected after a
  keyboard-simulation session.
- `updateSettings`: `simulationMode` reflects `running || keyboardControlled`.
- `keyboardControlActive` continues to reject non-`simulation` frames while
  active — simulated data never mixes with hardware/mock data.

### Labelling (dashboard components)

- `MonitorProvider` exposes `keyboardControling` alongside `simulating`.
- `disclaimer-banner`: simulation banner also shows during keyboard control,
  wording distinguishes "built-in simulator" vs "keyboard simulation controls".
- `header-bar`: monitoring/serial/device tiles include keyboard control
  ("Keyboard simulation (no hardware)").
- `water-level-card`: use the existing `SOURCE_LABELS` map for a per-reading
  source badge (Real sensor / Simulated / Mock feed) and include keyboard control
  in the `monitoring` (staleness) computation.
- `live-graph`: "Simulated data" badge also during keyboard control.
- `sensor-info-card` / `connection-bar`: include keyboard control in their
  `simulating`-derived states.

### Tests (new, `server/tests/`, runner: `node:test` + existing `tsx`, zero new deps)

- `realtime.test.ts` — multi-client flow: two Socket.IO clients against one
  `attachRealtime` server; `core.setSimulationDistance` ⇒ both receive
  `sensor:data` (source `simulation`) and `sensor:status`; reconnecting client
  re-hydrates via `sensor:status` + `sensor:history` (catch-up).
- `api.test.ts` — authorization matrix: token unset ⇒ allowed; set ⇒ missing /
  wrong token `403`, correct token `200`; `GET /api/sensor/latest` always `200`;
  `POST /api/settings` with `simulationMode` gated, other patches open.
- `core.test.ts` — integrity: keyboard control blocks serial/mock frames; `stopSimulation`
  and a `connectSerial` attempt restore serial ingestion; readings labelled
  `source: "simulation"`; `stopKeyboardSimulation` restores normal state.
- Tests run with `process.chdir` into a temp dir before importing `core`, so the
  repo's `.data/` is never touched.
- npm script: `pnpm test`.

### Docs

- README: simulation-control auth section + `SIMULATION_CONTROL_TOKEN`, keyboard
  simulation keys, missing REST rows (`set-distance`, `stop-keyboard`), `pnpm test`.

## Verification

1. `pnpm typecheck`, `pnpm test`, `pnpm build`, lint-equivalent (tsc).
2. Local production run + two independent Playwright browser sessions (laptop
   keyboard vs phone viewport) against one backend.
3. Phone viewport audit (320–430 px) via the `mobile-responsive` skill's script.
4. After user-authorized push to `yoboiisine/main` (Render + Vercel auto-deploy):
   repeat two-session test on the deployed URLs.

## Remaining deployment configuration

- Optional: set `SIMULATION_CONTROL_TOKEN` on the Render service to enforce
  simulation-control authorization (fail-open until then, by design).
