import {
  SETTINGS_LIMITS,
  type AppSettings,
  type SettingsPatch,
} from "./types";

export interface SettingsValidationResult {
  ok: boolean;
  settings: AppSettings;
  errors: Record<string, string>;
}

type NumericKey =
  | "baudRate"
  | "safeDistance"
  | "warningDistance"
  | "dangerDistance"
  | "minValidDistance"
  | "maxValidDistance"
  | "refreshInterval";

const NUMERIC_LABELS: Record<NumericKey, string> = {
  baudRate: "Baud rate",
  safeDistance: "Safe marking distance",
  warningDistance: "Warning distance",
  dangerDistance: "Danger distance",
  minValidDistance: "Minimum valid distance",
  maxValidDistance: "Maximum valid distance",
  refreshInterval: "Refresh interval",
};

/**
 * Merge a (possibly untrusted) settings patch onto a known-good base and
 * validate the result. Returns the merged settings plus a per-field error map
 * so both the REST API and the browser form can surface the exact problem.
 *
 * Pure function - no Node APIs - so it is safe to import on the client.
 */
export function validateSettingsPatch(
  base: AppSettings,
  patch: SettingsPatch,
): SettingsValidationResult {
  const errors: Record<string, string> = {};
  const next: AppSettings = { ...base };

  const takeNumber = (key: NumericKey, integer = false) => {
    if (!(key in patch)) return;
    const raw: unknown = patch[key];
    if (raw === undefined) return;
    if (typeof raw !== "number" && typeof raw !== "string") {
      errors[key] = `${NUMERIC_LABELS[key]} must be a number.`;
      return;
    }
    if (typeof raw === "string" && raw.trim() === "") {
      errors[key] = `${NUMERIC_LABELS[key]} is required.`;
      return;
    }
    const value = Number(raw);
    if (!Number.isFinite(value)) {
      errors[key] = `${NUMERIC_LABELS[key]} must be a number.`;
      return;
    }
    const limits = SETTINGS_LIMITS[key];
    if (value < limits.min || value > limits.max) {
      errors[key] =
        `${NUMERIC_LABELS[key]} must be between ${limits.min} and ${limits.max}.`;
      return;
    }
    if (integer && !Number.isInteger(value)) {
      errors[key] = `${NUMERIC_LABELS[key]} must be a whole number.`;
      return;
    }
    next[key] = value;
  };

  takeNumber("baudRate", true);
  takeNumber("safeDistance");
  takeNumber("warningDistance");
  takeNumber("dangerDistance");
  takeNumber("minValidDistance");
  takeNumber("maxValidDistance");
  takeNumber("refreshInterval", true);

  if ("calibratedAt" in patch) {
    const raw: unknown = patch.calibratedAt;
    if (raw === null || raw === undefined) {
      next.calibratedAt = null;
    } else if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
      next.calibratedAt = Math.floor(raw);
    } else {
      errors.calibratedAt = "Calibration timestamp must be a positive number or null.";
    }
  }

  if ("port" in patch) {
    const raw = patch.port;
    if (raw === null || raw === undefined || raw === "") {
      next.port = null;
    } else if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (trimmed.length > 200) {
        errors.port = "Serial port path is too long.";
      } else {
        next.port = trimmed === "" ? null : trimmed;
      }
    } else {
      errors.port = "Serial port must be a string or null.";
    }
  }

  if ("autoConnect" in patch) {
    if (typeof patch.autoConnect !== "boolean") {
      errors.autoConnect = "Auto connect must be true or false.";
    } else {
      next.autoConnect = patch.autoConnect;
    }
  }

  if ("simulationMode" in patch) {
    if (typeof patch.simulationMode !== "boolean") {
      errors.simulationMode = "Simulation mode must be true or false.";
    } else {
      next.simulationMode = patch.simulationMode;
    }
  }

  // Cross-field rules.
  if (!errors.safeDistance && !errors.warningDistance) {
    if (next.safeDistance <= next.warningDistance) {
      errors.safeDistance =
        "The safe marking must be further from the sensor than the warning marking (water is closer to the sensor when it rises).";
    }
  }
  if (!errors.warningDistance && !errors.dangerDistance) {
    if (next.dangerDistance >= next.warningDistance) {
      errors.dangerDistance =
        "Danger distance must be smaller than the warning distance - the water is closer to the sensor when it floods.";
    }
  }
  if (!errors.minValidDistance && !errors.maxValidDistance) {
    if (next.minValidDistance >= next.maxValidDistance) {
      errors.maxValidDistance =
        "Maximum valid distance must be greater than the minimum valid distance.";
    }
  }

  return { ok: Object.keys(errors).length === 0, settings: next, errors };
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Has the operator recorded the three physical markings? */
export function isCalibrated(settings: AppSettings): boolean {
  return typeof settings.calibratedAt === "number" && settings.calibratedAt > 0;
}

/**
 * Distance (cm) that corresponds to the GREEN / safe marking, i.e. the empty
 * end of the visual scale. Guarded so a mis-configured value can never invert
 * the scale.
 */
export function visualScaleTop(settings: AppSettings): number {
  return Math.max(
    settings.safeDistance,
    settings.warningDistance + 1,
    settings.dangerDistance + 2,
    1,
  );
}

/**
 * 0-100 position of the water between the calibrated markings:
 * 0% = water on the green/safe marking, 100% = water on the red/danger marking.
 *
 * This is a visual indicator anchored to the physical calibration - it is NOT a
 * calibrated water depth or volume.
 */
export function distanceToProximityPercent(
  distance: number,
  settings: AppSettings,
): number {
  return clampNumber(distanceToMarkingLevel(distance, settings) * 100, 0, 100);
}

/**
 * Same mapping as `distanceToProximityPercent` but unclamped: negative values
 * mean the water is below the safe marking, values above 1 mean the water is
 * above the danger marking. Used to draw the animated channel.
 */
export function distanceToMarkingLevel(
  distance: number,
  settings: AppSettings,
): number {
  const top = visualScaleTop(settings);
  const bottom = Math.max(settings.dangerDistance, 0);
  const span = top - bottom;
  if (span <= 0) return 0;
  return (top - distance) / span;
}
