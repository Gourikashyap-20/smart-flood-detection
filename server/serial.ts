import { ReadlineParser } from "@serialport/parser-readline";
import { SerialPort } from "serialport";

import type { SerialPortInfo } from "../shared/types";
import { TypedEmitter } from "./emitter";
import { logger } from "./logger";

export interface SerialOpenInfo {
  path: string;
  baudRate: number;
}

export interface SerialCloseInfo {
  path: string | null;
  baudRate: number | null;
  /** true when we closed it ourselves (disconnect button / shutdown). */
  expected: boolean;
}

export type SerialEvents = {
  open: [SerialOpenInfo];
  close: [SerialCloseInfo];
  line: [string];
  error: [Error];
};

const ARDUINO_HINTS =
  /arduino|ch340|ch341|cp210|silicon labs|ftdi|wch|esp32|esp8266|usb serial|usb-serial|prolific|atmel/i;

/**
 * Owns exactly one SerialPort instance. Enforces a single connection and turns
 * the raw byte stream into newline-delimited frames.
 */
export class SerialManager extends TypedEmitter<SerialEvents> {
  private port: SerialPort | null = null;
  private parser: ReadlineParser | null = null;
  private closingIntentionally = false;

  get isOpen(): boolean {
    return Boolean(this.port?.isOpen);
  }

  get path(): string | null {
    return this.port?.path ?? null;
  }

  get baudRate(): number | null {
    return this.port?.baudRate ?? null;
  }

  static async listPorts(): Promise<SerialPortInfo[]> {
    try {
      const ports = await SerialPort.list();
      return ports.map((info) => {
        const extra = info as unknown as Record<string, unknown>;
        return {
          path: info.path,
          manufacturer: info.manufacturer ?? null,
          serialNumber: info.serialNumber ?? null,
          pnpId: info.pnpId ?? null,
          locationId: info.locationId ?? null,
          friendlyName:
            typeof extra.friendlyName === "string" ? extra.friendlyName : null,
          vendorId: info.vendorId ?? null,
          productId: info.productId ?? null,
        } satisfies SerialPortInfo;
      });
    } catch (error) {
      logger.error("Failed to enumerate serial ports:", error);
      return [];
    }
  }

  /** Best-effort guess at which port is the microcontroller. */
  static suggestPort(ports: SerialPortInfo[]): string | null {
    if (ports.length === 0) return null;
    const scored = ports
      .map((port) => {
        const haystack = [
          port.path,
          port.manufacturer,
          port.friendlyName,
          port.pnpId,
        ]
          .filter(Boolean)
          .join(" ");
        let score = 0;
        if (ARDUINO_HINTS.test(haystack)) score += 10;
        if (/^COM\d+$/i.test(port.path)) score += 1;
        if (/^\/dev\/(ttyUSB|ttyACM)/.test(port.path)) score += 3;
        return { port, score };
      })
      .sort((a, b) => b.score - a.score);
    return scored[0]?.port.path ?? null;
  }

  /** Open a port. Rejects if another connection is already active. */
  async open(path: string, baudRate: number): Promise<void> {
    if (this.port) {
      throw new Error("A serial port is already open. Disconnect first.");
    }

    const port = new SerialPort({ path, baudRate, autoOpen: false });
    const parser = port.pipe(new ReadlineParser({ delimiter: "\n" }));
    this.port = port;
    this.parser = parser;
    this.closingIntentionally = false;

    port.on("error", (error: Error) => {
      logger.warn(`Serial port error on ${path}:`, error.message);
      this.emit("error", error);
    });

    port.on("close", () => {
      const info: SerialCloseInfo = {
        path: this.port?.path ?? path,
        baudRate: this.port?.baudRate ?? baudRate,
        expected: this.closingIntentionally,
      };
      this.teardown();
      this.emit("close", info);
    });

    parser.on("data", (chunk: Buffer | string) => {
      this.emit("line", chunk.toString());
    });

    try {
      await new Promise<void>((resolve, reject) => {
        port.open((error) => (error ? reject(error) : resolve()));
      });
    } catch (error) {
      this.teardown();
      throw error;
    }

    logger.info(`Serial port ${path} opened at ${baudRate} baud.`);
    this.emit("open", { path, baudRate });
  }

  /** Close the current port (no-op when nothing is open). */
  async close(): Promise<void> {
    const port = this.port;
    if (!port || !port.isOpen) {
      this.teardown();
      return;
    }
    this.closingIntentionally = true;
    await new Promise<void>((resolve) => {
      port.close(() => resolve());
    });
    this.teardown();
  }

  private teardown(): void {
    try {
      this.parser?.removeAllListeners();
      if (this.port) this.port.removeAllListeners("error");
    } catch {
      /* ignore */
    }
    this.parser = null;
    this.port = null;
    this.closingIntentionally = false;
  }
}
