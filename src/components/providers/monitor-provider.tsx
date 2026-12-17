"use client";

import * as React from "react";
import { io, type Socket } from "socket.io-client";

import type {
  Alert,
  AppSettings,
  ClientToServerEvents,
  MonitorSnapshot,
  SensorReading,
  SerialPortInfo,
  ServerToClientEvents,
  SettingsPatch,
} from "@shared/types";
import { MAX_ALERTS, MAX_READINGS } from "@shared/types";
import { ApiError, api, errorMessage, BACKEND_URL } from "@/lib/api";

type MonitorSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Single socket shared by the whole tab. Kept outside React so a StrictMode
 * double-mount (or a route change) never opens a second connection.
 */
let sharedSocket: MonitorSocket | null = null;

function getSocket(): MonitorSocket {
  if (!sharedSocket) {
    // If BACKEND_URL is set, connect to that backend, otherwise same origin
    const backendOrigin = BACKEND_URL || undefined;
    
    sharedSocket = io(backendOrigin, {
      path: "/socket.io",
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 600,
      reconnectionDelayMax: 5000,
      timeout: 10_000,
    });
  }
  return sharedSocket;
}

function mergeReadings(
  previous: SensorReading[],
  incoming: SensorReading[],
): SensorReading[] {
  if (incoming.length === 0) return previous;
  const byId = new Map<string, SensorReading>();
  for (const reading of previous) byId.set(reading.id, reading);
  for (const reading of incoming) byId.set(reading.id, reading);
  return [...byId.values()]
    .sort((a, b) => a.timestamp - b.timestamp)
    .slice(-MAX_READINGS);
}

export interface ActionResult {
  ok: boolean;
  message?: string;
  details?: Record<string, string>;
}

export interface MonitorContextValue {
  snapshot: MonitorSnapshot | null;
  settings: AppSettings | null;
  reading: SensorReading | null;
  readings: SensorReading[];
  alerts: Alert[];
  /** Socket.IO link to the backend. */
  online: boolean;
  serialConnected: boolean;
  simulating: boolean;
  /** True while keyboard-controlled simulation (Ctrl+Shift+S + W/S/F) owns the pipeline. */
  keyboardControling: boolean;
  /** Key of the action currently in flight, if any. */
  busy: string | null;
  error: string | null;
  ports: SerialPortInfo[];
  suggestedPort: string | null;
  portsLoading: boolean;
  portsError: string | null;
  refreshPorts: () => Promise<void>;
  connectSerial: (port: string, baudRate: number) => Promise<ActionResult>;
  disconnectSerial: () => Promise<ActionResult>;
  startSimulation: () => Promise<ActionResult>;
  stopSimulation: () => Promise<ActionResult>;
  saveSettings: (patch: SettingsPatch) => Promise<ActionResult>;
  clearAlerts: () => Promise<ActionResult>;
  dismissError: () => void;
}

const MonitorContext = React.createContext<MonitorContextValue | null>(null);

export function useMonitor(): MonitorContextValue {
  const context = React.useContext(MonitorContext);
  if (!context) {
    throw new Error("useMonitor() must be used inside <MonitorProvider>.");
  }
  return context;
}

export function MonitorProvider({ children }: { children: React.ReactNode }) {
  const [snapshot, setSnapshot] = React.useState<MonitorSnapshot | null>(null);
  const [readings, setReadings] = React.useState<SensorReading[]>([]);
  const [alerts, setAlerts] = React.useState<Alert[]>([]);
  const [online, setOnline] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [ports, setPorts] = React.useState<SerialPortInfo[]>([]);
  const [suggestedPort, setSuggestedPort] = React.useState<string | null>(null);
  const [portsLoading, setPortsLoading] = React.useState(false);
  const [portsError, setPortsError] = React.useState<string | null>(null);

  const bufferRef = React.useRef<SensorReading[]>([]);

  /* ---------------------------------------------------------------- */
  /* Live socket                                                       */
  /* ---------------------------------------------------------------- */
  React.useEffect(() => {
    const socket = getSocket();
    setOnline(socket.connected);

    const onConnect = () => {
      setOnline(true);
      setError(null);
    };
    const onDisconnect = () => setOnline(false);
    const onConnectError = (cause: Error) =>
      setError(
        `Cannot reach the monitoring backend (${cause.message}). Is the server running on this port?`,
      );
    const onStatus = (next: MonitorSnapshot) => setSnapshot(next);
    const onData = (reading: SensorReading) => {
      bufferRef.current.push(reading);
    };
    const onHistory = (history: SensorReading[]) =>
      setReadings((previous) => mergeReadings(previous, history));
    const onAlertsHistory = (history: Alert[]) =>
      setAlerts(history.slice(0, MAX_ALERTS));
    const onAlert = (alert: Alert) =>
      setAlerts((previous) => [alert, ...previous].slice(0, MAX_ALERTS));
    const onSensorError = (payload: { message: string }) => setError(payload.message);

    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("sensor:status", onStatus);
    socket.on("sensor:data", onData);
    socket.on("sensor:history", onHistory);
    socket.on("alerts:history", onAlertsHistory);
    socket.on("sensor:alert", onAlert);
    socket.on("sensor:error", onSensorError);

    if (!socket.connected) socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("sensor:status", onStatus);
      socket.off("sensor:data", onData);
      socket.off("sensor:history", onHistory);
      socket.off("alerts:history", onAlertsHistory);
      socket.off("sensor:alert", onAlert);
      socket.off("sensor:error", onSensorError);
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* Initial REST hydration (so the UI is never blank)                 */
  /* ---------------------------------------------------------------- */
  React.useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const latest = await api.latest();
        if (cancelled) return;
        setSnapshot(latest.snapshot);
        setReadings((previous) => mergeReadings(previous, latest.history));
      } catch {
        /* the socket will deliver state instead */
      }
      try {
        const result = await api.ports();
        if (cancelled) return;
        setPorts(result.ports);
        setSuggestedPort(result.suggested);
      } catch (cause) {
        if (!cancelled) setPortsError(errorMessage(cause));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------------------------------------------------------- */
  /* Buffer flush - keeps chart updates smooth                         */
  /* ---------------------------------------------------------------- */
  const refreshMs = snapshot?.settings.refreshInterval ?? 1000;

  React.useEffect(() => {
    const id = window.setInterval(() => {
      if (bufferRef.current.length === 0) return;
      const pending = bufferRef.current;
      bufferRef.current = [];
      setReadings((previous) => mergeReadings(previous, pending));
    }, Math.max(120, refreshMs));
    return () => window.clearInterval(id);
  }, [refreshMs]);

  /* ---------------------------------------------------------------- */
  /* Actions                                                           */
  /* ---------------------------------------------------------------- */
  const run = React.useCallback(
    async (
      key: string,
      action: () => Promise<void>,
      fallback: string,
    ): Promise<ActionResult> => {
      setBusy(key);
      try {
        await action();
        setError(null);
        return { ok: true };
      } catch (cause) {
        const message = errorMessage(cause) || fallback;
        setError(message);
        const details = cause instanceof ApiError ? cause.details : undefined;
        return { ok: false, message, details };
      } finally {
        setBusy(null);
      }
    },
    [],
  );

  const refreshPorts = React.useCallback(async () => {
    setPortsLoading(true);
    setPortsError(null);
    try {
      const result = await api.ports();
      setPorts(result.ports);
      setSuggestedPort(result.suggested);
    } catch (cause) {
      setPortsError(errorMessage(cause));
    } finally {
      setPortsLoading(false);
    }
  }, []);

  const connectSerial = React.useCallback(
    (port: string, baudRate: number) =>
      run(
        "connect",
        async () => {
          const result = await api.connect(port, baudRate);
          setSnapshot((previous) =>
            previous
              ? { ...previous, serial: result.serial, settings: result.settings }
              : previous,
          );
        },
        "Could not open the serial port.",
      ),
    [run],
  );

  const disconnectSerial = React.useCallback(
    () =>
      run(
        "disconnect",
        async () => {
          const result = await api.disconnect();
          setSnapshot((previous) =>
            previous ? { ...previous, serial: result.serial } : previous,
          );
        },
        "Could not close the serial port.",
      ),
    [run],
  );

  const startSimulation = React.useCallback(
    () =>
      run(
        "simulate",
        async () => {
          const result = await api.startSimulation();
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  simulation: result.simulation,
                  settings: result.settings,
                  serial: {
                    ...previous.serial,
                    connected: false,
                    connecting: false,
                    connectedAt: null,
                  },
                }
              : previous,
          );
        },
        "Could not start the simulation.",
      ),
    [run],
  );

  const stopSimulation = React.useCallback(
    () =>
      run(
        "simulate",
        async () => {
          const result = await api.stopSimulation();
          setSnapshot((previous) =>
            previous
              ? {
                  ...previous,
                  simulation: result.simulation,
                  settings: result.settings,
                }
              : previous,
          );
        },
        "Could not stop the simulation.",
      ),
    [run],
  );

  const saveSettings = React.useCallback(
    (patch: SettingsPatch) =>
      run(
        "settings",
        async () => {
          const result = await api.saveSettings(patch);
          setSnapshot((previous) =>
            previous ? { ...previous, settings: result.settings } : previous,
          );
        },
        "Could not save the settings.",
      ),
    [run],
  );

  const clearAlerts = React.useCallback(
    () =>
      run(
        "alerts",
        async () => {
          const result = await api.clearAlerts();
          setAlerts(result.alerts);
        },
        "Could not clear the alert log.",
      ),
    [run],
  );

  const dismissError = React.useCallback(() => setError(null), []);

  const value = React.useMemo<MonitorContextValue>(
    () => ({
      snapshot,
      settings: snapshot?.settings ?? null,
      reading: snapshot?.reading ?? null,
      readings,
      alerts,
      online,
      serialConnected: snapshot?.serial.connected ?? false,
      simulating: snapshot?.simulation.running ?? false,
      keyboardControling: snapshot?.simulation.keyboardControlled ?? false,
      busy,
      error,
      ports,
      suggestedPort,
      portsLoading,
      portsError,
      refreshPorts,
      connectSerial,
      disconnectSerial,
      startSimulation,
      stopSimulation,
      saveSettings,
      clearAlerts,
      dismissError,
    }),
    [
      snapshot,
      readings,
      alerts,
      online,
      busy,
      error,
      ports,
      suggestedPort,
      portsLoading,
      portsError,
      refreshPorts,
      connectSerial,
      disconnectSerial,
      startSimulation,
      stopSimulation,
      saveSettings,
      clearAlerts,
      dismissError,
    ],
  );

  return (
    <MonitorContext.Provider value={value}>{children}</MonitorContext.Provider>
  );
}
