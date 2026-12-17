import { createServer } from "node:http";

import next from "next";

import { createApiHandler } from "./api";
import { APP_NAME, APP_SHORT_NAME, HOST, IS_DEV, PORT, VERSION } from "./config";
import { getCore } from "./core";
import { logger } from "./logger";
import { attachRealtime } from "./realtime";

async function main(): Promise<void> {
  const core = getCore();
  const apiHandler = createApiHandler(core);
  let nextHandler: ((req: unknown, res: unknown) => unknown) | null = null;

  // One HTTP server for everything: REST API, Socket.IO and the Next.js app.
  const server = createServer((req, res) => {
    const pathname = (req.url ?? "/").split("?")[0];

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      void apiHandler(req, res);
      return;
    }

    if (!nextHandler) {
      res.statusCode = 503;
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.end("Server is starting up, please retry in a moment...");
      return;
    }

    Promise.resolve(nextHandler(req, res)).catch((error) => {
      logger.error("Next.js request handler failed:", error);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.end("Internal Server Error");
      }
    });
  });

  const app = next({
    dev: IS_DEV,
    hostname: HOST,
    port: PORT,
    httpServer: server,
    // Webpack (not Turbopack) is the well-tested path for custom servers.
    turbopack: false,
  });

  await app.prepare();
  nextHandler = app.getRequestHandler() as unknown as (
    req: unknown,
    res: unknown,
  ) => unknown;

  attachRealtime(server, core);
  await core.init();

  server.listen(PORT, HOST, () => {
    const url = `http://${HOST === "0.0.0.0" ? "localhost" : HOST}:${PORT}`;
    logger.info(
      [
        "",
        "  ╔══════════════════════════════════════════════════════════════╗",
        `  ║  ${APP_SHORT_NAME.padEnd(58)}║`,
        `  ║  ${APP_NAME.slice(0, 56).padEnd(58)}║`,
        "  ╚══════════════════════════════════════════════════════════════╝",
        `  Dashboard     ${url}`,
        `  REST API      ${url}/api/health`,
        `  Socket.IO     ${url}/socket.io`,
        `  Mode          ${IS_DEV ? "development" : "production"}   (v${VERSION})`,
        "",
      ].join("\n"),
    );
  });

  server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
      logger.error(
        `Port ${PORT} is already in use. Stop the other process (or set PORT=...) and try again.`,
      );
      process.exit(1);
    }
    logger.error("HTTP server error:", error);
  });

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`Received ${signal} - closing serial port and shutting down.`);
    core.dispose();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2500).unref();
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  // A malformed serial frame must never be able to kill the backend.
  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception:", error);
  });
  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection:", reason);
  });
}

main().catch((error) => {
  logger.error("Fatal startup error:", error);
  process.exit(1);
});
