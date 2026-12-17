import type {
  Alert,
  AlertSeverity,
  AlertType,
  AppSettings,
  HealthResponse,
  MonitorSnapshot,
  ReadingSource,
  RiskLevel,
  SensorError,
  SensorReading,
  SensorStats,
  SerialPortInfo,
  SerialStatus,
  SettingsPatch,
  SimulationStatus,
} from "../shared/types";
import { DATA_WATCHDOG_MS, MAX_ALERTS, MAX_READINGS, VERSION, APP_NAME } from "./config";
import { TypedEmitter } from "./emitter";
import { HttpError, conflict } from "./errors";
import { logger } from "./logger";
import { evaluateDistance, parseSensorLine, type ParsedReading } from "./processing";
import { SerialManager, type SerialCloseInfo, type SerialOpenInfo } from "./serial";
import {
  applySettingsPatch,
  loadAlerts,
  loadSettings,
  saveAlerts,
  saveSettings,
} from "./settings-store";
import { Simulator } from "./simulator";
import { newId, now } from "./utils";

export type CoreEvents = {
  reading: [SensorReading];
  snapshot: [MonitorSnapshot];
  alert: [Alert];
  connected: [{ port: string; baudRate: number; at: number }];
  disconnected: [{ port: string | null; reason: string; at: number }];
  error: [{ message: string; code: string; at: number; raw?: string | null }];
};

/** Outcome of feeding a single frame through the pipeline. */
export type FrameResult =
  | { status: "ok" }
  | { status: "invalid"; reason: string }
  | { status: "empty" };

function createSerialStatus(): SerialStatus {
  return {
    connected: false,
    connecting: false,
    port: null,
    baudRate: null,
    connectedAt: null,
    lastError: null,
  };
}

function createStats(): SensorStats {
  return {
    totalReadings: 0,
    invalidReadings: 0,
    emptyLines: 0,
    firstReadingAt: null,
    lastReadingAt: null,
    lastRawLine: null,
    sensorError: null,
    activeSince: null,
  };
}

/**
 * The single source of truth for the whole monitoring system. Owns the serial
 * connection, the simulator, the ring buffers of readings/alerts and the
 * derived status. Realtime subscribers listen to the typed events.
 */
export class MonitorCore extends TypedEmitter<CoreEvents> {
  private readonly startedAt = Date.now();
  private settings: AppSettings;
  private alerts: Alert[];
  private readings: SensorReading[] = [];
  private currentReading: SensorReading | null = null;
  private stats: SensorStats = createStats();
  private serialStatus: SerialStatus = createSerialStatus();
  private simulationStatus: SimulationStatus = {
    running: false,
    startedAt: null,
    keyboardControlled: false,
  };
  private lastRisk: RiskLevel | null = null;
  private invalidStreak = 0;
  private lastLineAt: number | null = null;
  private lastMockAt: number | null = null;
  private watchdog: NodeJS.Timeout | null = null;
  private watchdogAlerted = false;
  private pendingCloseReason = "disconnected by operator";
  private readonly lastAlertAt = new Map<string, number>();
  private readonly serial = new SerialManager();
  private readonly simulator = new Simulator();
  private disposed = false;
  /** When true, only keyboard-controlled simulation readings are accepted. All other sources are rejected. */
  private keyboardControlActive = false;

  constructor() {
    super();
    // Simulation is never resumed across a restart - the operator decides.
    this.settings = { ...loadSettings(), simulationMode: false };
    this.alerts = loadAlerts();

    this.serial.on("line", (line) => this.handleFrame(line, "serial"));
    this.serial.on("open", (info) => this.handleSerialOpen(info));
    this.serial.on("close", (info) => this.handleSerialClose(info));
    this.serial.on("error", (error) => this.handleSerialError(error));
    this.simulator.on("sample", (sample) => this.handleFrame(sample.raw, "simulation"));

    this.watchdog = setInterval(() => this.checkWatchdog(), 3000);
    if (typeof this.watchdog.unref === "function") this.watchdog.unref();
  }

  /* ---------------------------------------------------------------------- */
  /* Lifecycle                                                              */
  /* ---------------------------------------------------------------------- */

  async init(): Promise<void> {
    const { autoConnect, port, baudRate } = this.settings;
    if (!autoConnect || !port) return;
    try {
      await this.connectSerial(port, baudRate);
      logger.info(`Auto-connected to ${port} at ${baudRate} baud.`);
    } catch (error) {
      logger.warn(
        `Auto-connect to ${port} failed:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    this.simulator.stop();
    void this.serial.close();
    this.removeAllListeners();
  }

  /* ---------------------------------------------------------------------- */
  /* Reads                                                                  */
  /* ---------------------------------------------------------------------- */

  getSettings(): AppSettings {
    return { ...this.settings };
  }

  getReadings(): SensorReading[] {
    return [...this.readings];
  }

  getAlerts(): Alert[] {
    return [...this.alerts];
  }

  getSnapshot(): MonitorSnapshot {
    const sensorError = this.stats.sensorError;
    return {
      reading: this.currentReading,
      serial: { ...this.serialStatus },
      simulation: { ...this.simulationStatus },
      stats: {
        ...this.stats,
        sensorError: sensorError ? { ...sensorError } : null,
      },
      settings: { ...this.settings },
      serverTime: Date.now(),
      serverUptime: Date.now() - this.startedAt,
    };
  }

  health(): HealthResponse {
    return {
      status: "ok",
      name: APP_NAME,
      version: VERSION,
      uptime: Date.now() - this.startedAt,
      serverTime: Date.now(),
      serial: { ...this.serialStatus },
      simulation: { ...this.simulationStatus },
      stats: { ...this.stats, sensorError: this.stats.sensorError ? { ...this.stats.sensorError } : null },
    };
  }

  async listPorts(): Promise<{ ports: SerialPortInfo[]; suggested: string | null }> {
    const ports = await SerialManager.listPorts();
    return { ports, suggested: SerialManager.suggestPort(ports) };
  }

  /* ---------------------------------------------------------------------- */
  /* Settings                                                               */
  /* ---------------------------------------------------------------------- */

  async updateSettings(patch: SettingsPatch): Promise<AppSettings> {
    const previous = this.settings;
    const next = applySettingsPatch(previous, patch);
    let nextSettings: AppSettings = {
      ...next,
      simulationMode:
        this.simulationStatus.running || this.simulationStatus.keyboardControlled,
    };

    // Calibration bookkeeping: recording the physical markings stamps
    // `calibratedAt`; moving a marking by hand without re-calibrating marks the
    // setup as uncalibrated again.
    const distancesChanged =
      next.safeDistance !== previous.safeDistance ||
      next.warningDistance !== previous.warningDistance ||
      next.dangerDistance !== previous.dangerDistance;
    const calibrationProvided = patch.calibratedAt !== undefined;
    if (calibrationProvided) {
      nextSettings = { ...nextSettings, calibratedAt: next.calibratedAt };
    } else if (distancesChanged) {
      nextSettings = { ...nextSettings, calibratedAt: null };
    }

    // Simulator interval changed while running -> restart the timer.
    if (
      this.simulationStatus.running &&
      next.refreshInterval !== previous.refreshInterval
    ) {
      this.simulator.restart(next.refreshInterval);
      nextSettings = { ...nextSettings, simulationMode: true };
    }

    this.settings = nextSettings;
    this.persistSettings();

    if (
      nextSettings.calibratedAt !== null &&
      nextSettings.calibratedAt !== previous.calibratedAt
    ) {
      this.pushAlert({
        severity: "info",
        type: "calibration-updated",
        title: "Calibration saved",
        message: `Markings recorded - safe ${nextSettings.safeDistance} cm, warning ${nextSettings.warningDistance} cm, danger ${nextSettings.dangerDistance} cm. Status is now driven by the calibrated readings.`,
        distance: null,
        source: "system",
      });
    } else if (distancesChanged && !calibrationProvided) {
      this.pushAlert({
        severity: "info",
        type: "calibration-updated",
        title: "Thresholds changed",
        message:
          "The distance thresholds were edited manually, so the setup is marked as NOT calibrated. Re-record the physical markings to restore calibrated status.",
        distance: null,
        source: "system",
      });
    }

    const wantsSimulation =
      typeof patch.simulationMode === "boolean" ? patch.simulationMode : undefined;
    const simulationActive =
      this.simulationStatus.running || this.simulationStatus.keyboardControlled;
    if (wantsSimulation !== undefined && wantsSimulation !== simulationActive) {
      if (wantsSimulation) await this.startSimulation();
      else await this.stopSimulation();
    } else {
      // Thresholds may have moved - refresh the derived values of the newest
      // reading without touching the history.
      this.reevaluateCurrent();
      this.emit("snapshot", this.getSnapshot());
    }

    return this.getSettings();
  }

  /* ---------------------------------------------------------------------- */
  /* Serial control                                                         */
  /* ---------------------------------------------------------------------- */

  async connectSerial(port: string, baudRate?: number): Promise<SerialStatus> {
    // Genuine hardware ingestion must never be blocked by a previous
    // keyboard-simulation session: release the gate before any outcome of
    // this attempt (the open itself may fail - the gate still stays released).
    this.keyboardControlActive = false;
    this.simulationStatus = { ...this.simulationStatus, keyboardControlled: false };

    if (this.serialStatus.connected || this.serial.isOpen) {
      throw conflict("A serial connection is already open.", "already_connected");
    }
    if (this.serialStatus.connecting) {
      throw conflict("A connection attempt is already in progress.", "connecting");
    }

    if (this.simulationStatus.running) {
      await this.stopSimulation();
    }

    const validated = applySettingsPatch(this.settings, {
      port,
      ...(baudRate === undefined ? {} : { baudRate }),
    });
    this.settings = { ...validated, simulationMode: false };
    this.persistSettings();

    this.serialStatus = {
      ...createSerialStatus(),
      connecting: true,
      port: this.settings.port,
      baudRate: this.settings.baudRate,
    };
    this.emit("snapshot", this.getSnapshot());

    try {
      await this.serial.open(validated.port as string, validated.baudRate);
    } catch (error) {
      const message = this.describeError(error);
      this.serialStatus = {
        ...createSerialStatus(),
        port: validated.port,
        baudRate: validated.baudRate,
        lastError: message,
      };
      this.pushAlert({
        severity: "danger",
        type: "sensor-disconnected",
        title: "Could not open serial port",
        message: `${validated.port}: ${message}`,
        distance: null,
        source: "system",
      });
      this.emit("error", { message, code: "serial_open_failed", at: now() });
      this.emit("snapshot", this.getSnapshot());
      throw new HttpError(
        502,
        "serial_open_failed",
        `Could not open ${validated.port}: ${message}`,
      );
    }

    return { ...this.serialStatus };
  }

  async disconnectSerial(reason = "disconnected by operator"): Promise<SerialStatus> {
    this.pendingCloseReason = reason;
    if (!this.serial.isOpen) {
      this.serialStatus = {
        ...this.serialStatus,
        connected: false,
        connecting: false,
        connectedAt: null,
      };
      this.emit("snapshot", this.getSnapshot());
      return { ...this.serialStatus };
    }
    await this.serial.close();
    return { ...this.serialStatus };
  }

  /* ---------------------------------------------------------------------- */
  /* Simulation                                                             */
  /* ---------------------------------------------------------------------- */

  async startSimulation(): Promise<SimulationStatus> {
    if (this.simulationStatus.running) {
      return { ...this.simulationStatus };
    }

    if (this.serial.isOpen || this.serialStatus.connected) {
      await this.disconnectSerial("simulation mode started");
      this.pushAlert({
        severity: "info",
        type: "simulation-started",
        title: "Serial device disconnected",
        message:
          "The real device was disconnected because simulation mode cannot run at the same time as a live sensor.",
        distance: null,
        source: "system",
      });
    }

    const startedAt = now();
    // The built-in generator takes over: keyboard control is released so the
    // dashboard never shows two competing simulation owners.
    this.keyboardControlActive = false;
    this.simulationStatus = { running: true, startedAt, keyboardControlled: false };
    this.settings = { ...this.settings, simulationMode: true };
    this.stats = { ...this.stats, activeSince: startedAt, sensorError: null };
    this.invalidStreak = 0;
    this.lastLineAt = startedAt;
    this.lastRisk = null;
    this.watchdogAlerted = false;
    this.persistSettings();

    this.simulator.start(this.settings.refreshInterval);

    this.pushAlert({
      severity: "info",
      type: "simulation-started",
      title: "Simulation mode started",
      message:
        "All readings from now on are SIMULATED and clearly labelled. They do not come from a real sensor.",
      distance: null,
      source: "simulation",
    });
    this.emit("snapshot", this.getSnapshot());
    return { ...this.simulationStatus };
  }

  async stopSimulation(): Promise<SimulationStatus> {
    // Any stop path must fully restore normal behaviour: release the keyboard
    // control gate so genuine serial/mock frames are accepted again.
    this.keyboardControlActive = false;

    if (!this.simulationStatus.running) {
      const hadKeyboardControl = this.simulationStatus.keyboardControlled;
      this.simulationStatus = { running: false, startedAt: null, keyboardControlled: false };
      this.settings = { ...this.settings, simulationMode: false };
      if (hadKeyboardControl) {
        this.persistSettings();
        this.emit("snapshot", this.getSnapshot());
      }
      return { ...this.simulationStatus };
    }

    this.simulator.stop();
    this.simulationStatus = { running: false, startedAt: null, keyboardControlled: false };
    this.settings = { ...this.settings, simulationMode: false };
    this.lastLineAt = null;
    this.persistSettings();

    this.pushAlert({
      severity: "info",
      type: "simulation-stopped",
      title: "Simulation mode stopped",
      message: "No simulated readings are being produced any more.",
      distance: null,
      source: "system",
    });
    this.emit("snapshot", this.getSnapshot());
    return { ...this.simulationStatus };
  }

  clearAlerts(): void {
    this.alerts = [];
    saveAlerts(this.alerts);
    this.emit("snapshot", this.getSnapshot());
  }

  /* ---------------------------------------------------------------------- */
  /* Sensor frame pipeline                                                  */
  /* ---------------------------------------------------------------------- */

  /**
   * Feed one raw device frame through the pipeline.
   *
   * Frames may arrive from the serial port, the built-in simulator, or an
   * external mock feed (see `scripts/mock-feed.mjs`). Every reading keeps its
   * origin so the dashboard can always say where a value came from.
   */
  handleFrame(raw: string, source: ReadingSource): FrameResult {
    if (this.disposed) return { status: "empty" };
    
    // If keyboard control is active, only accept simulation readings (from keyboard)
    // Reject all other sources: serial, mock, built-in simulator
    if (this.keyboardControlActive && source !== "simulation") {
      return { status: "empty" };
    }
    
    try {
      const outcome = parseSensorLine(raw, this.settings);

      if (outcome.kind === "empty") {
        this.stats = {
          ...this.stats,
          emptyLines: this.stats.emptyLines + 1,
          lastRawLine: raw.slice(0, 200),
        };
        return { status: "empty" };
      }

      if (outcome.kind === "invalid") {
        this.registerInvalid(outcome.reason, raw, source);
        return { status: "invalid", reason: outcome.reason };
      }

      this.accept(outcome.reading, source);
      return { status: "ok" };
    } catch (error) {
      // A malformed frame must never take the server down.
      logger.error("Failed to process a sensor frame:", error);
      const reason = "Unexpected error while parsing the frame.";
      this.registerInvalid(reason, raw, source);
      return { status: "invalid", reason };
    }
  }

  /**
   * Ingest a frame from an external producer (the standalone mock feed script).
   * The built-in simulator is stopped so two generators never run at once; a
   * real serial connection is left completely untouched, so unplugging the mock
   * feed immediately goes back to showing live hardware data.
   */
  async ingestExternal(raw: string): Promise<FrameResult> {
    if (this.simulationStatus.running) {
      await this.stopSimulation();
    }
    const firstSinceQuiet =
      this.lastMockAt === null || now() - this.lastMockAt > 15_000;
    this.lastMockAt = now();

    const result = this.handleFrame(raw, "mock");

    if (firstSinceQuiet) {
      this.pushAlert({
        severity: "info",
        type: "mock-feed",
        title: "Mock feed connected",
        message:
          "An external script is injecting mock readings. Every value is labelled MOCK and does not come from real hardware.",
        distance: null,
        source: "mock",
      });
    }
    return result;
  }

  /**
   * Set a specific distance for keyboard-controlled simulation.
   * Starts simulation mode (disconnects serial) if not already running,
   * but does not start the built-in simulator timer - only injects the
   * specified reading.
   */
  setSimulationDistance(distance: number): FrameResult {
    // Mark keyboard control as active - this will block all other reading sources
    const wasKeyboardControlled = this.simulationStatus.keyboardControlled;
    this.keyboardControlActive = true;
    this.simulationStatus = { ...this.simulationStatus, keyboardControlled: true };

    // Ensure we're in simulation mode (no serial connection)
    if (this.serialStatus.connected || this.serial.isOpen) {
      // Disconnect serial without starting the built-in simulator
      this.serialStatus = {
        ...this.serialStatus,
        connected: false,
        connecting: false,
        connectedAt: null,
        lastError: "Simulation mode activated via keyboard control",
      };
      this.settings = { ...this.settings, simulationMode: true };
      this.persistSettings();
      void this.serial.close().catch(() => {});
    }

    // Stop the built-in simulator if running
    if (this.simulationStatus.running) {
      this.simulator.stop();
      this.simulationStatus = { running: false, startedAt: null, keyboardControlled: true };
    }

    // Mark that we're in simulation mode. Only write settings to disk on the
    // false -> true transition; every keystroke after that would otherwise do
    // a synchronous file write for an unchanged value.
    if (!this.settings.simulationMode) {
      this.settings = { ...this.settings, simulationMode: true };
      this.persistSettings();
    }
    this.stats = { ...this.stats, activeSince: now(), sensorError: null };

    if (!wasKeyboardControlled) {
      // Broadcast the ownership change so every dashboard flips its
      // "Simulated" labelling immediately, even if the frame is rejected.
      this.emit("snapshot", this.getSnapshot());
    }

    // Create and handle the frame
    const frame = JSON.stringify({ distance });
    return this.handleFrame(frame, "simulation");
  }

  /** Called by the mock feed script when it shuts down. */
  notifyMockStopped(): void {
    this.pushAlert({
      severity: "info",
      type: "mock-feed",
      title: "Mock feed stopped",
      message:
        "The external mock feed stopped sending frames. Live serial data (if a device is connected) now drives the dashboard again.",
      distance: null,
      source: "system",
    });
    this.emit("snapshot", this.getSnapshot());
  }

  /**
   * Stop keyboard-controlled simulation mode and restore normal sensor-driven readings.
   */
  stopKeyboardSimulation(): void {
    // Clear keyboard control flag - now other sources can send readings again
    this.keyboardControlActive = false;
    
    // Stop the built-in simulator if running and always clear ownership, so
    // keyboard control cannot outlive its stop path.
    if (this.simulationStatus.running) {
      this.simulator.stop();
    }
    this.simulationStatus = { running: false, startedAt: null, keyboardControlled: false };

    // Mark that we're no longer in simulation mode
    this.settings = { ...this.settings, simulationMode: false };
    this.stats = { ...this.stats, activeSince: null };
    this.persistSettings();

    this.pushAlert({
      severity: "info",
      type: "simulation-stopped",
      title: "Simulation mode stopped",
      message: "No simulated readings are being produced any more.",
      distance: null,
      source: "system",
    });
    this.emit("snapshot", this.getSnapshot());
  }

  private accept(parsed: ParsedReading, source: ReadingSource): void {
    const timestamp = now();
    const evaluation = evaluateDistance(parsed.distance, this.settings);

    const reading: SensorReading = {
      id: newId(),
      timestamp,
      distance: parsed.distance,
      reportedWaterLevel: parsed.reportedWaterLevel,
      proximityPercent: evaluation.proximityPercent,
      riskPercent: evaluation.riskPercent,
      risk: evaluation.risk,
      roadCondition: evaluation.roadCondition,
      source,
      raw: parsed.raw,
    };

    this.invalidStreak = 0;
    this.currentReading = reading;
    this.readings = [...this.readings, reading].slice(-MAX_READINGS);
    this.stats = {
      ...this.stats,
      totalReadings: this.stats.totalReadings + 1,
      firstReadingAt: this.stats.firstReadingAt ?? timestamp,
      lastReadingAt: timestamp,
      lastRawLine: parsed.raw.slice(0, 200),
      sensorError: null,
    };
    this.lastLineAt = timestamp;
    this.watchdogAlerted = false;

    this.emit("reading", reading);
    this.evaluateTransitions(reading);
    this.emit("snapshot", this.getSnapshot());
  }

  private registerInvalid(reason: string, raw: string, source: ReadingSource): void {
    const at = now();
    this.invalidStreak += 1;

    const sensorError: SensorError = {
      message: reason,
      at,
      raw: raw.slice(0, 200),
      consecutive: this.invalidStreak,
    };

    this.stats = {
      ...this.stats,
      invalidReadings: this.stats.invalidReadings + 1,
      lastRawLine: raw.slice(0, 200),
      sensorError,
    };
    // Data is arriving, it is just unusable - keep the watchdog quiet.
    this.lastLineAt = at;
    this.watchdogAlerted = false;

    if (this.canAlert("invalid-data", 5000)) {
      this.pushAlert({
        severity: "warning",
        type: "invalid-data",
        title: "Invalid sensor data",
        message: reason,
        distance: null,
        source,
      });
    }
    this.emit("snapshot", this.getSnapshot());
  }

  private evaluateTransitions(reading: SensorReading): void {
    const previous = this.lastRisk;
    const current = reading.risk;
    this.lastRisk = current;

    if (previous === current) return;

    if (current === "SAFE") {
      if (previous === null) return;
      if (!this.canAlert("returned-to-safe", 2000)) return;
      this.pushAlert({
        severity: "info",
        type: "returned-to-safe",
        title: "Water level back to SAFE",
        message: `Distance recovered to ${reading.distance.toFixed(1)} cm (above the ${this.settings.warningDistance} cm warning threshold).`,
        distance: reading.distance,
        source: reading.source,
      });
      return;
    }

    const key = current === "DANGER" ? "danger-level" : "warning-level";
    if (!this.canAlert(key, 2000)) return;

    if (current === "WARNING") {
      this.pushAlert({
        severity: "warning",
        type: "warning-level",
        title: "Water reached WARNING level",
        message: `Distance ${reading.distance.toFixed(1)} cm is inside the warning band (<= ${this.settings.warningDistance} cm). Water is approaching the sensor.`,
        distance: reading.distance,
        source: reading.source,
      });
    } else {
      this.pushAlert({
        severity: "danger",
        type: "danger-level",
        title: "Water reached DANGER level",
        message: `Distance ${reading.distance.toFixed(1)} cm is at or below the danger threshold (<= ${this.settings.dangerDistance} cm). Road is likely flooded.`,
        distance: reading.distance,
        source: reading.source,
      });
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Serial event handlers                                                  */
  /* ---------------------------------------------------------------------- */

  private handleSerialOpen(info: SerialOpenInfo): void {
    const at = now();
    this.serialStatus = {
      connected: true,
      connecting: false,
      port: info.path,
      baudRate: info.baudRate,
      connectedAt: at,
      lastError: null,
    };
    this.settings = {
      ...this.settings,
      port: info.path,
      baudRate: info.baudRate,
      simulationMode: false,
    };
    this.invalidStreak = 0;
    this.lastRisk = null;
    this.lastLineAt = at;
    this.watchdogAlerted = false;
    this.stats = { ...this.stats, activeSince: at, sensorError: null };
    this.persistSettings();

    this.pushAlert({
      severity: "info",
      type: "sensor-connected",
      title: "Sensor connected",
      message: `Receiving data from ${info.path} at ${info.baudRate} baud.`,
      distance: null,
      source: "system",
    });
    this.emit("connected", { port: info.path, baudRate: info.baudRate, at });
    this.emit("snapshot", this.getSnapshot());
  }

  private handleSerialClose(info: SerialCloseInfo): void {
    const wasConnected = this.serialStatus.connected;
    const reason = this.pendingCloseReason;
    this.pendingCloseReason = "device stopped responding";

    this.serialStatus = {
      ...createSerialStatus(),
      port: this.settings.port,
      baudRate: this.settings.baudRate,
      lastError: info.expected ? null : "The serial connection ended unexpectedly.",
    };
    this.lastLineAt = null;

    if (wasConnected) {
      this.pushAlert({
        severity: info.expected ? "info" : "danger",
        type: "sensor-disconnected",
        title: info.expected ? "Sensor disconnected" : "Sensor disconnected unexpectedly",
        message: info.expected
          ? `${info.path ?? "The device"} was closed (${reason}).`
          : `${info.path ?? "The device"} stopped responding. Check the USB cable, the port and the board power.`,
        distance: null,
        source: "system",
      });
    }

    this.emit("disconnected", { port: info.path, reason, at: now() });
    this.emit("snapshot", this.getSnapshot());
  }

  private handleSerialError(error: Error): void {
    this.serialStatus = { ...this.serialStatus, lastError: error.message };
    this.emit("error", { message: error.message, code: "serial_error", at: now() });
    if (this.canAlert("serial-error", 5000)) {
      this.pushAlert({
        severity: "warning",
        type: "sensor-disconnected",
        title: "Serial port error",
        message: error.message,
        distance: null,
        source: "system",
      });
    }
    this.emit("snapshot", this.getSnapshot());
  }

  private checkWatchdog(): void {
    if (this.disposed || this.watchdogAlerted) return;
    const active = this.serialStatus.connected || this.simulationStatus.running;
    if (!active || this.lastLineAt === null) return;
    if (now() - this.lastLineAt <= DATA_WATCHDOG_MS) return;

    this.watchdogAlerted = true;
    this.pushAlert({
      severity: "warning",
      type: "sensor-silent",
      title: "No sensor data",
      message: `No frames received for ${Math.round(DATA_WATCHDOG_MS / 1000)} seconds. Check the wiring and make sure the firmware prints newline-terminated readings.`,
      distance: null,
      source: "system",
    });
    this.emit("snapshot", this.getSnapshot());
  }

  /* ---------------------------------------------------------------------- */
  /* Helpers                                                                */
  /* ---------------------------------------------------------------------- */

  private reevaluateCurrent(): void {
    if (!this.currentReading) return;
    const evaluation = evaluateDistance(this.currentReading.distance, this.settings);
    this.currentReading = {
      ...this.currentReading,
      proximityPercent: evaluation.proximityPercent,
      riskPercent: evaluation.riskPercent,
      risk: evaluation.risk,
      roadCondition: evaluation.roadCondition,
    };
  }

  private canAlert(key: string, cooldownMs: number): boolean {
    const last = this.lastAlertAt.get(key) ?? 0;
    const at = now();
    if (at - last < cooldownMs) return false;
    this.lastAlertAt.set(key, at);
    return true;
  }

  private pushAlert(input: {
    severity: AlertSeverity;
    type: AlertType;
    title: string;
    message: string;
    distance: number | null;
    source: Alert["source"];
  }): Alert {
    const alert: Alert = { id: newId(), timestamp: now(), ...input };
    this.alerts = [alert, ...this.alerts].slice(0, MAX_ALERTS);
    saveAlerts(this.alerts);
    this.emit("alert", alert);
    logger.event(
      alert.severity === "danger" ? "error" : alert.severity === "warning" ? "warn" : "info",
      `ALERT ${alert.title}: ${alert.message}`,
    );
    return alert;
  }

  private persistSettings(): void {
    saveSettings(this.settings);
  }

  private describeError(error: unknown): string {
    if (error instanceof Error) return error.message;
    return String(error);
  }
}

/* -------------------------------------------------------------------------- */
/* Process-wide singleton                                                     */
/* -------------------------------------------------------------------------- */

type GlobalWithCore = typeof globalThis & { __floodMonitorCore?: MonitorCore };

export function getCore(): MonitorCore {
  const globalRef = globalThis as GlobalWithCore;
  if (!globalRef.__floodMonitorCore) {
    globalRef.__floodMonitorCore = new MonitorCore();
  }
  return globalRef.__floodMonitorCore;
}
