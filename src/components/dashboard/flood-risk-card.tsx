"use client";

import * as React from "react";
import { Gauge, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";

import type { RiskLevel } from "@shared/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { FloodLevelIndicator } from "@/components/dashboard/led-indicator";
import { RISK_DESCRIPTIONS, RISK_TONES } from "@/lib/risk";
import { cn } from "@/lib/utils";

const RISK_ICONS: Record<RiskLevel, React.ElementType> = {
  SAFE: ShieldCheck,
  WARNING: ShieldAlert,
  DANGER: ShieldX,
};

export function FloodRiskCard() {
  const { reading, settings, snapshot } = useMonitor();
  const risk: RiskLevel = reading?.risk ?? "SAFE";
  const tone = RISK_TONES[risk];
  const Icon = RISK_ICONS[risk];
  const riskPercent = reading?.riskPercent ?? 0;
  const calibrated = Boolean(settings?.calibratedAt);

  const thresholds = settings
    ? [
        {
          label: "Safe",
          rule: `distance > ${settings.warningDistance} cm`,
          mark: `${settings.safeDistance} cm on the green marking`,
          tone: RISK_TONES.SAFE,
        },
        {
          label: "Warning",
          rule: `${settings.dangerDistance} cm < distance ≤ ${settings.warningDistance} cm`,
          mark: `recorded at the yellow marking`,
          tone: RISK_TONES.WARNING,
        },
        {
          label: "Danger",
          rule: `distance ≤ ${settings.dangerDistance} cm`,
          mark: `recorded at the red marking`,
          tone: RISK_TONES.DANGER,
        },
      ]
    : [];

  return (
    <Card className={cn("border", tone.border)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Gauge className="size-4 text-cyan-300" />
          Flood Risk Status
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={cn(
            "flex items-center gap-3 rounded-lg border px-4 py-3.5",
            tone.border,
            tone.soft,
          )}
        >
          <Icon className={cn("size-8", tone.text)} />
          <div>
            <div className={cn("text-2xl leading-none font-bold tracking-tight", tone.text)}>
              {risk}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {RISK_DESCRIPTIONS[risk]}
            </div>
          </div>
        </div>

        <FloodLevelIndicator risk={risk} />

        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
            <span className="font-medium tracking-wide uppercase">
              Flood risk index
            </span>
            <span className={cn("font-mono font-semibold tabular-nums", tone.text)}>
              {riskPercent.toFixed(0)}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={cn("h-full rounded-full transition-all duration-700", tone.solid)}
              style={{ width: `${Math.min(100, Math.max(0, riskPercent))}%` }}
            />
          </div>
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            Indicative index derived from the calibrated distance thresholds — not a
            certified water-depth measurement.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
              Distance thresholds
            </span>
            <span
              className={cn(
                "text-[10px] font-semibold tracking-wide uppercase",
                calibrated ? "text-emerald-400" : "text-amber-400",
              )}
            >
              {calibrated ? "Calibrated" : "Not calibrated"}
            </span>
          </div>
          {thresholds.map((threshold) => (
            <div
              key={threshold.label}
              className="rounded-md border border-border/60 bg-muted/20 px-2.5 py-1.5"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs">
                  <span className={cn("size-2 rounded-full", threshold.tone.solid)} aria-hidden />
                  <span className={threshold.tone.text}>{threshold.label}</span>
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {threshold.rule}
                </span>
              </div>
              <div className="mt-0.5 pl-4 text-[10px] text-muted-foreground/80">
                {threshold.mark}
              </div>
            </div>
          ))}
          {settings?.calibratedAt ? (
            <p className="text-[10px] text-muted-foreground">
              Recorded {new Date(settings.calibratedAt).toLocaleString()}
              {snapshot?.stats.totalReadings
                ? ` · ${snapshot.stats.totalReadings} readings this session`
                : ""}
            </p>
          ) : (
            <p className="text-[10px] text-amber-400/90">
              Record the three physical markings in Settings → Calibration for
              trustworthy status changes.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
