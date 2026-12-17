"use client";

import * as React from "react";
import { Car, CircleSlash, ShieldAlert, ShieldCheck } from "lucide-react";

import type { RoadCondition } from "@shared/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { ROAD_DESCRIPTIONS, ROAD_TONES } from "@/lib/risk";
import { cn } from "@/lib/utils";

/** Perspective road whose water coverage grows as the distance shrinks. */
function RoadIllustration({ coverage, color }: { coverage: number; color: string }) {
  const clamped = Math.min(1, Math.max(0, coverage));
  const roadTop = 26;
  const roadBottom = 150;
  const waterTop = roadBottom - clamped * (roadBottom - roadTop);

  return (
    <svg
      viewBox="0 0 340 172"
      className="h-40 w-full"
      role="img"
      aria-label={`Road illustration with about ${Math.round(clamped * 100)} percent water coverage`}
    >
      <defs>
        <linearGradient id="roadGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1c2537" />
          <stop offset="100%" stopColor="#0f1725" />
        </linearGradient>
        <linearGradient id="waterGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.45" />
          <stop offset="100%" stopColor={color} stopOpacity="0.92" />
        </linearGradient>
        <clipPath id="roadClip">
          <polygon points="128,26 212,26 316,150 24,150" />
        </clipPath>
      </defs>

      {/* verges */}
      <polygon points="128,26 212,26 316,150 24,150" fill="url(#roadGrad)" stroke="#26344c" strokeWidth="1.5" />

      {/* lane markings */}
      <g clipPath="url(#roadClip)" stroke="#3d4d68" strokeWidth="3" strokeLinecap="round">
        <line x1="170" y1="42" x2="170" y2="64" />
        <line x1="170" y1="84" x2="170" y2="110" />
        <line x1="170" y1="130" x2="170" y2="158" />
      </g>

      {/* water coverage */}
      <g clipPath="url(#roadClip)">
        <rect x="0" y={waterTop} width="340" height={172 - waterTop} fill="url(#waterGrad)" />
        <path
          d={`M0 ${waterTop} q 21 -5 43 0 t 43 0 t 43 0 t 43 0 t 43 0 t 43 0 t 43 0 t 43 0`}
          fill="none"
          stroke={color}
          strokeWidth="2"
          opacity="0.85"
        />
      </g>

      {/* side-mounted ultrasonic sensor + beam */}
      <g>
        <rect x="4" y="52" width="36" height="20" rx="4" fill="#0d1728" stroke={color} strokeWidth="1.5" />
        <circle cx="40" cy="62" r="3" fill={color} />
        <path d="M40 62 L126 108" stroke={color} strokeWidth="1.4" strokeDasharray="4 4" opacity="0.55" />
        <text x="4" y="86" fill="#8ea2c2" fontSize="9" fontFamily="ui-monospace, monospace">
          HC-SR04
        </text>
      </g>
    </svg>
  );
}

const SUITABILITY: Record<
  RoadCondition,
  { label: string; tone: "safe" | "warning" | "danger" }
> = {
  SAFE: { label: "Yes", tone: "safe" },
  CAUTION: { label: "With caution", tone: "warning" },
  FLOODED: { label: "No", tone: "danger" },
};

const CONDITION_ICONS: Record<RoadCondition, React.ElementType> = {
  SAFE: ShieldCheck,
  CAUTION: ShieldAlert,
  FLOODED: CircleSlash,
};

export function RoadSafetyCard() {
  const { reading } = useMonitor();
  const condition: RoadCondition = reading?.roadCondition ?? "SAFE";
  const tone = ROAD_TONES[condition];
  const Icon = CONDITION_ICONS[condition];
  const suitability = SUITABILITY[condition];
  const coverage = (reading?.proximityPercent ?? 0) / 100;

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3">
        <CardTitle className="flex items-center gap-2">
          <Car className="size-4 text-cyan-300" />
          Road Safety Monitoring
        </CardTitle>
        <Badge
          variant={
            condition === "FLOODED"
              ? "danger"
              : condition === "CAUTION"
                ? "warning"
                : "safe"
          }
        >
          {condition}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-[#070d18]">
          <RoadIllustration coverage={coverage} color={tone.hex} />
        </div>

        <div className={cn("flex items-start gap-3 rounded-lg border px-3 py-2.5", tone.border, tone.soft)}>
          <Icon className={cn("mt-0.5 size-4 shrink-0", tone.text)} />
          <div>
            <div className={cn("text-sm font-semibold", tone.text)}>
              {condition}
            </div>
            <p className="text-xs text-muted-foreground">
              {ROAD_DESCRIPTIONS[condition]}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
            <div className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
              Normal vehicles
            </div>
            <div className={cn("mt-0.5 text-sm font-semibold", tone.text)}>
              {suitability.label}
            </div>
          </div>
          <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5">
            <div className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">
              Flood risk
            </div>
            <div className={cn("mt-0.5 font-mono text-sm font-semibold tabular-nums", tone.text)}>
              {(reading?.riskPercent ?? 0).toFixed(0)}%
            </div>
          </div>
        </div>

        <p className="text-[10px] leading-relaxed text-muted-foreground">
          The illustration is a visual aid driven by the measured distance. It is
          an experimental indicator for this project and is not a certified road
          safety assessment.
        </p>
      </CardContent>
    </Card>
  );
}
