import path from "node:path";

/** Human readable project name (shown in the header and API health). */
export const APP_NAME = "Smart Flood Detection & Road Safety Monitoring System";
export const APP_SHORT_NAME = "FloodWatch";
export const VERSION = "1.0.0";

/** Where the app listens. Overridable for tests / alternate machines. */
export const PORT = Number(process.env.PORT ?? 5678);
export const HOST = process.env.HOST ?? (process.env.RENDER ? "0.0.0.0" : "localhost");
export const IS_DEV = process.env.NODE_ENV !== "production";

/** Runtime state that must survive a restart. Lives outside `src`/`.next`. */
export const DATA_DIR = path.join(process.cwd(), ".data");
export const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");
export const ALERTS_FILE = path.join(DATA_DIR, "alerts.json");

/** Graphs keep the 50 most recent readings (see brief). */
export { MAX_ALERTS, MAX_READINGS } from "../shared/types";

/** Socket.IO path (kept explicit so the client and server never disagree). */
export const SOCKET_PATH = "/socket.io";

/** If a connected device goes quiet for this long we raise a warning. */
export const DATA_WATCHDOG_MS = 15_000;
