"use client";

import * as React from "react";
import { Cpu, Hash, RadioTower, Timer, Usb } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { useTick } from "@/hooks/use-tick";
import { formatCm, formatDuration } from "@/lib/format";

const SOURCE_TEXT: Record<string, string> = {
  serial: "serial (Arduino)",
  simulation: "simulation",
  mock: "mock feed script",
};

function Row({
  icon,
  label,
  value,
  mono = true,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/50 py-2 last:border-b-0">
      <span className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="[&_svg]:size-3.5">{icon}</span>
        {label}
      </span>
      <span
        className={
          mono
            ? "max-w-[60%] truncate font-mono text-xs font-medium tabular-nums"
            : "max-w-[60%] truncate text-xs font-medium"
        }
      >
        {value}
      </span>
    </div>
  );
}

export function SensorInfoCard() {
  const { snapshot, settings, reading, serialConnected, simulating, keyboardControling } = useMonitor();
  const tick = useTick(1000);
  const stats = snapshot?.stats;
  const simulationActive = simulating || keyboardControling;

  const connectionLabel = serialConnected
    ? "Connected"
    : snapshot?.serial.connecting
      ? "Connecting…"
      : keyboardControling && !simulating
        ? "Keyboard simulation"
        : simulationActive
          ? "Simulation"
          : "Disconnected";

  const uptimeBase = stats?.activeSince ?? null;
  const uptime = uptimeBase ? tick - uptimeBase : null;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Cpu className="size-4 text-cyan-300" />
          Sensor Information
        </CardTitle>
        <Badge variant={serialConnected ? "safe" : simulationActive ? "info" : "muted"}>
          {connectionLabel}
        </Badge>
      </CardHeader>
      <CardContent className="pt-1">
        <Row
          icon={<RadioTower />}
          label="Sensor"
          value="HC-SR04 ultrasonic"
          mono={false}
        />
        <Row icon={<Usb />} label="Serial port" value={settings?.port ?? "—"} />
        <Row icon={<Hash />} label="Baud rate" value={settings?.baudRate ?? "—"} />
        <Row
          icon={<Timer />}
          label="Latest reading"
          value={reading ? formatCm(reading.distance) : "—"}
        />
        <Row
          icon={<Hash />}
          label="Total readings"
          value={String(stats?.totalReadings ?? 0)}
        />
        <Row
          icon={<Hash />}
          label="Invalid readings"
          value={String(stats?.invalidReadings ?? 0)}
        />
        <Row
          icon={<Hash />}
          label="Blank lines ignored"
          value={String(stats?.emptyLines ?? 0)}
        />
        <Row
          icon={<Timer />}
          label="Sensor uptime"
          value={uptime !== null ? formatDuration(uptime) : "—"}
        />
        <Row
          icon={<Cpu />}
          label="Data source"
          value={SOURCE_TEXT[reading?.source ?? ""] ?? "—"}
        />
        <Row
          icon={<RadioTower />}
          label="Last raw frame"
          value={stats?.lastRawLine ?? "—"}
        />
      </CardContent>
    </Card>
  );
}
