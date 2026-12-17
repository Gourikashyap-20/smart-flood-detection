import type { IncomingMessage, ServerResponse } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";

import type { SettingsPatch } from "../shared/types";
import type { MonitorCore } from "./core";
import { HttpError, badRequest, forbidden } from "./errors";
import { logger } from "./logger";

const MAX_BODY_BYTES = 64 * 1024;

function applyCors(req: IncomingMessage, res: ServerResponse): void {
  res.setHeader("access-control-allow-origin", req.headers.origin ?? "*");
  res.setHeader("access-control-allow-credentials", "true");
  res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  res.setHeader("vary", "origin");
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(body),
    "cache-control": "no-store",
  });
  res.end(body);
}

function readRawBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;

    req.on("data", (chunk: Buffer) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        reject(new HttpError(413, "payload_too_large", "Request body is too large."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });

    req.on("error", (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

function parseJsonBody(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === "") return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    throw new HttpError(400, "invalid_json", "Request body must be valid JSON.");
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return parseJsonBody(await readRawBody(req));
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export type ApiHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/**
 * Timing-safe token check. Both sides are hashed to a fixed length first so
 * neither the secret nor its length can leak through comparison timing.
 */
function tokensMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

/**
 * Authorization gate for simulation-control endpoints.
 *
 * The token lives ONLY in the server environment (`SIMULATION_CONTROL_TOKEN`,
 * set as a Render env var) - never in frontend source. While the variable is
 * unset the controls stay open (fail-open, matching the project's
 * dependency-free conventions); once set, every simulation-control request
 * must carry the token in `x-simulation-token` or `authorization: Bearer`.
 * Ordinary dashboard viewing never requires it.
 */
function requireSimulationController(req: IncomingMessage): void {
  const expected = process.env.SIMULATION_CONTROL_TOKEN;
  if (!expected) return;

  const rawHeader = req.headers["x-simulation-token"];
  const headerToken = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  const authorization = req.headers.authorization;
  const bearer =
    authorization && authorization.startsWith("Bearer ")
      ? authorization.slice("Bearer ".length)
      : undefined;
  const provided = headerToken ?? bearer ?? "";

  if (!tokensMatch(provided, expected)) {
    throw forbidden(
      "Simulation controls are locked. Provide the controller token via the x-simulation-token header.",
    );
  }
}

/**
 * Tiny hand-rolled REST router. Keeping it dependency-free means the API and
 * the Socket.IO endpoint always run in the same process as the serial port.
 */
export function createApiHandler(core: MonitorCore): ApiHandler {
  return async function handleApi(req, res) {
    applyCors(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const route = `${req.method ?? "GET"} ${pathname}`;

    try {
      switch (route) {
        case "GET /api/health":
          return sendJson(res, 200, core.health());

        case "GET /api/serial/ports":
          return sendJson(res, 200, await core.listPorts());

        case "POST /api/serial/connect": {
          const body = asRecord(await readJsonBody(req));
          const port = typeof body.port === "string" ? body.port.trim() : "";
          if (port === "") {
            throw badRequest("A serial port is required.", {
              port: "Choose a serial port before connecting.",
            });
          }
          const rawBaud = body.baudRate;
          const baudRate =
            rawBaud === undefined || rawBaud === null ? undefined : Number(rawBaud);
          const serial = await core.connectSerial(port, baudRate);
          return sendJson(res, 200, { ok: true, serial, settings: core.getSettings() });
        }

        case "POST /api/serial/disconnect": {
          const serial = await core.disconnectSerial("disconnected by operator");
          return sendJson(res, 200, { ok: true, serial });
        }

        case "GET /api/sensor/latest":
          return sendJson(res, 200, {
            snapshot: core.getSnapshot(),
            history: core.getReadings(),
          });

        case "GET /api/alerts":
          return sendJson(res, 200, { alerts: core.getAlerts() });

        case "POST /api/alerts/clear": {
          core.clearAlerts();
          return sendJson(res, 200, { ok: true, alerts: core.getAlerts() });
        }

        /* ------------------------------------------------------------------ */
        /* External mock feed (scripts/mock-feed.mjs)                          */
        /* ------------------------------------------------------------------ */
        case "POST /api/mock/ingest": {
          const text = await readRawBody(req);
          const contentType = String(req.headers["content-type"] ?? "");
          let frame: string;

          if (contentType.includes("json")) {
            const parsed = asRecord(parseJsonBody(text));
            const distance =
              parsed.distance ??
              parsed.distanceCm ??
              parsed.distance_cm ??
              parsed.cm ??
              parsed.value;
            if (distance === undefined || distance === null) {
              throw badRequest("A 'distance' value in cm is required.", {
                distance: 'Send {"distance": 25.6} or a plain number as the body.',
              });
            }
            frame = JSON.stringify({
              distance,
              ...(parsed.waterLevel !== undefined && parsed.waterLevel !== null
                ? { waterLevel: parsed.waterLevel }
                : {}),
            });
          } else {
            // Bare body: treated as a raw device frame ("25.6" / '{"distance":25.6}').
            frame = text.trim();
          }

          if (frame === "") {
            throw badRequest("The request body must contain a reading.");
          }

          const result = await core.ingestExternal(frame);
          return sendJson(res, 200, {
            ok: result.status === "ok",
            status: result.status,
            ...(result.status === "invalid" ? { reason: result.reason } : {}),
            reading: core.getSnapshot().reading,
          });
        }

        case "POST /api/mock/stop": {
          core.notifyMockStopped();
          return sendJson(res, 200, { ok: true });
        }

        case "GET /api/settings":
          return sendJson(res, 200, core.getSettings());

        case "POST /api/settings": {
          // Body is untrusted; `updateSettings` runs the shared validator and
          // throws a 400 with per-field details when anything is wrong.
          const patch = asRecord(await readJsonBody(req)) as unknown as SettingsPatch;
          // Toggling simulation is a simulation control: gate only that key so
          // ordinary settings edits stay available to viewers.
          if ("simulationMode" in patch) requireSimulationController(req);
          const settings = await core.updateSettings(patch);
          return sendJson(res, 200, { ok: true, settings });
        }

        case "POST /api/simulation/start": {
          requireSimulationController(req);
          const simulation = await core.startSimulation();
          return sendJson(res, 200, {
            ok: true,
            simulation,
            settings: core.getSettings(),
          });
        }

        case "POST /api/simulation/stop": {
          requireSimulationController(req);
          const simulation = await core.stopSimulation();
          return sendJson(res, 200, {
            ok: true,
            simulation,
            settings: core.getSettings(),
          });
        }

        case "POST /api/simulation/set-distance": {
          requireSimulationController(req);
          const body = asRecord(await readJsonBody(req));
          const distance = typeof body.distance === "number" ? body.distance : null;
          if (distance === null || isNaN(distance)) {
            throw badRequest("A valid 'distance' value (number) is required.", {
              distance: "Send { \"distance\": 25.6 } with a numeric value.",
            });
          }
          const result = core.setSimulationDistance(distance);
          return sendJson(res, 200, {
            ok: result.status === "ok",
            status: result.status,
            ...(result.status === "invalid" ? { reason: result.reason } : {}),
            reading: core.getSnapshot().reading,
          });
        }

        case "POST /api/simulation/stop-keyboard": {
          requireSimulationController(req);
          core.stopKeyboardSimulation();
          return sendJson(res, 200, { ok: true });
        }

        default:
          return sendJson(res, 404, {
            error: {
              code: "not_found",
              message: `No API route matches "${route}".`,
            },
          });
      }
    } catch (error) {
      if (error instanceof HttpError) {
        return sendJson(res, error.status, {
          error: {
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          },
        });
      }
      logger.error(`Unhandled API error on ${route}:`, error);
      return sendJson(res, 500, {
        error: { code: "internal_error", message: "Unexpected server error." },
      });
    }
  };
}
