import { format, formatDistanceToNowStrict } from "date-fns";

export function formatClock(timestamp: number): string {
  return format(new Date(timestamp), "HH:mm:ss");
}

export function formatDateTime(timestamp: number): string {
  return format(new Date(timestamp), "dd MMM yyyy, HH:mm:ss");
}

export function formatShortDateTime(timestamp: number): string {
  return format(new Date(timestamp), "dd MMM, HH:mm:ss");
}

export function formatRelative(timestamp: number): string {
  return formatDistanceToNowStrict(new Date(timestamp), { addSuffix: true });
}

export function formatCm(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "--";
  return `${value.toFixed(digits)} cm`;
}

export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "--";
  return value.toFixed(digits);
}

export function formatPercent(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "--";
  return `${value.toFixed(digits)}%`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms < 0) return "--";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
  return `${seconds}s`;
}
