"use client";

import * as React from "react";

import type { RiskLevel } from "@shared/types";
import { cn } from "@/lib/utils";

const LAMPS: Array<{ risk: RiskLevel; label: string; color: string; text: string }> = [
  { risk: "SAFE", label: "Green", color: "#22c55e", text: "text-emerald-400" },
  { risk: "WARNING", label: "Yellow", color: "#f59e0b", text: "text-amber-400" },
  { risk: "DANGER", label: "Red", color: "#ef4444", text: "text-red-400" },
];

/**
 * Three-level flood indicator. Mirrors the green / yellow / red LEDs wired to
 * the Arduino, so the dashboard shows exactly what the physical model shows.
 */
export function FloodLevelIndicator({ risk }: { risk: RiskLevel }) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-3 gap-2">
        {LAMPS.map((lamp) => {
          const active = lamp.risk === risk;
          return (
            <div
              key={lamp.risk}
              className={cn(
                "flex flex-col items-center gap-2 rounded-lg border px-2 py-3 transition-colors",
                active ? "border-transparent" : "border-border/60 bg-muted/20",
              )}
              style={
                active
                  ? {
                      borderColor: `${lamp.color}66`,
                      backgroundColor: `${lamp.color}1a`,
                    }
                  : undefined
              }
            >
              <span
                className="size-5 rounded-full transition-all duration-300"
                style={{
                  backgroundColor: active ? lamp.color : "#1f2b42",
                  boxShadow: active
                    ? `0 0 13px ${lamp.color}, 0 0 4px ${lamp.color}`
                    : "inset 0 1px 2px rgba(0,0,0,0.6)",
                }}
                aria-hidden
              />
              <span
                className={cn(
                  "text-[10px] font-semibold tracking-wide uppercase",
                  active ? lamp.text : "text-muted-foreground",
                )}
              >
                {lamp.label}
              </span>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground">
        Mirrors the three LEDs on the Arduino model (only the current level is lit).
      </p>
    </div>
  );
}
