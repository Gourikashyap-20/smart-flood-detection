import type { AlertSeverity, RiskLevel, RoadCondition } from "@shared/types";

export interface Tone {
  /** Human readable label. */
  label: string;
  /** Foreground text colour class. */
  text: string;
  /** Soft translucent background class. */
  soft: string;
  /** Solid background class. */
  solid: string;
  /** Border class. */
  border: string;
  /** Raw colour value for SVG / inline styles. */
  hex: string;
}

const SAFE_TONE: Tone = {
  label: "Safe",
  text: "text-emerald-400",
  soft: "bg-emerald-500/10",
  solid: "bg-emerald-500",
  border: "border-emerald-500/30",
  hex: "#22c55e",
};

const WARNING_TONE: Tone = {
  label: "Warning",
  text: "text-amber-400",
  soft: "bg-amber-500/10",
  solid: "bg-amber-500",
  border: "border-amber-500/30",
  hex: "#f59e0b",
};

const DANGER_TONE: Tone = {
  label: "Danger",
  text: "text-red-400",
  soft: "bg-red-500/10",
  solid: "bg-red-500",
  border: "border-red-500/30",
  hex: "#ef4444",
};

const INFO_TONE: Tone = {
  label: "Info",
  text: "text-sky-400",
  soft: "bg-sky-500/10",
  solid: "bg-sky-500",
  border: "border-sky-500/30",
  hex: "#38bdf8",
};

export const RISK_TONES: Record<RiskLevel, Tone> = {
  SAFE: SAFE_TONE,
  WARNING: WARNING_TONE,
  DANGER: DANGER_TONE,
};

export const ROAD_TONES: Record<RoadCondition, Tone> = {
  SAFE: { ...SAFE_TONE, label: "Safe" },
  CAUTION: { ...WARNING_TONE, label: "Caution" },
  FLOODED: { ...DANGER_TONE, label: "Flooded" },
};

export const SEVERITY_TONES: Record<AlertSeverity, Tone> = {
  info: INFO_TONE,
  warning: WARNING_TONE,
  danger: DANGER_TONE,
};

export const ROAD_DESCRIPTIONS: Record<RoadCondition, string> = {
  SAFE: "Normal vehicle movement is possible.",
  CAUTION: "Passable with care - reduce speed and avoid the low section.",
  FLOODED: "Not suitable for normal vehicles - water is too close to the sensor.",
};

export const RISK_DESCRIPTIONS: Record<RiskLevel, string> = {
  SAFE: "Distance is above the warning threshold.",
  WARNING: "Water is approaching the sensor.",
  DANGER: "Water has reached the danger threshold.",
};
