"use client";

import * as React from "react";
import {
  Check,
  Loader2,
  MapPin,
  Plug,
  PlugZap,
  RotateCcw,
  Save,
  Settings2,
  Terminal,
  X,
} from "lucide-react";

import {
  BAUD_RATES,
  DEFAULT_SETTINGS,
  SETTINGS_LIMITS,
  type AppSettings,
  type SettingsPatch,
} from "@shared/types";
import { validateSettingsPatch } from "@shared/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useMonitor } from "@/components/providers/monitor-provider";
import { cn } from "@/lib/utils";

type DistanceKey = "safeDistance" | "warningDistance" | "dangerDistance";

interface FormState {
  port: string;
  baudRate: number;
  safeDistance: string;
  warningDistance: string;
  dangerDistance: string;
  minValidDistance: string;
  maxValidDistance: string;
  refreshInterval: string;
  autoConnect: boolean;
  simulationMode: boolean;
}

function fromSettings(settings: AppSettings): FormState {
  return {
    port: settings.port ?? "",
    baudRate: settings.baudRate,
    safeDistance: String(settings.safeDistance),
    warningDistance: String(settings.warningDistance),
    dangerDistance: String(settings.dangerDistance),
    minValidDistance: String(settings.minValidDistance),
    maxValidDistance: String(settings.maxValidDistance),
    refreshInterval: String(settings.refreshInterval),
    autoConnect: settings.autoConnect,
    simulationMode: settings.simulationMode,
  };
}

const MARKINGS: Array<{
  key: DistanceKey;
  label: string;
  color: string;
  hint: string;
}> = [
  {
    key: "safeDistance",
    label: "Green — Safe marking",
    color: "#22c55e",
    hint: "reading recorded while the water sits on the green line",
  },
  {
    key: "warningDistance",
    label: "Yellow — Warning marking",
    color: "#f59e0b",
    hint: "distance ≤ this (and above danger) → WARNING",
  },
  {
    key: "dangerDistance",
    label: "Red — Danger marking",
    color: "#ef4444",
    hint: "distance ≤ this → DANGER",
  },
];

function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? (
        <p className="text-[11px] leading-snug text-red-400">{error}</p>
      ) : hint ? (
        <p className="text-[11px] leading-snug text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function SettingsPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const {
    settings,
    reading,
    ports,
    portsLoading,
    refreshPorts,
    saveSettings,
    connectSerial,
    disconnectSerial,
    serialConnected,
    suggestedPort,
    busy,
  } = useMonitor();

  const settingsRef = React.useRef<AppSettings | null>(settings);
  settingsRef.current = settings;

  const [form, setForm] = React.useState<FormState>(() =>
    fromSettings(settings ?? DEFAULT_SETTINGS),
  );
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [status, setStatus] = React.useState<"idle" | "saved" | "calibrated">("idle");

  React.useEffect(() => {
    if (!open) return;
    setForm(fromSettings(settingsRef.current ?? DEFAULT_SETTINGS));
    setErrors({});
    setStatus("idle");
  }, [open]);

  React.useEffect(() => {
    if (open) void refreshPorts();
  }, [open, refreshPorts]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onOpenChange]);

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setStatus("idle");
  };

  const buildPatch = (state: FormState): SettingsPatch => ({
    port: state.port === "" ? null : state.port,
    baudRate: state.baudRate,
    safeDistance: Number(state.safeDistance),
    warningDistance: Number(state.warningDistance),
    dangerDistance: Number(state.dangerDistance),
    minValidDistance: Number(state.minValidDistance),
    maxValidDistance: Number(state.maxValidDistance),
    refreshInterval: Number(state.refreshInterval),
    autoConnect: state.autoConnect,
    simulationMode: state.simulationMode,
  });

  const persist = async (
    patch: SettingsPatch,
    okStatus: "saved" | "calibrated",
  ) => {
    const base = settingsRef.current ?? DEFAULT_SETTINGS;
    const local = validateSettingsPatch(base, patch);
    if (!local.ok) {
      setErrors(local.errors);
      setStatus("idle");
      return false;
    }

    const result = await saveSettings(patch);
    if (!result.ok) {
      setErrors(
        result.details && Object.keys(result.details).length > 0
          ? result.details
          : { general: result.message ?? "Could not save the settings." },
      );
      setStatus("idle");
      return false;
    }

    setErrors({});
    setStatus(okStatus);
    settingsRef.current = local.settings;
    return true;
  };

  const recordMarking = (key: DistanceKey) => {
    if (!reading) return;
    update(key, reading.distance.toFixed(1));
  };

  if (!open) return null;

  const reportPorts = ports.some((item) => item.path === form.port)
    ? ports
    : form.port === ""
      ? ports
      : [
          {
            path: form.port,
            manufacturer: null,
            serialNumber: null,
            pnpId: null,
            locationId: null,
            friendlyName: "saved port",
            vendorId: null,
            productId: null,
          },
          ...ports,
        ];

  const calibrated = Boolean(settingsRef.current?.calibratedAt);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close settings"
        onClick={() => onOpenChange(false)}
        className="absolute inset-0 bg-black/60 backdrop-blur-sm"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="animate-in slide-in-from-right-8 fade-in relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-2xl duration-200"
      >
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <Settings2 className="size-4 text-cyan-300" />
            <h2 className="text-sm font-semibold">Settings</h2>
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => onOpenChange(false)}
            aria-label="Close settings"
          >
            <X />
          </Button>
        </div>

        <div className="no-scrollbar flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {errors.general ? (
            <p className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              {errors.general}
            </p>
          ) : null}

          {/* ------------------------------------------------ Serial */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Serial connection
            </h3>
            <Field
              label="Serial port"
              error={errors.port}
              hint={
                ports.length === 0
                  ? "No serial device detected. Plug in the Arduino and rescan."
                  : suggestedPort
                    ? `Suggested: ${suggestedPort}`
                    : undefined
              }
            >
              <div className="flex gap-2">
                <Select value={form.port} onValueChange={(value) => update("port", value)}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="No port selected" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">— none —</SelectItem>
                    {reportPorts.map((item) => (
                      <SelectItem key={item.path} value={item.path}>
                        {item.path}
                        {item.friendlyName || item.manufacturer
                          ? ` — ${item.friendlyName ?? item.manufacturer}`
                          : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => void refreshPorts()}
                  disabled={portsLoading}
                  aria-label="Rescan serial ports"
                >
                  <RotateCcw className={cn(portsLoading && "animate-spin")} />
                </Button>
              </div>
            </Field>

            <Field
              label="Baud rate"
              error={errors.baudRate}
              hint={`Default 9600. Allowed range ${SETTINGS_LIMITS.baudRate.min}-${SETTINGS_LIMITS.baudRate.max}.`}
            >
              <Select
                value={String(form.baudRate)}
                onValueChange={(value) => update("baudRate", Number(value))}
              >
                <SelectTrigger>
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
            </Field>

            <Field label="Auto connect" hint="Reopen the saved port when the server starts.">
              <Switch
                checked={form.autoConnect}
                onCheckedChange={(checked) => update("autoConnect", checked)}
              />
            </Field>

            <div className="flex flex-wrap gap-2">
              {form.port && form.port !== "__none" ? (
                <Button
                  size="sm"
                  variant="success"
                  disabled={serialConnected || busy === "connect"}
                  onClick={() => void connectSerial(form.port, form.baudRate)}
                >
                  {busy === "connect" ? <Loader2 className="animate-spin" /> : <PlugZap />}
                  Connect
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="secondary"
                disabled={!serialConnected || busy === "disconnect"}
                onClick={() => void disconnectSerial()}
              >
                <Plug />
                Disconnect
              </Button>
            </div>
          </section>

          <Separator />

          {/* -------------------------------------------- Calibration */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                <MapPin className="size-3.5" />
                Calibration
              </h3>
              <span
                className={cn(
                  "text-[10px] font-semibold tracking-wide uppercase",
                  calibrated ? "text-emerald-400" : "text-amber-400",
                )}
              >
                {calibrated ? "Calibrated" : "Not calibrated"}
              </span>
            </div>

            <p className="text-[11px] leading-snug text-muted-foreground">
              The sensor is mounted perfectly horizontally on the pole and reads
              the distance to the water surface. Distance <strong>falls</strong> as
              the water rises. Put the water on each painted marking on the model,
              let the reading settle, then press <em>Record</em>.
            </p>

            <div className="flex items-center justify-between rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
              <span className="text-xs text-muted-foreground">Live reading now</span>
              <span className="font-mono text-sm font-semibold tabular-nums">
                {reading ? `${reading.distance.toFixed(1)} cm` : "no data"}
              </span>
            </div>

            {MARKINGS.map((marking) => (
              <div key={marking.key} className="space-y-1.5">
                <Label htmlFor={marking.key} className="gap-2">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: marking.color }}
                    aria-hidden
                  />
                  {marking.label}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id={marking.key}
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={form[marking.key]}
                    onChange={(event) => update(marking.key, event.target.value)}
                    className="flex-1"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!reading}
                    onClick={() => recordMarking(marking.key)}
                  >
                    Record
                  </Button>
                </div>
                {errors[marking.key] ? (
                  <p className="text-[11px] text-red-400">{errors[marking.key]}</p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">{marking.hint}</p>
                )}
              </div>
            ))}

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busy === "settings"}
                onClick={() =>
                  void persist(
                    {
                      safeDistance: Number(form.safeDistance),
                      warningDistance: Number(form.warningDistance),
                      dangerDistance: Number(form.dangerDistance),
                      calibratedAt: Date.now(),
                    },
                    "calibrated",
                  )
                }
              >
                {busy === "settings" ? <Loader2 className="animate-spin" /> : <Check />}
                Save calibration
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy === "settings"}
                onClick={() => void persist({ calibratedAt: null }, "saved")}
              >
                Clear calibration
              </Button>
            </div>

            <p className="text-[10px] leading-snug text-muted-foreground">
              Manually editing the values below without pressing “Save calibration”
              marks the setup as <strong>not calibrated</strong>, so no arbitrary
              scale is ever presented as a real water level.
            </p>
          </section>

          <Separator />

          {/* ---------------------------------------- Reading validation */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Reading validation
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <Field
                label="Minimum (cm)"
                error={errors.minValidDistance}
                hint="below → invalid"
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  value={form.minValidDistance}
                  onChange={(event) => update("minValidDistance", event.target.value)}
                />
              </Field>
              <Field
                label="Maximum (cm)"
                error={errors.maxValidDistance}
                hint="above → invalid"
              >
                <Input
                  type="number"
                  inputMode="decimal"
                  value={form.maxValidDistance}
                  onChange={(event) => update("maxValidDistance", event.target.value)}
                />
              </Field>
            </div>
            <p className="text-[11px] leading-snug text-muted-foreground">
              Frames outside this range, blank lines and non-positive (“no echo”)
              readings are rejected and surfaced as SENSOR ERROR — they are never
              treated as 0&nbsp;cm.
            </p>
          </section>

          <Separator />

          {/* --------------------------------------------- Refresh */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Data refresh
            </h3>
            <Field
              label="Refresh interval (ms)"
              error={errors.refreshInterval}
              hint={`Between ${SETTINGS_LIMITS.refreshInterval.min} and ${SETTINGS_LIMITS.refreshInterval.max} ms. Controls the simulator tick and how quickly the graph re-renders.`}
            >
              <Input
                type="number"
                inputMode="numeric"
                step="100"
                value={form.refreshInterval}
                onChange={(event) => update("refreshInterval", event.target.value)}
              />
            </Field>
          </section>

          <Separator />

          {/* -------------------------------------------- Simulation */}
          <section className="space-y-3">
            <h3 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Simulation mode
            </h3>
            <div className="flex items-start justify-between gap-4 rounded-lg border border-border/70 bg-muted/25 px-3 py-3">
              <div>
                <div className="text-xs font-medium">Run the built-in simulator</div>
                <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                  Starting the simulator disconnects any real device so simulated
                  and live data are never mixed.
                </p>
              </div>
              <Switch
                checked={form.simulationMode}
                onCheckedChange={(checked) => update("simulationMode", checked)}
              />
            </div>
          </section>

          <Separator />

          {/* -------------------------------------------- Mock feed */}
          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              <Terminal className="size-3.5" />
              Mock feed script
            </h3>
            <p className="text-[11px] leading-snug text-muted-foreground">
              To demo the dashboard without hardware, run the standalone feed in a
              separate terminal. It posts readings into the same pipeline and every
              value is labelled <em>Mock feed</em>. Stop it and live serial data
              takes over automatically.
            </p>
            <pre className="overflow-x-auto rounded-md border border-border/70 bg-[#050a13] px-3 py-2 font-mono text-[11px] text-cyan-200">
              node scripts/mock-feed.mjs
            </pre>
            <pre className="overflow-x-auto rounded-md border border-border/70 bg-[#050a13] px-3 py-2 font-mono text-[11px] text-muted-foreground">
              node scripts/mock-feed.mjs --scenario rise --interval 700
            </pre>
          </section>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-border/70 px-5 py-4">
          <div className="text-[11px] text-muted-foreground">
            {status === "calibrated" ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Check className="size-3.5" /> Calibration saved
              </span>
            ) : status === "saved" ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <Check className="size-3.5" /> Saved
              </span>
            ) : (
              "Changes are written to .data/settings.json"
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setForm(fromSettings(settingsRef.current ?? DEFAULT_SETTINGS));
                setErrors({});
                setStatus("idle");
              }}
            >
              <RotateCcw />
              Reset form
            </Button>
            <Button
              size="sm"
              onClick={() => void persist(buildPatch(form), "saved")}
              disabled={busy === "settings"}
            >
              {busy === "settings" ? <Loader2 className="animate-spin" /> : <Save />}
              Save settings
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
