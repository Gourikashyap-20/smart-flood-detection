"use client";

import * as React from "react";
import { Activity, Info } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMonitor } from "@/components/providers/monitor-provider";
import { useMounted } from "@/hooks/use-tick";
import { formatClock } from "@/lib/format";

const AXIS_COLOR = "#8ea2c2";
const GRID_COLOR = "#1b2740";

export function LiveGraphCard() {
  const { readings, settings, simulating, keyboardControling } = useMonitor();
  const mounted = useMounted();

  const data = React.useMemo(
    () =>
      readings.map((reading) => ({
        time: formatClock(reading.timestamp),
        distance: Number(reading.distance.toFixed(2)),
        proximity: Number(reading.proximityPercent.toFixed(1)),
      })),
    [readings],
  );

  const distanceMax = React.useMemo(() => {
    const values = data.map((point) => point.distance);
    const observed = values.length > 0 ? Math.max(...values) : 0;
    return Math.max(settings?.warningDistance ?? 30, observed) * 1.25;
  }, [data, settings?.warningDistance]);

  return (
    <Card>
      <CardHeader className="flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-4 text-cyan-300" />
            Live Sensor Graph
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            Last {readings.length} of up to 50 readings · distance falls as the
            water rises
          </p>
        </div>
        <div className="flex items-center gap-2">
          {simulating || keyboardControling ? (
            <Badge variant="info">Simulated data</Badge>
          ) : null}
          <Badge variant="muted">Right axis = relative fill</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <div className="h-72 w-full">
          {mounted && data.length > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                <CartesianGrid stroke={GRID_COLOR} strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="time"
                  stroke={AXIS_COLOR}
                  tickLine={false}
                  axisLine={{ stroke: GRID_COLOR }}
                  minTickGap={28}
                />
                <YAxis
                  yAxisId="distance"
                  stroke={AXIS_COLOR}
                  tickLine={false}
                  axisLine={{ stroke: GRID_COLOR }}
                  domain={[0, Math.ceil(distanceMax)]}
                  width={48}
                />
                <YAxis
                  yAxisId="proximity"
                  orientation="right"
                  stroke={AXIS_COLOR}
                  tickLine={false}
                  axisLine={{ stroke: GRID_COLOR }}
                  domain={[0, 100]}
                  width={40}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0e1626",
                    border: "1px solid #1b2740",
                    borderRadius: 8,
                    fontSize: 12,
                    color: "#e7eefb",
                  }}
                  labelStyle={{ color: "#8ea2c2" }}
                  itemStyle={{ color: "#e7eefb" }}
                />
                {settings ? (
                  <>
                    <ReferenceLine
                      yAxisId="distance"
                      y={settings.warningDistance}
                      stroke="#f59e0b"
                      strokeDasharray="4 4"
                      label={{
                        value: `warning ${settings.warningDistance}cm`,
                        position: "insideTopRight",
                        fill: "#f59e0b",
                        fontSize: 10,
                      }}
                    />
                    <ReferenceLine
                      yAxisId="distance"
                      y={settings.dangerDistance}
                      stroke="#ef4444"
                      strokeDasharray="4 4"
                      label={{
                        value: `danger ${settings.dangerDistance}cm`,
                        position: "insideBottomRight",
                        fill: "#ef4444",
                        fontSize: 10,
                      }}
                    />
                  </>
                ) : null}
                <Line
                  yAxisId="distance"
                  type="monotone"
                  dataKey="distance"
                  name="Distance (cm)"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  yAxisId="proximity"
                  type="monotone"
                  dataKey="proximity"
                  name="Water proximity (%)"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="grid h-full place-items-center rounded-lg border border-dashed border-border/70 bg-muted/10">
              <div className="flex flex-col items-center gap-2 px-4 text-center">
                <Activity className="size-5 text-muted-foreground" />
                <p className="text-xs text-muted-foreground">
                  {mounted
                    ? "No readings yet. Connect a sensor or start simulation mode to populate the graph."
                    : "Loading chart…"}
                </p>
              </div>
            </div>
          )}
        </div>

        <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-3 shrink-0" />
          Two indicators are plotted: the measured ultrasonic distance (left axis,
          cm) and the position of the water between the calibrated safe and danger
          markings (right axis, %). No calibrated water depth is calculated.
        </p>
      </CardContent>
    </Card>
  );
}
