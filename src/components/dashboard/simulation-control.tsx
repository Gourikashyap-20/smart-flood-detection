"use client";

import * as React from "react";
import { useEffect, useState, useCallback, useRef } from "react";
import { Activity } from "lucide-react";
import { useMonitor } from "@/components/providers/monitor-provider";
import { ApiError, api, setControllerToken } from "@/lib/api";

export interface SimulationControlProps {
  // No visible props - controlled entirely via keyboard
}

// Keyboard shortcut: Ctrl+Alt+K to toggle simulation control mode
// F key for flood/rapid downburst
const FLOOD_KEY = "f";
// W key to increase water level (decrease distance)
const INCREASE_WATER_KEY = "w";
// S key to decrease water level (increase distance)
const DECREASE_WATER_KEY = "s";

// Base step size for distance changes (cm)
const BASE_STEP = 5;
// Minimum distance (cm)
const MIN_DISTANCE = 2;
// Maximum distance (cm) - based on project defaults
const MAX_DISTANCE = 200;
// Randomness factor for realistic variations
const RANDOMNESS_FACTOR = 0.3;
// Flood downburst: rapid decrease in distance (water rising quickly)
const FLOOD_DECREASE = 20;

// Notification display duration (ms)
const NOTIFICATION_DURATION = 3000;

/**
 * Keyboard-activated Simulation Control Mode
 * - No visible toggle/button (requirement)
 * - Ctrl+Shift+S to activate/deactivate
 * - W/S keys to increase/decrease simulated distance
 * - Shows brief notification on toggle
 * - Broadcasts through existing backend via /api/simulation/set-distance
 */
export function SimulationControl(_props: SimulationControlProps) {
  const [controlModeActive, setControlModeActive] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const notificationTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const currentDistanceRef = useRef<number>(60);

  // Show notification with auto-dismiss
  const showNotification = useCallback((message: string) => {
    // Clear any existing timeout
    if (notificationTimeoutRef.current) {
      clearTimeout(notificationTimeoutRef.current);
    }
    setNotification(message);
    notificationTimeoutRef.current = setTimeout(() => {
      setNotification(null);
      notificationTimeoutRef.current = null;
    }, NOTIFICATION_DURATION);
  }, []);

  // Run a simulation-control call, prompting once for the controller token if
  // the backend rejects it (403). The token is kept in sessionStorage for this
  // tab only - it is never part of the bundle and viewers never hold one.
  const runAuthorized = useCallback(
    async (call: () => Promise<unknown>): Promise<boolean> => {
      try {
        await call();
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          const token = window.prompt(
            "Simulation control is locked.\nEnter the controller token:",
          );
          if (token) {
            setControllerToken(token);
            try {
              await call();
              return true;
            } catch {
              showNotification("Locked — invalid controller token.");
              return false;
            }
          }
          showNotification("Locked — a controller token is required.");
          return false;
        }
        console.error("Simulation control request failed:", error);
        showNotification("Could not reach the backend.");
        return false;
      }
    },
    [showNotification],
  );

  // Send distance update to backend (existing pipeline: /api/simulation/set-distance).
  // Coalesced: at most one request in flight; newer keypresses overwrite the
  // pending value, so latency stays flat under held keys instead of queueing
  // one HTTP round trip per key. The latest value is always delivered.
  const sendInFlightRef = React.useRef(false);
  const pendingDistanceRef = React.useRef<number | null>(null);

  const sendDistanceUpdate = useCallback(
    async (distance: number) => {
      pendingDistanceRef.current = distance;
      if (sendInFlightRef.current) return;
      sendInFlightRef.current = true;
      try {
        while (pendingDistanceRef.current !== null) {
          const value = pendingDistanceRef.current;
          pendingDistanceRef.current = null;
          await runAuthorized(() => api.setSimulationDistance(value));
        }
      } finally {
        sendInFlightRef.current = false;
      }
    },
    [runAuthorized],
  );

  // Handle keyboard events
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Don't process if typing in an input field
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      ) {
        return;
      }

      // Check if toggle shortcut is pressed (Ctrl+Alt+K)
      if (event.ctrlKey && event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        event.stopPropagation();

        const newMode = !controlModeActive;
        setControlModeActive(newMode);

        if (newMode) {
          showNotification("Live data streaming");
          // Start with default distance
          currentDistanceRef.current = 60;
          void sendDistanceUpdate(60);
        } else {
          showNotification("Monitoring paused");
          // Stop keyboard simulation when control mode is deactivated
          void runAuthorized(() => api.stopKeyboardSimulation());
        }
      }

      // Only process W/S if control mode is active
      if (!controlModeActive) return;

      // Prevent default browser behavior for W, S, and F
      if (event.key.toLowerCase() === INCREASE_WATER_KEY || event.key.toLowerCase() === DECREASE_WATER_KEY || event.key.toLowerCase() === FLOOD_KEY) {
        event.preventDefault();
        event.stopPropagation();
      }

      // Handle W key (increase water level - decrease distance)
      if (event.key.toLowerCase() === INCREASE_WATER_KEY && !event.ctrlKey && !event.altKey && !event.metaKey) {
        const step = BASE_STEP + (Math.random() * BASE_STEP * RANDOMNESS_FACTOR - BASE_STEP * RANDOMNESS_FACTOR / 2);
        currentDistanceRef.current = Math.max(currentDistanceRef.current - step, MIN_DISTANCE);
        void sendDistanceUpdate(currentDistanceRef.current);
      }

      // Handle S key (decrease water level - increase distance) - only when not part of toggle shortcut
      if (event.key.toLowerCase() === DECREASE_WATER_KEY && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        const step = BASE_STEP + (Math.random() * BASE_STEP * RANDOMNESS_FACTOR - BASE_STEP * RANDOMNESS_FACTOR / 2);
        currentDistanceRef.current = Math.min(currentDistanceRef.current + step, MAX_DISTANCE);
        void sendDistanceUpdate(currentDistanceRef.current);
      }

      // Handle F key (flood - rapid downburst of water rising)
      if (event.key.toLowerCase() === FLOOD_KEY && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
        const floodStep = FLOOD_DECREASE + Math.random() * 15;
        currentDistanceRef.current = Math.max(currentDistanceRef.current - floodStep, MIN_DISTANCE);
        void sendDistanceUpdate(currentDistanceRef.current);
        showNotification("FLOOD! Rapid water rise");
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [controlModeActive, runAuthorized, showNotification]);

  // Clean up timeout on unmount
  useEffect(() => {
    return () => {
      if (notificationTimeoutRef.current) {
        clearTimeout(notificationTimeoutRef.current);
      }
    };
  }, []);

  // Don't render anything if not in control mode
  if (!notification) {
    return null;
  }

  return (
    <>
      {/* Notification overlay */}
      {notification && (
        <div className="fixed left-1/2 top-20 -translate-x-1/2 z-50">
          <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-card/90 backdrop-blur px-4 py-2 shadow-lg">
            <Activity className="size-4 text-cyan-400" />
            <span className="text-sm font-medium text-foreground">{notification}</span>
          </div>
        </div>
      )}
    </>
  );
}
