import type {
  Alert,
  AppSettings,
  HealthResponse,
  LatestResponse,
  PortsResponse,
  SensorReading,
  SerialStatus,
  SettingsPatch,
  SimulationStatus,
} from "@shared/types";

// Backend URL - defaults to same origin, but can be overridden via NEXT_PUBLIC_BACKEND_URL
const BACKEND_BASE_URL = process.env.NEXT_PUBLIC_BACKEND_URL ?? "";

// Controller token for simulation-control endpoints. Typed once by the
// operator in the browser (prompted on a 403), kept per tab in sessionStorage
// so it is never compiled into the bundle and never shared with viewers.
const CONTROLLER_TOKEN_KEY = "flood.controllerToken";

export function getControllerToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(CONTROLLER_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setControllerToken(token: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CONTROLLER_TOKEN_KEY, token);
  } catch {
    /* storage unavailable - the token simply is not persisted for this tab */
  }
}

// Helper to construct full API URLs
function apiUrl(path: string): string {
  if (BACKEND_BASE_URL) {
    return `${BACKEND_BASE_URL}${path}`;
  }
  return path;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code: string,
    details?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorBody {
  error?: {
    message?: string;
    code?: string;
    details?: Record<string, string>;
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Only simulation-control calls ever carry the controller token; viewing and
  // every other request go out exactly as before.
  const controllerToken = path.startsWith("/api/simulation/")
    ? getControllerToken()
    : null;
  const response = await fetch(apiUrl(path), {
    ...init,
    cache: "no-store",
    headers: {
      "content-type": "application/json",
      ...(controllerToken ? { "x-simulation-token": controllerToken } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text !== "") {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = (payload ?? {}) as ErrorBody;
    throw new ApiError(
      body.error?.message ?? `Request failed with status ${response.status}.`,
      response.status,
      body.error?.code ?? "request_failed",
      body.error?.details,
    );
  }

  return payload as T;
}

/** Thin typed wrapper around the REST API exposed by the custom server. */
export const api = {
  health: () => request<HealthResponse>("/api/health"),
  ports: () => request<PortsResponse>("/api/serial/ports"),
  connect: (port: string, baudRate?: number) =>
    request<{ ok: true; serial: SerialStatus; settings: AppSettings }>(
      "/api/serial/connect",
      { method: "POST", body: JSON.stringify({ port, baudRate }) },
    ),
  disconnect: () =>
    request<{ ok: true; serial: SerialStatus }>("/api/serial/disconnect", {
      method: "POST",
    }),
  latest: () => request<LatestResponse>("/api/sensor/latest"),
  alerts: () => request<{ alerts: Alert[] }>("/api/alerts"),
  clearAlerts: () =>
    request<{ ok: true; alerts: Alert[] }>("/api/alerts/clear", { method: "POST" }),
  settings: () => request<AppSettings>("/api/settings"),
  saveSettings: (patch: SettingsPatch) =>
    request<{ ok: true; settings: AppSettings }>("/api/settings", {
      method: "POST",
      body: JSON.stringify(patch),
    }),
  startSimulation: () =>
    request<{ ok: true; simulation: SimulationStatus; settings: AppSettings }>(
      "/api/simulation/start",
      { method: "POST" },
    ),
  stopSimulation: () =>
    request<{ ok: true; simulation: SimulationStatus; settings: AppSettings }>(
      "/api/simulation/stop",
      { method: "POST" },
    ),
  setSimulationDistance: (distance: number) =>
    request<{ ok: boolean; status: string; reason?: string; reading: SensorReading | null }>(
      "/api/simulation/set-distance",
      { method: "POST", body: JSON.stringify({ distance }) },
    ),
  stopKeyboardSimulation: () =>
    request<{ ok: boolean }>("/api/simulation/stop-keyboard", { method: "POST" }),
};

// Export the backend URL for use in other components
export const BACKEND_URL = BACKEND_BASE_URL;

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong.";
}
