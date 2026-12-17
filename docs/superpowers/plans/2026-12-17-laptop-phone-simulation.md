# Laptop→Phone Live Simulation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the laptop keyboard simulation (`Ctrl+Shift+S`, `W`/`S`/`F`) drive every connected dashboard through the existing Render backend, with clearly labelled simulated readings, restored hardware ingestion, and optional token authorization on simulation-control endpoints — verified with tests and two independent browser sessions.

**Architecture:** The pipeline is unchanged: `simulation-control.tsx` → `POST /api/simulation/set-distance` → `MonitorCore.setSimulationDistance` → `handleFrame(source:"simulation")` → `attachRealtime` broadcasts `sensor:data`/`sensor:status` to all sockets → `MonitorProvider`. Changes are: a `forbidden()` guard on simulation routes in the existing hand-rolled router, a `keyboardControlled` flag on `SimulationStatus` plus core lifecycle fixes, a sessionStorage token in the existing API client, labelling in existing components, and a first-ever test suite on `node:test` + `tsx` (zero new dependencies).

**Tech Stack:** TypeScript, Node 20 `node:test`, `tsx` (existing devDep), `socket.io`/`socket.io-client` (existing deps), Next.js 16, Playwright (MCP) for browser verification.

**Spec:** `docs/superpowers/specs/2026-12-17-laptop-phone-simulation-design.md`

## Global Constraints

- No second backend, no new WebSocket layer, no duplicate ingestion pipeline, no new API routes, no replacement of keyboard controls.
- Viewing (`GET`) endpoints never require authorization; no secrets in frontend source, no `NEXT_PUBLIC_*` token, no hardcoded credentials.
- Simulated readings keep `source: "simulation"` and must be visibly labelled; never presented as real sensor data.
- Any stop path (`stopSimulation`, `stopKeyboardSimulation`, `connectSerial`) must fully restore genuine serial ingestion.
- Windows/PowerShell environment: npm scripts must not rely on shell glob expansion — list test files explicitly.
- Never write to the repo's `.data/` from tests (chdir to a temp dir before importing `server/core`).
- Follow existing code style: hand-rolled dependency-free server code, existing `HttpError` patterns, Tailwind utility classes.

## Review Focus

1. **Timing-safe compare with a wrong-length token** must return 403, not crash (`timingSafeEqual` throws on length mismatch) → pinned in `api.test.ts` ("wrong-length token → 403").
2. **Phone reconnect catch-up**: a client that reconnects mid-session must receive `sensor:status` + `sensor:history` immediately → pinned in `realtime.test.ts` ("reconnecting client re-hydrates").
3. **Hardware ingestion restored after keyboard sim by every path** (stopSimulation, stopKeyboardSimulation, failed connectSerial attempt) → pinned in `core.test.ts` ("serial frames accepted again after each restore path").
4. **`simulationMode` settings bypass**: `POST /api/settings {"simulationMode":true}` without token must be rejected while other settings patches still succeed → pinned in `api.test.ts` ("settings simulationMode gated, other keys open").
5. **Token header reaches only simulation routes** (viewing and other POSTs unaffected) → pinned in `api.test.ts` ("GET latest without token → 200") and checked in the browser task.

---

### Task 1: Test runner + simulation integrity (`keyboardControlled`)

**Files:**
- Modify: `package.json` (add `test` script)
- Modify: `shared/types.ts` (`SimulationStatus`)
- Modify: `server/core.ts` (lifecycle fixes)
- Create: `server/tests/core.test.ts`

**Interfaces:**
- Consumes: existing `MonitorCore` (`setSimulationDistance(distance: number): FrameResult`, `stopSimulation(): Promise<SimulationStatus>`, `stopKeyboardSimulation(): void`, `startSimulation(): Promise<SimulationStatus>`, `connectSerial(port, baudRate?): Promise<SerialStatus>`, `handleFrame(raw: string, source: ReadingSource): FrameResult`, `getSnapshot()`).
- Produces: `SimulationStatus = { running: boolean; startedAt: number | null; keyboardControlled: boolean }`; npm script `pnpm test` = `node --import tsx --test server/tests/core.test.ts server/tests/api.test.ts server/tests/realtime.test.ts` (files added as they arrive; script updated each task).

- [ ] **Step 1: Write the failing test `server/tests/core.test.ts`**

Top of file: `mkdtemp` + `process.chdir(tmp)` **before** `await import("../core")`; use `new MonitorCore()` (never `getCore()`); `after` → `core.dispose()` + restore cwd. Cases (node:test `test()`):

1. `setSimulationDistance(42)` → `getSnapshot().simulation` equals `{ running: false, startedAt: null, keyboardControlled: true }`; newest reading has `source === "simulation"` and `distance === 42`.
2. While active: `handleFrame("25.0", "serial")` and `handleFrame("25.0", "mock")` both return `{ status: "empty" }`.
3. After `await core.stopSimulation()`: `handleFrame("25.0", "serial")` returns `{ status: "ok" }`.
4. Fresh activation (`setSimulationDistance(30)`), then `await assert.rejects(() => core.connectSerial("COM-DOES-NOT-EXIST"))` → `handleFrame("25.0", "serial")` returns `{ status: "ok" }` (flag cleared even though the open failed).
5. After `core.stopKeyboardSimulation()`: `simulation.keyboardControlled === false`, `settings.simulationMode === false`.

- [ ] **Step 2: Run and confirm it fails**

Run: `pnpm test` (script points at this file only for now)
Expected: FAIL — compile/type error on missing `keyboardControlled` property (and/or assertions on current behaviour).

- [ ] **Step 3: Implement**

- `shared/types.ts`: add `keyboardControlled: boolean` to `SimulationStatus` (comment: true while keyboard control owns the pipeline).
- `server/core.ts`:
  - init field: `private simulationStatus: SimulationStatus = { running: false, startedAt: null, keyboardControlled: false };`
  - `setSimulationDistance`: set `keyboardControlled: true` alongside existing flag work; `emit("snapshot", ...)` only when the flag transitions from false.
  - `stopKeyboardSimulation`: `this.simulationStatus = { running: false, startedAt: null, keyboardControlled: false }`.
  - `stopSimulation`: also clear `this.keyboardControlActive = false` (both in the early-return branch and the normal branch) and clear `keyboardControlled`.
  - `startSimulation`: clear `keyboardControlActive`/`keyboardControlled` (built-in generator takes over) — set `keyboardControlled: false` when assigning `simulationStatus`.
  - `connectSerial`: at method entry (before `serial.open`), set `this.keyboardControlActive = false` and `this.simulationStatus = { ...this.simulationStatus, keyboardControlled: false }`.
  - `updateSettings`: `simulationMode: this.simulationStatus.running || this.simulationStatus.keyboardControlled`.
- `package.json`: add `"test": "node --import tsx --test server/tests/core.test.ts"`.

- [ ] **Step 4: Run test to verify PASS** — `pnpm test` → 5/5 pass.
- [ ] **Step 5: Commit** — `git add shared/types.ts server/core.ts server/tests/core.test.ts package.json && git commit -m "fix: keyboard simulation lifecycle + first integrity tests"`

---

### Task 2: Simulation-control authorization

**Files:**
- Modify: `server/errors.ts` (`forbidden`)
- Modify: `server/api.ts` (guard)
- Create: `server/tests/api.test.ts`
- Modify: `package.json` (add file to `test` script)

**Interfaces:**
- Consumes: `HttpError`, `createApiHandler(core: MonitorCore): ApiHandler`.
- Produces: `export function forbidden(message: string): HttpError` (403, code `"forbidden"`); behavior contract: guarded routes are `POST /api/simulation/start|stop|set-distance|stop-keyboard` + `simulationMode` key of `POST /api/settings`; token from `x-simulation-token` header or `authorization: Bearer <token>`; env var `SIMULATION_CONTROL_TOKEN` read at request time; unset ⇒ allowed.

- [ ] **Step 1: Write the failing test `server/tests/api.test.ts`**

Same temp-dir + `new MonitorCore()` setup; helper `startServer()` → `node:http` server with `createApiHandler(core)`, listen `127.0.0.1:0`, return `baseUrl`; helper `post(path, body?, headers?)`. Save/restore `process.env.SIMULATION_CONTROL_TOKEN` per test (`afterEach` deletes it). Cases:

1. Token unset → `POST /api/simulation/set-distance {"distance":42}` → 200 (fail-open preserved).
2. Token set (`"s3cret"`) → same request without header → 403, body `error.code === "forbidden"`.
3. Wrong token `nope` → 403; wrong-length token `toolongtoken123` → 403 (no 500/crash).
4. Correct token via `x-simulation-token` → 200; via `authorization: Bearer s3cret` → 200.
5. `GET /api/sensor/latest` without token → 200 (viewing open).
6. Token set → `POST /api/settings {"simulationMode":true}` no header → 403; `{"warningDistance":31}` no header → 200; `{"simulationMode":true}` with token → 200.
7. Token set → `/api/simulation/start`, `/stop`, `/stop-keyboard`: 403 without, 200 with.

- [ ] **Step 2: Run and confirm it fails** — `pnpm test` → new file fails (no `forbidden` / no guard → 200s where 403 expected).
- [ ] **Step 3: Implement**

- `server/errors.ts`: `export function forbidden(message: string): HttpError { return new HttpError(403, "forbidden", message); }`
- `server/api.ts`: module-local `function requireSimulationController(req: IncomingMessage): void` — read `process.env.SIMULATION_CONTROL_TOKEN`; if unset/empty return; extract candidate from `x-simulation-token` else `authorization` `Bearer ` prefix; constant-time compare via `crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))` wrapped so length mismatch → mismatch (not throw); on failure `throw forbidden("Simulation controls require a valid controller token.")`.
- In the switch: call the guard at the top of the four `POST /api/simulation/*` cases; in `POST /api/settings`, guard only when `("simulationMode" in body)` (after `readJsonBody`/`asRecord`, before `core.updateSettings`).
- `package.json`: append `server/tests/api.test.ts` to the `test` script.

- [ ] **Step 4: Run test to verify PASS** — `pnpm test` → all files pass.
- [ ] **Step 5: Commit** — `git commit -m "feat: optional token authorization for simulation controls" -- server/errors.ts server/api.ts server/tests/api.test.ts package.json`

---

### Task 3: Multi-client realtime flow test

**Files:**
- Create: `server/tests/realtime.test.ts`
- Modify: `package.json` (add file to `test` script)

**Interfaces:**
- Consumes: `attachRealtime(httpServer: HttpServer, core: MonitorCore): RealtimeServer`, `MonitorCore`, `socket.io-client`.
- Produces: none (verification only).

- [ ] **Step 1: Write `server/tests/realtime.test.ts`**

Setup: temp-dir chdir, `new MonitorCore()`, `createServer()`, `attachRealtime(server, core)`, `listen(127.0.0.1, 0)`; two clients via `io(url, { path: "/socket.io", transports: ["websocket"] })`; helper `waitFor(socket, event, predicate, ms=3000)`; teardown closes clients, `io.close()`, `server.close()`, `core.dispose()`. Cases:

1. Both clients connected → `core.setSimulationDistance(42)` → **both** receive `sensor:data` with `distance === 42 && source === "simulation"`, and both receive a `sensor:status` whose `reading.distance === 42` and `simulation.keyboardControlled === true`.
2. Reconnect catch-up: client B disconnects; `core.setSimulationDistance(55)`; B reconnects → B receives fresh `sensor:status` with `reading.distance === 55` and a `sensor:history` array containing a reading with `distance === 55`.
3. `await core.stopKeyboardSimulation()` → both receive `sensor:status` with `simulation.keyboardControlled === false`.

- [ ] **Step 2: Run** — `pnpm test` → this file PASSes against the existing pipeline (if it fails, the broadcast path regressed — stop and investigate rather than changing the pipeline).
- [ ] **Step 3: Commit** — `git commit -m "test: multi-client socket broadcast and reconnect catch-up" -- server/tests/realtime.test.ts package.json`

---

### Task 4: Frontend controller token handling

**Files:**
- Modify: `src/lib/api.ts`
- Modify: `src/components/dashboard/simulation-control.tsx`

**Interfaces:**
- Consumes: `ApiError.status`, `api.setSimulationDistance`, `api.stopKeyboardSimulation`, `api.startSimulation`, `api.stopSimulation`.
- Produces: `export function getControllerToken(): string | null`, `export function setControllerToken(token: string): void` (sessionStorage key `"flood.controllerToken"`); `request()` attaches `x-simulation-token` when the path starts with `/api/simulation/` and a token exists.

- [ ] **Step 1: Implement token plumbing in `src/lib/api.ts`**

SessionStorage helpers (guarded with `typeof window !== "undefined"`); inside `request()`, merge `x-simulation-token` header for `/api/simulation/*` paths when a token exists (must not alter other requests).

- [ ] **Step 2: Implement prompt-and-retry in `simulation-control.tsx`**

In `sendDistanceUpdate`'s catch: if `error instanceof ApiError && error.status === 403`, `window.prompt("Enter the simulation controller token:")`; if non-empty → `setControllerToken(token)` and retry the request **once**; on failure (or cancel) `showNotification("Simulation control is locked — invalid or missing controller token.")` instead of only `console.error`. Keyboard shortcut behaviour otherwise unchanged.

- [ ] **Step 3: Verify** — `pnpm typecheck` → clean; `pnpm build` → success.
- [ ] **Step 4: Commit** — `git commit -m "feat: controller token entry for simulation controls" -- src/lib/api.ts src/components/dashboard/simulation-control.tsx`

---

### Task 5: Simulated-reading labelling in the dashboard

**Files:**
- Modify: `src/components/providers/monitor-provider.tsx` (context: `keyboardControling: boolean`)
- Modify: `src/components/dashboard/disclaimer-banner.tsx`, `header-bar.tsx`, `water-level-card.tsx`, `live-graph.tsx`, `sensor-info-card.tsx`, `connection-bar.tsx`

**Interfaces:**
- Consumes: `snapshot.simulation.keyboardControlled` (Task 1), `MonitorContextValue`.
- Produces: `keyboardControling` on `useMonitor()`; `SOURCE_LABELS` in `water-level-card.tsx` = `{ serial: {label:"Real sensor", variant:"safe"}, simulation: {label:"Simulated", variant:"info"}, mock: {label:"Mock feed", variant:"warning"} }`.

- [ ] **Step 1: Provider** — add `keyboardControling: snapshot?.simulation.keyboardControlled ?? false` to the context value + memo deps.
- [ ] **Step 2: Components** (each includes `keyboardControling` wherever `simulating` gates simulation UI):
  - `disclaimer-banner`: simulation banner shows when `simulating || keyboardControling`; text branches — built-in simulator wording vs "driven by the keyboard simulation controls … clearly labelled *Simulated*".
  - `header-bar`: `monitoring` includes it; Serial tile shows "Keyboard simulation"; Device tile shows "Keyboard simulation (no hardware)".
  - `water-level-card`: `monitoring` includes it; render the `SOURCE_LABELS` badge (existing dead map) next to the risk badge using `reading.source`.
  - `live-graph`: "Simulated data" badge condition includes it.
  - `sensor-info-card`: connection label/badge includes it ("Keyboard simulation").
  - `connection-bar`: simulation button shows "Stop simulation" while `keyboardControling` (calls existing `stopSimulation()`, which now fully restores normal behaviour).
- [ ] **Step 3: Verify** — `pnpm typecheck` → clean; `pnpm build` → success.
- [ ] **Step 4: Commit** — `git commit -m "feat: label keyboard-simulated readings across the dashboard" -- src/components/`

---

### Task 6: README documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update docs** — add to the REST table the missing rows `POST /api/simulation/set-distance`, `POST /api/simulation/stop-keyboard`; add a "Keyboard simulation control" subsection under Simulation mode (Ctrl+Shift+S, W/S/F, who can use it); add an "Authorization" note: `SIMULATION_CONTROL_TOKEN` (Render env) gates `/api/simulation/*` + `simulationMode` settings, token entered once in the browser (sessionStorage), unset ⇒ open; add `pnpm test` to Development commands.
- [ ] **Step 2: Verify** — `pnpm typecheck && pnpm test && pnpm build` all green (full gate before browser verification).
- [ ] **Step 3: Commit** — `git commit -m "docs: keyboard simulation, controller token, test command" -- README.md`

---

### Task 7: Two-session browser verification (local, then deployed)

**Files:** none (verification; screenshots under `.report/` if produced)

- [ ] **Step 1: Local production run** — `pnpm build && pnpm start` (background), confirm `http://localhost:5678/api/health`.
- [ ] **Step 2: Two independent sessions (Playwright MCP)** — Session A (laptop, desktop viewport 1280×800): open dashboard, press `Ctrl+Shift+S`, then `W`/`S`/`F`; Session B (phone, 390×844): open the **same URL**, no interaction. Assert B's distance readout, chart, risk badge and status change to match A's within ~2 s; capture screenshots of both.
- [ ] **Step 3: Reconnection** — close/kill B's socket (reload with network offline emulation or close page and reopen), press `W` on A, reopen B → B shows the latest reading (catch-up).
- [ ] **Step 4: Mobile viewport audit** — invoke the `mobile-responsive` skill; run its overflow check at 320/390/768 px; fix only real overflow (no redesign).
- [ ] **Step 5: Stop-path check** — toggle `Ctrl+Shift+S` off on A → both dashboards leave simulation labelling (banner/badge gone, header back to Idle), and `GET /api/health` shows `simulation.running === false`.
- [ ] **Step 6: Request push authorization**, then push to `yoboiisine` `main` (Render + Vercel auto-deploy from that remote).
- [ ] **Step 7: Deployed verification** — repeat Step 2-3 against `https://smart-flood-detection-yoboiisine.vercel.app` (backend `https://smart-flood-detection-83ow.onrender.com`); confirm two sessions sync in real time through the Render backend.

---

## Self-review notes

- Coverage: spec §pipeline (existing, pinned by Task 3), §security (Task 2 + 4), §integrity (Task 1 + 5), §tests (Tasks 1-3), §mobile (Task 7.4), §deployment (Task 7.6-7.7) — all mapped.
- Type consistency: `SimulationStatus.keyboardControlled` (Task 1) is the only new field; `keyboardControling` (Task 5) is the UI-side name on context; both defined once.
