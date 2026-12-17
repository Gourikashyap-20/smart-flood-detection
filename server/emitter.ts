import { EventEmitter } from "node:events";

/**
 * Minimal strongly-typed wrapper around Node's EventEmitter.
 * `E` maps event names to their argument tuples.
 */
export class TypedEmitter<E extends Record<string, unknown[]>> {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  on<K extends keyof E>(event: K, listener: (...args: E[K]) => void): this {
    this.emitter.on(event as string, listener as (...args: unknown[]) => void);
    return this;
  }

  off<K extends keyof E>(event: K, listener: (...args: E[K]) => void): this {
    this.emitter.off(event as string, listener as (...args: unknown[]) => void);
    return this;
  }

  emit<K extends keyof E>(event: K, ...args: E[K]): boolean {
    return this.emitter.emit(event as string, ...args);
  }

  removeAllListeners(): void {
    this.emitter.removeAllListeners();
  }
}
