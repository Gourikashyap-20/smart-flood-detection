import type {
  AppSettings,
  RiskLevel,
  RoadCondition,
} from "../shared/types";
import { clamp, coerceFiniteNumber, round } from "./utils";
import { distanceToProximityPercent, visualScaleTop } from "../shared/settings";

/** A frame that passed validation. */
export interface ParsedReading {
  distance: number;
  /** Only present when the firmware explicitly sent a water level. */
  reportedWaterLevel: number | null;
  raw: string;
}

export type ParseOutcome =
  | { kind: "empty"; raw: string }
  | { kind: "ok"; reading: ParsedReading }
  | { kind: "invalid"; reason: string; raw: string };

/** Field aliases accepted in JSON frames so different firmwares just work. */
const DISTANCE_KEYS = ["distance", "distanceCm", "distance_cm", "dist", "cm", "value"];
const WATER_LEVEL_KEYS = ["waterLevel", "water_level", "waterLevelCm", "water_level_cm", "level"];

function pickNumber(record: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    if (key in record) {
      const value = coerceFiniteNumber(record[key]);
      if (value !== null) return value;
      // Present but not a usable number -> treat as "no echo".
      if (record[key] === null || record[key] === undefined) return null;
      return Number.NaN;
    }
  }
  return null;
}

/**
 * Parse a single newline-delimited serial frame.
 *
 * Supported formats:
 *   - `25.6`
 *   - `{"distance":25.6}`
 *   - `{"distance":25.6,"waterLevel":14.4}`
 *
 * The HC-SR04 returns <= 0 when no echo is received; those frames are rejected
 * (never treated as "0 cm of water").
 */
export function parseSensorLine(input: string, settings: AppSettings): ParseOutcome {
  const raw = input.replace(/\r$/, "");
  const trimmed = raw.trim();

  if (trimmed === "") {
    return { kind: "empty", raw };
  }

  let distanceValue: number | null;
  let reportedWaterLevel: number | null = null;

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return { kind: "invalid", reason: "Malformed JSON frame.", raw };
    }

    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return { kind: "invalid", reason: "JSON frame is not an object.", raw };
    }

    const record = parsed as Record<string, unknown>;
    const found = pickNumber(record, DISTANCE_KEYS);

    if (found === null) {
      return { kind: "invalid", reason: "JSON frame has no usable 'distance' field.", raw };
    }
    if (Number.isNaN(found)) {
      return { kind: "invalid", reason: "JSON 'distance' field is not a number.", raw };
    }
    distanceValue = found;

    const level = pickNumber(record, WATER_LEVEL_KEYS);
    if (level !== null && !Number.isNaN(level) && level >= 0 && level <= 1000) {
      reportedWaterLevel = round(level, 2);
    }
  } else {
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return { kind: "invalid", reason: "Frame is not a number or JSON object.", raw };
    }
    distanceValue = parsed;
  }

  if (distanceValue === null || !Number.isFinite(distanceValue)) {
    return { kind: "invalid", reason: "Distance is not a finite number.", raw };
  }

  if (distanceValue <= 0) {
    return {
      kind: "invalid",
      reason: "Ultrasonic sensor reported no echo (non-positive distance).",
      raw,
    };
  }

  if (distanceValue < settings.minValidDistance || distanceValue > settings.maxValidDistance) {
    return {
      kind: "invalid",
      reason: `Distance ${round(distanceValue, 1)} cm is outside the accepted range (${settings.minValidDistance}-${settings.maxValidDistance} cm).`,
      raw,
    };
  }

  return {
    kind: "ok",
    reading: { distance: round(distanceValue, 2), reportedWaterLevel, raw: trimmed },
  };
}

export interface RiskEvaluation {
  risk: RiskLevel;
  roadCondition: RoadCondition;
  proximityPercent: number;
  riskPercent: number;
}

/**
 * Classify a validated distance and derive the purely-visual indicators.
 *
 * SAFE    : distance >  warningDistance
 * WARNING : dangerDistance < distance <= warningDistance
 * DANGER  : distance <= dangerDistance
 */
export function evaluateDistance(
  distance: number,
  settings: AppSettings,
): RiskEvaluation {
  const warning = settings.warningDistance;
  const danger = settings.dangerDistance;

  let risk: RiskLevel;
  if (distance <= danger) risk = "DANGER";
  else if (distance <= warning) risk = "WARNING";
  else risk = "SAFE";

  const roadCondition: RoadCondition =
    risk === "DANGER" ? "FLOODED" : risk === "WARNING" ? "CAUTION" : "SAFE";

  // Visual scale: 0% on the safe marking, 100% on the danger marking.
  const safe = visualScaleTop(settings);
  const proximityPercent = round(
    distanceToProximityPercent(distance, settings),
    1,
  );

  // Indicative risk index with bends at the calibrated markings:
  // safe -> 0%, warning -> 50%, danger -> 85%, water at the sensor -> 100%.
  let riskPercent: number;
  if (distance >= safe) {
    riskPercent = 0;
  } else if (danger > 0 && distance <= danger) {
    const t = clamp((danger - Math.max(distance, 0)) / danger, 0, 1);
    riskPercent = 85 + t * 15;
  } else if (distance <= danger) {
    riskPercent = 100;
  } else if (warning > danger && distance <= warning) {
    const t = clamp((warning - distance) / (warning - danger), 0, 1);
    riskPercent = 50 + t * 35;
  } else if (distance <= warning) {
    riskPercent = 50;
  } else if (safe > warning) {
    const t = clamp((safe - distance) / (safe - warning), 0, 1);
    riskPercent = t * 50;
  } else {
    riskPercent = 0;
  }

  return {
    risk,
    roadCondition,
    proximityPercent,
    riskPercent: round(clamp(riskPercent, 0, 100), 1),
  };
}
