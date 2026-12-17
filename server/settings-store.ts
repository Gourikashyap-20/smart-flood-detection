import fs from "node:fs";
import path from "node:path";

import {
  DEFAULT_SETTINGS,
  type Alert,
  type AppSettings,
  type SettingsPatch,
} from "../shared/types";
import { validateSettingsPatch } from "../shared/settings";
import { ALERTS_FILE, DATA_DIR, MAX_ALERTS, SETTINGS_FILE } from "./config";
import { badRequest } from "./errors";
import { logger } from "./logger";

function ensureDataDir(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (error) {
    logger.warn("Could not create the .data directory:", error);
  }
}

function readJsonFile<T>(file: string): T | null {
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, "utf8");
    if (raw.trim() === "") return null;
    return JSON.parse(raw) as T;
  } catch (error) {
    logger.warn(`Could not read ${path.basename(file)} - using defaults.`, error);
    return null;
  }
}

function writeJsonFile(file: string, value: unknown): void {
  try {
    ensureDataDir();
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), "utf8");
    fs.renameSync(tmp, file);
  } catch (error) {
    logger.warn(`Could not persist ${path.basename(file)}:`, error);
  }
}

/** Load persisted settings, falling back to defaults and dropping bad values. */
export function loadSettings(): AppSettings {
  const stored = readJsonFile<SettingsPatch>(SETTINGS_FILE);
  if (!stored) return { ...DEFAULT_SETTINGS };

  const { ok, settings, errors } = validateSettingsPatch(DEFAULT_SETTINGS, stored);
  if (!ok) {
    logger.warn("Stored settings were partially invalid, defaults used for:", errors);
  }
  return settings;
}

export function saveSettings(settings: AppSettings): void {
  writeJsonFile(SETTINGS_FILE, settings);
}

/** Validate an incoming patch; throws a 400 with field details when invalid. */
export function applySettingsPatch(
  base: AppSettings,
  patch: SettingsPatch,
): AppSettings {
  const { ok, settings, errors } = validateSettingsPatch(base, patch);
  if (!ok) {
    throw badRequest("Some settings are invalid.", errors);
  }
  return settings;
}

export function loadAlerts(): Alert[] {
  const stored = readJsonFile<Alert[]>(ALERTS_FILE);
  if (!Array.isArray(stored)) return [];
  return stored
    .filter((alert) => alert && typeof alert.timestamp === "number")
    .slice(0, MAX_ALERTS);
}

export function saveAlerts(alerts: Alert[]): void {
  writeJsonFile(ALERTS_FILE, alerts.slice(0, MAX_ALERTS));
}
