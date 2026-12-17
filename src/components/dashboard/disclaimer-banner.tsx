"use client";

import { useMonitor } from "@/components/providers/monitor-provider";

/**
 * Transient error notices only (dismissible). Ordinary status is shown by the
 * header tiles and card badges.
 */
export function DisclaimerBanner() {
  const { error, dismissError } = useMonitor();

  if (!error) return null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/[0.07] px-4 py-3">
        <p className="text-xs leading-relaxed text-red-100/90">
          <span className="font-semibold text-red-300">Error.</span> {error}
        </p>
        <button
          type="button"
          onClick={dismissError}
          className="shrink-0 rounded-md px-2 py-0.5 text-xs font-medium text-red-200/80 transition-colors hover:bg-red-500/15 hover:text-red-100"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
