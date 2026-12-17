import { TypedEmitter } from "./emitter";
import { round } from "./utils";

export interface SimulatedSample {
  /** null means "the simulated sensor returned no echo". */
  distance: number | null;
  raw: string;
}

export type SimulationEvents = {
  sample: [SimulatedSample];
};

/** Distance sweeps from "far / safe" down to "at the sensor / danger". */
const CENTER_CM = 34;
const AMPLITUDE_CM = 30;
/** Seconds for one full safe -> danger -> safe sweep. */
const CYCLE_SECONDS = 45;
/** Chance that a frame simulates an HC-SR04 missed echo. */
const NO_ECHO_PROBABILITY = 0.02;

/**
 * Generates plausible distance readings that follow the SAME distance-based
 * logic as the real sensor: as the water rises the distance decreases.
 */
export class Simulator extends TypedEmitter<SimulationEvents> {
  private timer: NodeJS.Timeout | null = null;
  private phase = Math.PI / 2; // start far away => SAFE

  get running(): boolean {
    return this.timer !== null;
  }

  start(intervalMs: number): void {
    this.stop();
    const safeInterval = Math.max(100, intervalMs);
    this.timer = setInterval(() => this.tick(safeInterval), safeInterval);
    this.tick(safeInterval);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  restart(intervalMs: number): void {
    if (this.running) this.start(intervalMs);
  }

  private tick(intervalMs: number): void {
    this.phase += (2 * Math.PI * (intervalMs / 1000)) / CYCLE_SECONDS;
    if (this.phase > Math.PI * 4) this.phase -= Math.PI * 4;

    const waveform = CENTER_CM + AMPLITUDE_CM * Math.sin(this.phase);
    const noise = (Math.random() - 0.5) * 2.4;
    const distance = Math.max(3, waveform + noise);

    if (Math.random() < NO_ECHO_PROBABILITY) {
      this.emit("sample", { distance: null, raw: '{"distance":0.00}' });
      return;
    }

    const value = round(distance, 2);
    this.emit("sample", {
      distance: value,
      raw: JSON.stringify({ distance: value }),
    });
  }
}
