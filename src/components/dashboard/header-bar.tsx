"use client";

import * as React from "react";
import {
  Activity,
  Cpu,
  Droplets,
  Radio,
  Settings2,
  Usb,
  Wifi,
  WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMonitor } from "@/components/providers/monitor-provider";
import { useMounted, useTick } from "@/hooks/use-tick";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

function StatusTile({
  icon,
  label,
  value,
  tone = "neutral",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  tone?: "neutral" | "safe" | "warning" | "danger" | "info";
}) {
  const toneClass = {
    neutral: "text-foreground",
    safe: "text-emerald-400",
    warning: "text-amber-400",
    danger: "text-red-400",
    info: "text-sky-400",
  }[tone];

  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
      <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div className="min-w-0 leading-tight">
        <div className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
          {label}
        </div>
        <div className={cn("truncate text-xs font-semibold", toneClass)}>{value}</div>
      </div>
    </div>
  );
}

export function HeaderBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const { online, serialConnected, simulating, keyboardControling, settings, snapshot } = useMonitor();
  const mounted = useMounted();
  const clock = useTick(1000);

  const monitoring = serialConnected || simulating || keyboardControling;
  const systemTone: "safe" | "warning" | "danger" = !online
    ? "danger"
    : monitoring
      ? "safe"
      : "warning";
  const systemLabel = !online ? "Offline" : monitoring ? "Monitoring" : "Idle";

  const serialLabel = serialConnected
    ? "Connected"
    : simulating
      ? "Simulating"
      : keyboardControling
        ? "Keyboard simulation"
        : snapshot?.serial.connecting
          ? "Connecting…"
          : "Disconnected";

  const serialTone: "safe" | "warning" | "info" | "neutral" = serialConnected
    ? "safe"
    : simulating || keyboardControling
      ? "info"
      : "neutral";

  const deviceLabel = serialConnected
    ? `${settings?.port ?? "unknown port"} · ${settings?.baudRate ?? 9600} baud`
    : simulating
      ? "Built-in simulator (no hardware)"
      : keyboardControling
        ? "Keyboard simulation (no hardware)"
        : "No device connected";

  return (
    <header className="rounded-xl border border-border/80 bg-card/80 px-4 py-4 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/70 sm:px-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex items-center gap-3">
          <div className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-cyan-500/25 to-blue-600/20 ring-1 ring-cyan-400/30">
            <Droplets className="size-6 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base leading-tight font-semibold sm:text-lg">
              Smart Flood Detection &amp; Road Safety Monitoring
            </h1>
            <p className="text-xs text-muted-foreground">
              Real-time ultrasonic (HC-SR04) water-distance telemetry over USB serial
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StatusTile
            icon={<Activity />}
            label="System"
            value={systemLabel}
            tone={systemTone}
          />
          <StatusTile
            icon={<Radio />}
            label="Serial"
            value={serialLabel}
            tone={serialTone}
          />
          <StatusTile icon={<Usb />} label="Device" value={deviceLabel} />
          <StatusTile
            icon={<Cpu />}
            label="Readings"
            value={String(snapshot?.stats.totalReadings ?? 0)}
          />

          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
            {online ? (
              <Wifi className="size-4 text-emerald-400" />
            ) : (
              <WifiOff className="size-4 text-red-400" />
            )}
            <Badge variant={online ? "safe" : "danger"}>
              {online ? "Online" : "Offline"}
            </Badge>
          </div>

          <div className="hidden items-center rounded-lg border border-border/70 bg-muted/30 px-3 py-2 lg:flex">
            <span className="font-mono text-xs tabular-nums text-muted-foreground">
              {mounted ? formatDateTime(clock) : "-- --- ----, --:--:--"}
            </span>
          </div>

          <Button variant="outline" size="sm" onClick={onOpenSettings}>
            <Settings2 />
            Settings
          </Button>
        </div>
      </div>
    </header>
  );
}
