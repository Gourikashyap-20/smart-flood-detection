type Level = "info" | "warn" | "error";

function stamp(): string {
  return new Date().toISOString().slice(11, 23);
}

function write(level: Level, args: unknown[]): void {
  if (level === "error") {
    console.error(`[${stamp()}] [flood:ERROR]`, ...args);
  } else if (level === "warn") {
    console.warn(`[${stamp()}] [flood:WARN]`, ...args);
  } else {
    console.log(`[${stamp()}] [flood]`, ...args);
  }
}

/**
 * Tiny structured logger. Keeps the console readable while the Next.js dev
 * output is also writing to the same terminal.
 */
export const logger = {
  info(...args: unknown[]): void {
    write("info", args);
  },
  warn(...args: unknown[]): void {
    write("warn", args);
  },
  error(...args: unknown[]): void {
    write("error", args);
  },
  event(level: Level, ...args: unknown[]): void {
    write(level, args);
  },
};
