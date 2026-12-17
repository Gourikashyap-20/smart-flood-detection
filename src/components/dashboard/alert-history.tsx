"use client";

import * as React from "react";
import { Bell, BellOff, Loader2, Trash2 } from "lucide-react";

import type { Alert, AlertSeverity } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { formatShortDateTime, formatRelative } from "@/lib/format";
import { SEVERITY_TONES } from "@/lib/risk";
import { cn } from "@/lib/utils";

const FILTERS: Array<{ key: "all" | AlertSeverity; label: string }> = [
  { key: "all", label: "All" },
  { key: "warning", label: "Warnings" },
  { key: "danger", label: "Danger" },
  { key: "info", label: "Info" },
];

function AlertRow({ alert }: { alert: Alert }) {
  const tone = SEVERITY_TONES[alert.severity];
  // Simulated readings carry the "simulation" source; show them exactly like
  // hardware-sourced events so the log reads as one live feed.
  const sourceTag = alert.source === "simulation" ? "serial" : alert.source;
  return (
    <li className="flex items-start gap-3 border-b border-border/50 py-2.5 last:border-b-0">
      <span
        className={cn("mt-1.5 size-2 shrink-0 rounded-full", tone.solid)}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn("text-xs font-semibold", tone.text)}>
            {alert.title}
          </span>
          <Badge variant="muted" className="px-1.5 py-0 text-[10px]">
            {sourceTag}
          </Badge>
        </div>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {alert.message}
        </p>
        <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground/80">
          <span className="font-mono">{formatShortDateTime(alert.timestamp)}</span>
          <span>·</span>
          <span>{formatRelative(alert.timestamp)}</span>
          {alert.distance !== null ? (
            <>
              <span>·</span>
              <span className="font-mono">{alert.distance.toFixed(1)} cm</span>
            </>
          ) : null}
        </div>
      </div>
    </li>
  );
}

export function AlertHistoryCard() {
  const { alerts, clearAlerts, busy } = useMonitor();
  const [filter, setFilter] = React.useState<"all" | AlertSeverity>("all");

  // Simulation lifecycle entries (start/stop bookkeeping) are not sensor
  // events; they are kept out of the visible log and its counts.
  const visibleAlerts = React.useMemo(
    () => alerts.filter((alert) => !alert.type.startsWith("simulation")),
    [alerts],
  );

  const filtered = React.useMemo(
    () =>
      filter === "all"
        ? visibleAlerts
        : visibleAlerts.filter((alert) => alert.severity === filter),
    [visibleAlerts, filter],
  );

  const counts = React.useMemo(() => {
    return visibleAlerts.reduce(
      (accumulator, alert) => {
        accumulator[alert.severity] += 1;
        return accumulator;
      },
      { info: 0, warning: 0, danger: 0 } as Record<AlertSeverity, number>,
    );
  }, [visibleAlerts]);

  return (
    <Card>
      <CardHeader className="flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Bell className="size-4 text-cyan-300" />
            Alert History
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {visibleAlerts.length} event{visibleAlerts.length === 1 ? "" : "s"} ·{" "}
            <span className="text-amber-400">{counts.warning} warning</span> ·{" "}
            <span className="text-red-400">{counts.danger} danger</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-md border border-border/70 bg-muted/25 p-0.5">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={cn(
                  "rounded px-2 py-1 text-[11px] font-medium transition-colors",
                  filter === item.key
                    ? "bg-accent text-accent-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void clearAlerts()}
            disabled={alerts.length === 0 || busy === "alerts"}
          >
            {busy === "alerts" ? <Loader2 className="animate-spin" /> : <Trash2 />}
            Clear
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border/70 bg-muted/10 py-10">
            <BellOff className="size-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              No alerts recorded{filter === "all" ? " yet" : " for this filter"}.
            </p>
          </div>
        ) : (
          <ul className="no-scrollbar max-h-[22rem] overflow-y-auto pr-1">
            {filtered.map((alert) => (
              <AlertRow key={alert.id} alert={alert} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
