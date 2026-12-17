import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../shared/types";
import { SOCKET_PATH } from "./config";
import type { MonitorCore } from "./core";
import { logger } from "./logger";

export type RealtimeServer = SocketIOServer<
  ClientToServerEvents,
  ServerToClientEvents
>;

/**
 * Attach the Socket.IO endpoint to the shared HTTP server and mirror every
 * core event onto the wire. New clients immediately receive the full snapshot,
 * the alert log and the reading history so the dashboard is never blank.
 */
export function attachRealtime(
  httpServer: HttpServer,
  core: MonitorCore,
): RealtimeServer {
  const io: RealtimeServer = new SocketIOServer(httpServer, {
    path: SOCKET_PATH,
    serveClient: false,
    cors: { origin: true, credentials: true },
  });

  io.on("connection", (socket) => {
    logger.info(`Dashboard client connected (${socket.id}).`);

    socket.emit("sensor:status", core.getSnapshot());
    socket.emit("alerts:history", core.getAlerts());
    socket.emit("sensor:history", core.getReadings());

    socket.on("client:hello", (callback) => {
      if (typeof callback === "function") callback();
    });

    socket.on("disconnect", (reason) => {
      logger.info(`Dashboard client ${socket.id} disconnected (${reason}).`);
    });
  });

  core.on("reading", (reading) => io.emit("sensor:data", reading));
  core.on("snapshot", (snapshot) => io.emit("sensor:status", snapshot));
  core.on("alert", (alert) => io.emit("sensor:alert", alert));
  core.on("connected", (payload) => io.emit("sensor:connected", payload));
  core.on("disconnected", (payload) => io.emit("sensor:disconnected", payload));
  core.on("error", (payload) => io.emit("sensor:error", payload));

  return io;
}
