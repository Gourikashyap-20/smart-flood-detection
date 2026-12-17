"use client";

import * as React from "react";

import type { AppSettings, RiskLevel } from "@shared/types";
import { distanceToMarkingLevel } from "@shared/settings";
import { RISK_TONES } from "@/lib/risk";

const CHANNEL = { left: 136, right: 344, top: 26, bottom: 178 };
const SAFE_Y = 152;
const DANGER_Y = 58;
const SENSOR_Y = 44;

const CLIP_ID = "flood-channel-clip";
const STRIPE_ID = "flood-uncalibrated-stripes";

/**
 * Animated water-channel elevation.
 *
 * The water surface slides between the GREEN (safe) and RED (danger) physical
 * markings using the calibrated distances, so the surface always lines up with
 * the marking it is actually sitting on. The dashed measurement line is painted
 * before the water, so the rising water hides more and more of it - the visible
 * length therefore shrinks exactly as the measured distance does.
 */
export function WaterChannel({
  distance,
  risk,
  settings,
  calibrated,
}: {
  distance: number | null;
  risk: RiskLevel;
  settings: AppSettings | null;
  calibrated: boolean;
}) {
  const tone = RISK_TONES[risk];

  const level =
    distance !== null && settings ? distanceToMarkingLevel(distance, settings) : 0;
  const clamped = Math.min(1.35, Math.max(-0.45, level));
  const yWaterRaw = SAFE_Y + clamped * (DANGER_Y - SAFE_Y);
  const yWater = Math.min(CHANNEL.bottom + 16, Math.max(CHANNEL.top - 6, yWaterRaw));
  const offset = yWater - SAFE_Y;

  const yWarning = settings
    ? SAFE_Y +
      distanceToMarkingLevel(settings.warningDistance, settings) *
        (DANGER_Y - SAFE_Y)
    : (SAFE_Y + DANGER_Y) / 2;

  const markings = [
    { key: "safe", y: SAFE_Y, color: "#22c55e", label: "SAFE" },
    { key: "warning", y: yWarning, color: "#f59e0b", label: "WARNING" },
    { key: "danger", y: DANGER_Y, color: "#ef4444", label: "DANGER" },
  ];

  return (
    <svg
      viewBox="0 0 380 210"
      className="h-52 w-full"
      role="img"
      aria-label={`Water channel: surface is ${distance !== null ? distance.toFixed(1) : "unknown"} cm from the sensor, status ${risk}`}
    >
      <defs>
        <clipPath id={CLIP_ID}>
          <rect
            x={CHANNEL.left}
            y={CHANNEL.top}
            width={CHANNEL.right - CHANNEL.left}
            height={CHANNEL.bottom - CHANNEL.top}
          />
        </clipPath>
        <linearGradient id="flood-water-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={tone.hex} stopOpacity="0.95" />
          <stop offset="100%" stopColor={tone.hex} stopOpacity="0.55" />
        </linearGradient>
        <pattern
          id={STRIPE_ID}
          width="8"
          height="8"
          patternTransform="rotate(45)"
          patternUnits="userSpaceOnUse"
        >
          <rect width="8" height="8" fill="transparent" />
          <line x1="0" y1="0" x2="0" y2="8" stroke="#f59e0b" strokeOpacity="0.25" strokeWidth="2" />
        </pattern>
      </defs>

      {/* ground line */}
      <line
        x1="16"
        y1={CHANNEL.bottom + 14}
        x2="368"
        y2={CHANNEL.bottom + 14}
        stroke="#1b2740"
        strokeWidth="2"
      />

      {/* channel walls */}
      <rect x={CHANNEL.left - 10} y={CHANNEL.top} width="10" height={CHANNEL.bottom - CHANNEL.top + 12} fill="#16203a" />
      <rect x={CHANNEL.right} y={CHANNEL.top} width="10" height={CHANNEL.bottom - CHANNEL.top + 12} fill="#16203a" />
      <rect x={CHANNEL.left - 10} y={CHANNEL.bottom} width={CHANNEL.right - CHANNEL.left + 20} height="12" fill="#16203a" />

      {/* measurement line - painted BEFORE the water so the water hides the
          part below the surface, which makes the visible length shrink as the
          water rises. */}
      <g>
        <line
          x1="98"
          y1={SENSOR_Y}
          x2={CHANNEL.left - 10}
          y2={SENSOR_Y}
          stroke={tone.hex}
          strokeWidth="1.6"
          strokeDasharray="5 4"
          opacity="0.8"
        />
        <line
          x1={CHANNEL.left + 26}
          y1={SENSOR_Y}
          x2={CHANNEL.left + 26}
          y2={CHANNEL.bottom + 14}
          stroke={tone.hex}
          strokeWidth="1.6"
          strokeDasharray="5 4"
          opacity="0.7"
        />
      </g>

      {/* water */}
      <g clipPath={`url(#${CLIP_ID})`}>
        <g
          style={{
            transform: `translateY(${offset}px)`,
            transition: "transform 700ms cubic-bezier(0.4, 0, 0.2, 1)",
          }}
        >
          <rect
            x={CHANNEL.left}
            y={SAFE_Y}
            width={CHANNEL.right - CHANNEL.left}
            height={320}
            fill="url(#flood-water-grad)"
          />
          <path
            d={`M${CHANNEL.left} ${SAFE_Y} q 20 -4 40 0 t 40 0 t 40 0 t 40 0 t 40 0 t 40 0`}
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.55"
            strokeWidth="1.6"
          />
          <rect
            x={CHANNEL.left}
            y={SAFE_Y + 5}
            width={CHANNEL.right - CHANNEL.left}
            height="2"
            fill="#ffffff"
            opacity="0.12"
          />
        </g>
      </g>

      {/* physical markings */}
      {markings.map((marking) => (
        <g key={marking.key}>
          <line
            x1={CHANNEL.left - 10}
            y1={marking.y}
            x2={CHANNEL.right + 10}
            y2={marking.y}
            stroke={marking.color}
            strokeWidth="2"
            strokeDasharray="7 5"
            opacity="0.9"
          />
          <text
            x={CHANNEL.right + 14}
            y={marking.y + 3.5}
            fill={marking.color}
            fontSize="10"
            fontWeight="700"
            fontFamily="ui-monospace, monospace"
          >
            {marking.label}
          </text>
        </g>
      ))}

      {/* uncalibrated hatch */}
      {!calibrated ? (
        <g clipPath={`url(#${CLIP_ID})`}>
          <rect
            x={CHANNEL.left}
            y={CHANNEL.top}
            width={CHANNEL.right - CHANNEL.left}
            height={CHANNEL.bottom - CHANNEL.top}
            fill={`url(#${STRIPE_ID})`}
          />
        </g>
      ) : null}

      {/* pole + sensor */}
      <rect x="66" y="8" width="10" height="196" fill="#1c2942" rx="2" />
      <rect
        x="76"
        y={SENSOR_Y - 11}
        width="24"
        height="22"
        rx="5"
        fill="#0d1728"
        stroke={tone.hex}
        strokeWidth="1.5"
      />
      <circle cx="96" cy={SENSOR_Y - 4} r="3.2" fill={tone.hex} />
      <circle cx="96" cy={SENSOR_Y + 4} r="3.2" fill={tone.hex} opacity="0.6" />
      <text
        x="60"
        y={SENSOR_Y + 30}
        fill="#8ea2c2"
        fontSize="9"
        fontFamily="ui-monospace, monospace"
        textAnchor="middle"
      >
        HC-SR04
      </text>

      {/* live distance label */}
      <g>
        <rect
          x="102"
          y={SENSOR_Y - 32}
          width="96"
          height="21"
          rx="5"
          fill="#0b1322"
          stroke="#1b2740"
        />
        <text
          x="112"
          y={SENSOR_Y - 17}
          fill={tone.hex}
          fontSize="12"
          fontWeight="700"
          fontFamily="ui-monospace, monospace"
        >
          {distance !== null ? `${distance.toFixed(1)} cm` : "-- cm"}
        </text>
      </g>
    </svg>
  );
}
