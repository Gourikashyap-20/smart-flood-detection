"use client";

import * as React from "react";

/** Re-renders on an interval. Used for clocks and staleness indicators. */
export function useTick(intervalMs = 1000): number {
  const [tick, setTick] = React.useState(() => Date.now());

  React.useEffect(() => {
    const id = window.setInterval(() => setTick(Date.now()), Math.max(200, intervalMs));
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return tick;
}

/** True only after the first client render - avoids SSR/CSR time mismatches. */
export function useMounted(): boolean {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return mounted;
}
