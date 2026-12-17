"use client";

import * as React from "react";

import { MonitorProvider } from "@/components/providers/monitor-provider";
import { HeaderBar } from "@/components/dashboard/header-bar";
import { ConnectionBar } from "@/components/dashboard/connection-bar";
import { DisclaimerBanner } from "@/components/dashboard/disclaimer-banner";
import { WaterLevelCard } from "@/components/dashboard/water-level-card";
import { FloodRiskCard } from "@/components/dashboard/flood-risk-card";
import { RoadSafetyCard } from "@/components/dashboard/road-safety-card";
import { LiveGraphCard } from "@/components/dashboard/live-graph";
import { SensorInfoCard } from "@/components/dashboard/sensor-info-card";
import { AlertHistoryCard } from "@/components/dashboard/alert-history";
import { SettingsPanel } from "@/components/dashboard/settings-panel";
import { SimulationControl } from "@/components/dashboard/simulation-control";

function DashboardShell() {
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const openSettings = React.useCallback(() => setSettingsOpen(true), []);

  return (
    <div className="console-bg min-h-screen">
      <SimulationControl />
      <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-4 px-3 py-4 sm:gap-5 sm:px-5 sm:py-6 lg:px-8">
        <HeaderBar onOpenSettings={openSettings} />
        <ConnectionBar onOpenSettings={openSettings} />
        <DisclaimerBanner />

        <main className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
          <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-8">
            <WaterLevelCard onOpenSettings={openSettings} />
            <LiveGraphCard />
            <AlertHistoryCard />
          </div>
          <div className="flex flex-col gap-4 sm:gap-5 lg:col-span-4">
            <FloodRiskCard />
            <RoadSafetyCard />
            <SensorInfoCard />
          </div>
        </main>

        <footer className="pb-2 text-center text-[11px] leading-relaxed text-muted-foreground">
          Smart Flood Detection &amp; Road Safety Monitoring System — local
          monitoring build. REST API and Socket.IO are served from the same
          process as the USB serial port on{" "}
          <span className="font-mono">localhost:5678</span>.
        </footer>
      </div>

      <SettingsPanel open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}

export function Dashboard() {
  return (
    <MonitorProvider>
      <DashboardShell />
    </MonitorProvider>
  );
}
