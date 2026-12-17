"use client";

import * as React from "react";
import {
  CircleAlert,
  Clock,
  MapPin,
  RefreshCw,
  Ruler,
  Waves,
} from "lucide-react";

import type { ReadingSource, RiskLevel } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { WaterChannel } from "@/components/dashboard/water-channel";
import { useTick } from "@/hooks/use-tick";
import { formatCm, formatDuration, formatRelative } from "@/lib/format";
import { RISK_TONES, ROAD_TONES } from "@/lib/risk";
import { cn } from "@/lib/utils";

const SOURCE_LABELS: Record<ReadingSource, { label: string; variant: "safe" | "info" | "warning" }> = {
  serial: { label: "Real sensor", variant: "safe" },
  simulation: { label: "Simulated", variant: "info" },
  mock: { label: "Mock feed", variant: "warning" },
};

function Metric({
  label,
  value,
  hint,
  valueClassName,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
      <div className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
        {label}
      </div>
      <div className={cn("mt-0.5 font-mono text-sm font-semibold tabular-nums", valueClassName)}>
        {value}
      </div>
      {hint ? <div className="mt-0.5 text-[10px] text-muted-foreground">{hint}</div> : null}
    </div>
  );
}

export function WaterLevelCard({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { reading, settings, snapshot, simulating, serialConnected } = useMonitor();
  const tick = useTick(1000);

  const monitoring = serialConnected || simulating || reading?.source === "mock";
  const sensorError = snapshot?.stats.sensorError ?? null;
  const lastReadingAt = snapshot?.stats.lastReadingAt ?? null;
  const refreshMs = settings?.refreshInterval ?? 1000;
  const stale =
    monitoring &&
    lastReadingAt !== null &&
    tick - lastReadingAt > Math.max(6000, refreshMs * 4);
  const showSensorError = Boolean(sensorError) || stale;

  const risk: RiskLevel = reading?.risk ?? "SAFE";
  const tone = RISK_TONES[risk];
  const roadTone = ROAD_TONES[reading?.roadCondition ?? "SAFE"];
  const calibrated = Boolean(settings?.calibratedAt);
  const source = reading ? SOURCE_LABELS[reading.source] : null;

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Ruler className="size-4 text-cyan-300" />
            Water Level Monitoring
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            HC-SR04 on an elevated pole beside the channel, perfectly horizontal,
            facing the water surface
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1.5">
          {source ? <Badge variant={source.variant}>{source.label}</Badge> : <Badge variant="muted">No data</Badge>}
          <Badge variant={calibrated ? "default" : "warning"}>
            {calibrated ? "Calibrated" : "Not calibrated"}
          </Badge>
          <Badge
            variant={risk === "DANGER" ? "danger" : risk === "WARNING" ? "warning" : "safe"}
          >
            {risk}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
          <div className="flex items-end gap-2">
            <span
              className={cn(
                "font-mono text-5xl leading-none font-semibold tabular-nums transition-colors sm:text-6xl",
                showSensorError ? "text-muted-foreground/60" : tone.text,
              )}
            >
              {reading ? reading.distance.toFixed(1) : "--"}
            </span>
            <span className="pb-1 text-lg text-muted-foreground">cm</span>
          </div>
          <div className="pb-1 text-xs text-muted-foreground">
            <div className="font-medium text-foreground/80">
              Ultrasonic distance (sensor → water surface)
            </div>
            <div>
              {reading
                ? `${formatRelative(reading.timestamp)} · ${new Date(reading.timestamp).toLocaleTimeString()}`
                : "Waiting for the first reading"}
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="ml-auto self-end"
            onClick={onOpenSettings}
          >
            <MapPin />
            {calibrated ? "Re-calibrate" : "Calibrate"}
          </Button>
        </div>

        <div className="rounded-xl border border-border/70 bg-[#050a13]">
          <WaterChannel
            distance={reading?.distance ?? null}
            risk={risk}
            settings={settings}
            calibrated={calibrated}
          />
        </div>

        {!calibrated ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-2.5">
            <MapPin className="mt-0.5 size-4 shrink-0 text-amber-400" />
            <p className="text-xs leading-relaxed text-amber-100/90">
              <span className="font-semibold text-amber-300">Not calibrated.</span>{" "}
              The green / yellow / red scale is only a provisional guess built from
              the default thresholds. Put the water on each physical marking and
              record the reading in Settings → Calibration so the status and the
              channel visualisation use your own measurements.
            </p>
          </div>
        ) : null}

        {showSensorError ? (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-500/30 bg-red-500/[0.08] px-3 py-2.5">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-red-400" />
            <div className="text-xs leading-relaxed text-red-100/90">
              <span className="font-semibold text-red-300">SENSOR ERROR</span>{" "}
              {sensorError
                ? sensorError.message
                : "No valid reading has been received recently. Check the wiring, the port and the firmware."}
              {reading ? (
                <span className="block text-red-200/70">
                  Showing the last valid reading ({reading.distance.toFixed(1)} cm)
                  from {new Date(reading.timestamp).toLocaleTimeString()}. Failed
                  frames are never interpreted as 0&nbsp;cm.
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric
            label="Water on markings"
            value={`${(reading?.proximityPercent ?? 0).toFixed(0)}%`}
            hint="safe mark → danger mark"
            valueClassName={tone.text}
          />
          <Metric
            label="Flood risk index"
            value={`${(reading?.riskPercent ?? 0).toFixed(0)}%`}
            hint="derived from calibration"
            valueClassName={tone.text}
          />
          <Metric
            label="Road condition"
            value={reading?.roadCondition ?? "--"}
            valueClassName={roadTone.text}
          />
          <Metric
            label="Reported water level"
            value={
              reading?.reportedWaterLevel !== null && reading?.reportedWaterLevel !== undefined
                ? formatCm(reading.reportedWaterLevel)
                : "not reported"
            }
            hint="only if the firmware sends it"
            valueClassName={
              reading?.reportedWaterLevel != null ? undefined : "text-muted-foreground"
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-border/60 pt-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="size-3.5" />
            Last updated:{" "}
            <span className="font-mono text-foreground/80">
              {lastReadingAt ? new Date(lastReadingAt).toLocaleTimeString() : "--:--:--"}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw className="size-3.5" />
            Interval: {refreshMs} ms
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Waves className="size-3.5" />
            Raw: <span className="font-mono text-foreground/80">{reading?.raw ?? "—"}</span>
          </span>
          {snapshot?.stats.activeSince ? (
            <span className="inline-flex items-center gap-1.5">
              Session: {formatDuration(tick - snapshot.stats.activeSince)}
            </span>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
