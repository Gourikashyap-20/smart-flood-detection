"use client";

import * as React from "react";
import { TriangleAlert } from "lucide-react";

import { useMonitor } from "@/components/providers/monitor-provider";

/**
 * Shown on every screen. The brief requires the demonstration nature of the
 * system to be unmistakable.
 */
export function DisclaimerBanner() {
  const { simulating, reading, error, dismissError } = useMonitor();
  const mockFeedActive = reading?.source === "mock";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-3">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-400" />
        <p className="text-xs leading-relaxed text-amber-100/85">
          <span className="font-semibold text-amber-300">
            Demonstration system.
          </span>{" "}
          The ultrasonic reading is an experimental indicator produced by an
          HC-SR04 sensor and must not be treated as certified, safety-critical
          road information. Do not use it to decide whether a real road is
          passable.
        </p>
      </div>

      {simulating ? (
        <div className="flex items-start gap-3 rounded-xl border border-sky-500/25 bg-sky-500/[0.07] px-4 py-3">
          <span className="mt-1.5 size-2 shrink-0 animate-soft-blink rounded-full bg-sky-400" />
          <p className="text-xs leading-relaxed text-sky-100/85">
            <span className="font-semibold text-sky-300">
              Simulation mode is running.
            </span>{" "}
            Every value you see is generated locally by the built-in simulator
            and is clearly labelled as <em>Simulated</em>. No data is coming from
            a real sensor.
          </p>
        </div>
      ) : null}

      {!simulating && mockFeedActive ? (
        <div className="flex items-start gap-3 rounded-xl border border-fuchsia-500/25 bg-fuchsia-500/[0.07] px-4 py-3">
          <span className="mt-1.5 size-2 shrink-0 animate-soft-blink rounded-full bg-fuchsia-400" />
          <p className="text-xs leading-relaxed text-fuchsia-100/85">
            <span className="font-semibold text-fuchsia-300">
              External mock feed is active.
            </span>{" "}
            Readings are arriving from the standalone script
            (<span className="font-mono">scripts/mock-feed.mjs</span>) and are
            labelled <em>Mock feed</em>. Stop the script and live serial data (if a
            device is connected) takes over automatically.
          </p>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/[0.07] px-4 py-3">
          <p className="text-xs leading-relaxed text-red-100/90">
            <span className="font-semibold text-red-300">Error.</span> {error}
          </p>
          <button
            type="button"
            onClick={dismissError}
            className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-red-200/80 transition-colors hover:bg-red-500/15 hover:text-red-100"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
