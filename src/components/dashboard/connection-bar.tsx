"use client";

import * as React from "react";
import { Loader2, Plug, PlugZap, RefreshCw, Settings2, Square, Usb } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useMonitor } from "@/components/providers/monitor-provider";
import { BAUD_RATES } from "@shared/types";
import { cn } from "@/lib/utils";

export function ConnectionBar({ onOpenSettings }: { onOpenSettings: () => void }) {
  const {
    settings,
    ports,
    suggestedPort,
    portsLoading,
    portsError,
    serialConnected,
    simulating,
    keyboardControling,
    busy,
    refreshPorts,
    connectSerial,
    disconnectSerial,
    startSimulation,
    stopSimulation,
  } = useMonitor();

  const [port, setPort] = React.useState("");
  const [baudRate, setBaudRate] = React.useState(9600);
  const [touched, setTouched] = React.useState(false);

  // Keep the form in sync with the saved settings / detected ports.
  React.useEffect(() => {
    if (touched) return;
    const preferred = settings?.port ?? suggestedPort ?? ports[0]?.path ?? "";
    setPort(preferred);
  }, [settings?.port, suggestedPort, ports, touched]);

  React.useEffect(() => {
    if (settings?.baudRate) setBaudRate(settings.baudRate);
  }, [settings?.baudRate]);

  const canConnect = port !== "" && !serialConnected && busy !== "connect";

  const handleConnect = async () => {
    const result = await connectSerial(port, baudRate);
    if (!result.ok) void refreshPorts();
  };

  return (
    <section className="rounded-xl border border-border/80 bg-card/70 px-4 py-3.5 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5 sm:max-w-72">
            <Label htmlFor="serial-port">Serial port</Label>
            <div className="flex gap-2">
              <Select
                value={port}
                onValueChange={(value) => {
                  setTouched(true);
                  setPort(value);
                }}
              >
                <SelectTrigger id="serial-port" className="flex-1">
                  <SelectValue placeholder="Select a port" />
                </SelectTrigger>
                <SelectContent>
                  {ports.length === 0 ? (
                    <SelectItem value="__none" disabled>
                      No serial devices detected
                    </SelectItem>
                  ) : (
                    ports.map((item) => (
                      <SelectItem key={item.path} value={item.path}>
                        {item.path}
                        {item.friendlyName || item.manufacturer
                          ? ` — ${item.friendlyName ?? item.manufacturer}`
                          : ""}
                      </SelectItem>
                    ))
                  )}
                  {port !== "" && !ports.some((item) => item.path === port) ? (
                    <SelectItem value={port}>{port} (saved)</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                onClick={() => void refreshPorts()}
                disabled={portsLoading}
                title="Rescan serial ports"
                aria-label="Rescan serial ports"
              >
                <RefreshCw className={cn(portsLoading && "animate-spin")} />
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 sm:w-40">
            <Label htmlFor="baud-rate">Baud rate</Label>
            <Select
              value={String(baudRate)}
              onValueChange={(value) => {
                setTouched(true);
                setBaudRate(Number(value));
              }}
            >
              <SelectTrigger id="baud-rate">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BAUD_RATES.map((rate) => (
                  <SelectItem key={rate} value={String(rate)}>
                    {rate}
                    {rate === 9600 ? " (default)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button onClick={() => void handleConnect()} disabled={!canConnect}>
              {busy === "connect" ? <Loader2 className="animate-spin" /> : <PlugZap />}
              Connect
            </Button>
            <Button
              variant="secondary"
              onClick={() => void disconnectSerial()}
              disabled={!serialConnected || busy === "disconnect"}
              title="Close the serial connection"
            >
              <Plug />
              Disconnect
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={serialConnected ? "safe" : "muted"}>
            {serialConnected
              ? `Live: ${settings?.port ?? "port"}`
              : "Real sensor offline"}
          </Badge>

          {simulating || keyboardControling ? (
            <Button
              variant="warning"
              onClick={() => void stopSimulation()}
              disabled={busy === "simulate"}
            >
              {busy === "simulate" ? <Loader2 className="animate-spin" /> : <Square />}
              Stop simulation
            </Button>
          ) : (
            <Button
              variant="outline"
              onClick={() => void startSimulation()}
              disabled={busy === "simulate"}
            >
              {busy === "simulate" ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Usb />
              )}
              Simulation
            </Button>
          )}

          <Button variant="outline" onClick={onOpenSettings}>
            <Settings2 />
            Settings
          </Button>
        </div>
      </div>

      {portsError ? (
        <p className="pt-2 text-xs text-red-400">
          Could not list serial ports: {portsError}
        </p>
      ) : null}
    </section>
  );
}
