/**
 * Shared contracts.
 *
 * This module is imported by BOTH the Node backend (`server/`) and the React
 * frontend (`src/`). Keep it free of Node/DOM specific imports so it stays
 * portable. It intentionally contains a few runtime constants (defaults and
 * validation limits) so the client can validate forms with exactly the same
 * rules the server enforces.
 *
 * ---------------------------------------------------------------------------
 * SENSOR MODEL  (important)
 * ---------------------------------------------------------------------------
 * Hardware: Arduino Uno + HC-SR04 ultrasonic sensor + USB serial, with three
 * physical water-level markings (Safe / Warning / Danger) and three matching
 * LEDs (green / yellow / red).
 *
 * The HC-SR04 sits on an elevated pole beside the water channel, perfectly
 * horizontal, facing the water. It measures the distance between the sensor and
 * the water surface.
 *
 *      distance  =  distance(sensor, water surface)   [cm]
 *
 * As the water level rises the surface moves closer to the sensor, so `distance`
 * DECREASES. The measured distance is therefore the primary flood-detection
 * parameter.
 *
 * The three distance thresholds are obtained by CALIBRATION: the operator puts
 * the water on each physical marking and records the reading. We never convert
 * distance into a water depth, and we never present an arbitrary percentage as
 * a measured water level. A water level is only ever shown when the firmware
 * explicitly reports one.
 */

/* -------------------------------------------------------------------------- */
/* Enums / unions                                                             */
/* -------------------------------------------------------------------------- */

/** Flood risk derived purely from the measured distance. */
export type RiskLevel = "SAFE" | "WARNING" | "DANGER";

/** Road usability derived from the flood risk. */
export type RoadCondition = "SAFE" | "CAUTION" | "FLOODED";

/** Where a reading came from. Sources are never mixed without being labelled. */
export type ReadingSource = "serial" | "simulation" | "mock";

/** Severity used by the alert log. */
export type AlertSeverity = "info" | "warning" | "danger";

/** Machine readable alert categories. */
export type AlertType =
  | "sensor-connected"
  | "sensor-disconnected"
  | "warning-level"
  | "danger-level"
  | "returned-to-safe"
  | "invalid-data"
  | "sensor-silent"
  | "simulation-started"
  | "simulation-stopped"
  | "mock-feed"
  | "calibration-updated"
  | "settings-updated";

/* -------------------------------------------------------------------------- */
/* Sensor reading                                                             */
/* -------------------------------------------------------------------------- */

export interface SensorReading {
  /** Unique id for React keys / dedupe. */
  id: string;
  /** Unix epoch milliseconds. */
  timestamp: number;
  /** Measured distance in cm between sensor and water surface. */
  distance: number;
  /**
   * Water level in cm *only if the firmware explicitly sent one*. `null`
   * otherwise - it is never synthesised on the server.
   */
  reportedWaterLevel: number | null;
  /**
   * 0-100 "how close the water is to the sensor" used purely to drive the
   * visual indicators. Derived from distance and the visual reference
   * distance; it is NOT a calibrated water depth.
   */
  proximityPercent: number;
  /** 0-100 indicative flood risk index derived from the distance thresholds. */
  riskPercent: number;
  risk: RiskLevel;
  roadCondition: RoadCondition;
  source: ReadingSource;
  /** Raw line exactly as received on the wire. */
  raw: string;
}

/* -------------------------------------------------------------------------- */
/* Settings                                                                   */
/* -------------------------------------------------------------------------- */

/**
 * Distance thresholds. The three values mirror the three physical markings
 * painted on the water channel and are produced by the calibration interface.
 *
 * Safe    : distance >  warningDistance
 * Warning : dangerDistance < distance <= warningDistance
 * Danger  : distance <= dangerDistance
 *
 * The water surface is closest to the sensor when the water is highest, so all
 * three values decrease as the water rises. `tankHeight - distance` is never
 * used: no water depth is derived without a calibrated reference geometry.
 */
export interface AppSettings {
  /** Serial port path, e.g. "COM4" or "/dev/ttyUSB0". `null` = not selected. */
  port: string | null;
  /** Serial baud rate. Default 9600. */
  baudRate: number;
  /**
   * Sensor reading (cm) recorded while the water sits on the GREEN / Safe
   * marking. This is the top (empty) end of the visual scale.
   */
  safeDistance: number;
  /**
   * Sensor reading (cm) recorded while the water sits on the YELLOW / Warning
   * marking. `distance <= this` (and above the danger value) => WARNING.
   */
  warningDistance: number;
  /**
   * Sensor reading (cm) recorded while the water sits on the RED / Danger
   * marking. `distance <= this` => DANGER.
   */
  dangerDistance: number;
  /**
   * Epoch ms of the last successful calibration save. `null` means the
   * markings have not been recorded yet, and the dashboard says so.
   */
  calibratedAt: number | null;
  /** Smallest distance the sensor is trusted to report (cm). */
  minValidDistance: number;
  /** Largest distance the sensor is trusted to report (cm). */
  maxValidDistance: number;
  /** Whether the simulator is currently driving the dashboard. */
  simulationMode: boolean;
  /** UI refresh / simulation tick interval in milliseconds. */
  refreshInterval: number;
  /** Try to reopen the saved port automatically on server start. */
  autoConnect: boolean;
}

/** Hard validation limits, shared by the API and the settings form. */
export const SETTINGS_LIMITS = {
  baudRate: { min: 300, max: 1_000_000 },
  safeDistance: { min: 2, max: 2000 },
  warningDistance: { min: 1, max: 1000 },
  dangerDistance: { min: 0, max: 999 },
  minValidDistance: { min: 0, max: 1000 },
  maxValidDistance: { min: 1, max: 5000 },
  refreshInterval: { min: 100, max: 10_000 },
} as const;

export const BAUD_RATES = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400,
] as const;

/** The live graph keeps the 50 most recent readings (see brief). */
export const MAX_READINGS = 50;

/** How many alerts the log keeps. */
export const MAX_ALERTS = 200;

export const DEFAULT_SETTINGS: AppSettings = {
  port: null,
  baudRate: 9600,
  safeDistance: 60,
  warningDistance: 30,
  dangerDistance: 15,
  calibratedAt: null,
  minValidDistance: 2,
  maxValidDistance: 400,
  simulationMode: false,
  refreshInterval: 1000,
  autoConnect: false,
};

/** A settings patch coming from the client. */
export type SettingsPatch = Partial<Omit<AppSettings, "simulationMode">> & {
  simulationMode?: boolean;
};

/* -------------------------------------------------------------------------- */
/* Runtime status / snapshot                                                  */
/* -------------------------------------------------------------------------- */

export interface SerialStatus {
  connected: boolean;
  connecting: boolean;
  port: string | null;
  baudRate: number | null;
  connectedAt: number | null;
  lastError: string | null;
}

export interface SimulationStatus {
  running: boolean;
  startedAt: number | null;
  /**
   * True while keyboard-controlled simulation (Ctrl+Shift+S + W/S/F) owns the
   * reading pipeline. Distinct from `running`, which means the built-in
   * simulator generator timer is ticking.
   */
  keyboardControlled: boolean;
}

export interface SensorError {
  message: string;
  at: number;
  raw: string | null;
  /** How many bad frames arrived in a row. */
  consecutive: number;
}

export interface SensorStats {
  totalReadings: number;
  invalidReadings: number;
  /** Blank lines (heartbeats, trailing newlines) seen on the wire. */
  emptyLines: number;
  /** First and last accepted reading timestamps. */
  firstReadingAt: number | null;
  lastReadingAt: number | null;
  lastRawLine: string | null;
  /** Set while the newest frame could not be used. */
  sensorError: SensorError | null;
  /** When the current measurement session (serial or simulation) started. */
  activeSince: number | null;
}

export interface MonitorSnapshot {
  reading: SensorReading | null;
  serial: SerialStatus;
  simulation: SimulationStatus;
  stats: SensorStats;
  settings: AppSettings;
  /** Server clock, so the UI can show drift between client and server. */
  serverTime: number;
  /** Server process uptime in ms. */
  serverUptime: number;
}

/* -------------------------------------------------------------------------- */
/* Ports / alerts                                                             */
/* -------------------------------------------------------------------------- */

export interface SerialPortInfo {
  path: string;
  manufacturer: string | null;
  serialNumber: string | null;
  pnpId: string | null;
  locationId: string | null;
  friendlyName: string | null;
  vendorId: string | null;
  productId: string | null;
}

export interface Alert {
  id: string;
  timestamp: number;
  severity: AlertSeverity;
  type: AlertType;
  title: string;
  message: string;
  /** Distance (cm) at the moment the alert fired, when relevant. */
  distance: number | null;
  source: ReadingSource | "system";
}

/* -------------------------------------------------------------------------- */
/* REST payloads                                                              */
/* -------------------------------------------------------------------------- */

export interface HealthResponse {
  status: "ok";
  name: string;
  version: string;
  uptime: number;
  serverTime: number;
  serial: SerialStatus;
  simulation: SimulationStatus;
  stats: SensorStats;
}

export interface PortsResponse {
  ports: SerialPortInfo[];
  /** Path of a likely Arduino/ESP32 device, if one can be guessed. */
  suggested: string | null;
}

export interface ConnectRequest {
  port: string;
  baudRate?: number;
}

export interface LatestResponse {
  snapshot: MonitorSnapshot;
  history: SensorReading[];
}

export interface AlertsResponse {
  alerts: Alert[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
  };
}

export type ActionResult = {
  ok: true;
  settings?: AppSettings;
  serial?: SerialStatus;
  simulation?: SimulationStatus;
  message?: string;
};

/* -------------------------------------------------------------------------- */
/* Socket.IO event maps                                                       */
/* -------------------------------------------------------------------------- */

export interface ServerToClientEvents {
  "sensor:data": (reading: SensorReading) => void;
  "sensor:status": (snapshot: MonitorSnapshot) => void;
  "sensor:connected": (payload: {
    port: string;
    baudRate: number;
    at: number;
  }) => void;
  "sensor:disconnected": (payload: {
    port: string | null;
    reason: string;
    at: number;
  }) => void;
  "sensor:error": (payload: {
    message: string;
    code: string;
    at: number;
    raw?: string | null;
  }) => void;
  "sensor:alert": (alert: Alert) => void;
  "alerts:history": (alerts: Alert[]) => void;
  "sensor:history": (readings: SensorReading[]) => void;
}

export interface ClientToServerEvents {
  "client:hello": (cb?: () => void) => void;
}
