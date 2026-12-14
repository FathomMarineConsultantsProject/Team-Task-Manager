"use client";

import type { ReactElement } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, Pie, PieChart, PolarAngleAxis,
  PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

// Readable on both the dark and the light theme.
export const COLOURS = { blue: "#3b82f6", green: "#10b981", amber: "#f59e0b", violet: "#8b5cf6", red: "#ef4444", grey: "#94a3b8" };
type Series = { key: string; name: string; colour: string };

const axis = { tick: { fill: "currentColor", fontSize: 12 }, stroke: "currentColor", strokeOpacity: 0.35, tickLine: false };
const tip = {
  contentStyle: { background: "#111827", border: "1px solid #374151", borderRadius: 8, color: "#f9fafb", fontSize: 12 },
  itemStyle: { color: "#f9fafb" },
  labelStyle: { color: "#f9fafb" },
};
const grid = <CartesianGrid stroke="currentColor" strokeOpacity={0.12} vertical={false} />;

const Box = ({ label, children, height = 280 }: { label: string; children: ReactElement; height?: number }) => (
  <div role="img" aria-label={label} className="min-w-0 text-slate-500" style={{ height }}>
    <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
  </div>
);

export const Stacked = ({ label, data, series }: { label: string; data: object[]; series: Series[] }) => (
  <Box label={label}>
    <AreaChart data={data}>
      {grid}<XAxis dataKey="week" {...axis} /><YAxis allowDecimals={false} width={40} {...axis} /><Tooltip {...tip} /><Legend />
      {series.map((s) => <Area key={s.key} dataKey={s.key} name={s.name} stackId="all" stroke={s.colour} fill={s.colour} fillOpacity={0.55} isAnimationActive={false} />)}
    </AreaChart>
  </Box>
);

export const Lines = ({ label, data, series }: { label: string; data: object[]; series: Series[] }) => (
  <Box label={label}>
    <LineChart data={data}>
      {grid}<XAxis dataKey="week" {...axis} /><YAxis allowDecimals={false} width={40} {...axis} /><Tooltip {...tip} /><Legend />
      {series.map((s) => <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.colour} strokeWidth={2.5} dot={false} isAnimationActive={false} />)}
    </LineChart>
  </Box>
);

export const Columns = ({ label, data, series, x = "name" }: { label: string; data: object[]; series: Series[]; x?: string }) => (
  <Box label={label}>
    <BarChart data={data}>
      {grid}<XAxis dataKey={x} {...axis} /><YAxis allowDecimals={false} width={40} {...axis} /><Tooltip {...tip} cursor={{ fill: "currentColor", fillOpacity: 0.08 }} /><Legend />
      {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.colour} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
    </BarChart>
  </Box>
);

/** Causes from largest to smallest, with the running share of the total. */
export function Pareto({ label, data }: { label: string; data: { name: string; value: number }[] }) {
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const sorted = [...data].sort((a, b) => b.value - a.value);
  const rows = sorted.map((d, i) => ({ ...d, share: Math.round((sorted.slice(0, i + 1).reduce((sum, e) => sum + e.value, 0) / total) * 100) }));
  return (
    <Box label={label}>
      <ComposedChart data={rows}>
        {grid}<XAxis dataKey="name" {...axis} interval={0} tickFormatter={(v: string) => (v.length > 14 ? `${v.slice(0, 13)}…` : v)} />
        <YAxis yAxisId="count" allowDecimals={false} width={40} {...axis} /><YAxis yAxisId="share" orientation="right" domain={[0, 100]} unit="%" width={48} {...axis} />
        <Tooltip {...tip} /><Legend />
        <Bar yAxisId="count" dataKey="value" name="Times sent back" fill={COLOURS.amber} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        <Line yAxisId="share" dataKey="share" name="Running share" stroke={COLOURS.red} strokeWidth={2} isAnimationActive={false} />
      </ComposedChart>
    </Box>
  );
}

export const Shape = ({ label, data, series }: { label: string; data: object[]; series: Series[] }) => (
  <Box label={label} height={320}>
    <RadarChart data={data} outerRadius="56%">
      <PolarGrid stroke="currentColor" strokeOpacity={0.25} /><PolarAngleAxis dataKey="name" tick={{ fill: "currentColor", fontSize: 12 }} />
      <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} /><Tooltip {...tip} /><Legend />
      {series.map((s) => <Radar key={s.key} dataKey={s.key} name={s.name} stroke={s.colour} fill={s.colour} fillOpacity={0.25} isAnimationActive={false} />)}
    </RadarChart>
  </Box>
);

export const PALETTE = [COLOURS.blue, COLOURS.green, COLOURS.amber, COLOURS.violet, "#ec4899", "#14b8a6", COLOURS.red, COLOURS.grey];

type Slice = { name: string; value: number; colour: string };

/** A ring with each share listed beside it. */
export function Donut({ label, data, unit = "" }: { label: string; data: Slice[]; unit?: string }) {
  const shown = data.filter((d) => d.value > 0);
  const total = Math.round(shown.reduce((sum, d) => sum + d.value, 0) * 10) / 10;
  if (!total) return <p className="text-sm text-slate-500">Nothing to show yet.</p>;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div role="img" aria-label={label} className="relative h-52 w-52 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={shown} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="none" isAnimationActive={false}>
              {shown.map((d) => <Cell key={d.name} fill={d.colour} />)}
            </Pie>
            <Tooltip {...tip} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-bold text-slate-900">{total}{unit}</span>
          <span className="text-xs text-slate-500">total</span>
        </div>
      </div>
      <ul className="min-w-[160px] flex-1 space-y-1.5 text-sm">
        {shown.map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-slate-700">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-sm" style={{ background: d.colour }} />
            <span className="min-w-0 flex-1 truncate" title={d.name}>{d.name}</span>
            <span className="font-semibold tabular-nums text-slate-900">{d.value}{unit}</span>
            <span className="w-10 text-right tabular-nums text-slate-500">{Math.round((d.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const short = (v: string) => (v.length > 20 ? `${v.slice(0, 19)}…` : v);

/** Bars running across, one row per name. `colourKey` colours each row by a field in the data. */
export function Across({ label, data, series, stacked = false, colourKey }: { label: string; data: object[]; series: Series[]; stacked?: boolean; colourKey?: string }) {
  if (!data.length) return <p className="text-sm text-slate-500">Nothing to show yet.</p>;
  const rowHeight = stacked || series.length === 1 ? 30 : 16 * series.length + 12;
  return (
    <Box label={label} height={Math.max(160, data.length * rowHeight + 60)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
        <CartesianGrid stroke="currentColor" strokeOpacity={0.12} horizontal={false} />
        <XAxis type="number" {...axis} /><YAxis type="category" dataKey="name" width={130} interval={0} tickFormatter={short} {...axis} />
        <Tooltip {...tip} cursor={{ fill: "currentColor", fillOpacity: 0.08 }} />
        {series.length > 1 && <Legend />}
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.colour} stackId={stacked ? "all" : undefined} radius={stacked ? 0 : [0, 4, 4, 0]} isAnimationActive={false}>
            {colourKey && data.map((row, i) => <Cell key={i} fill={(row as Record<string, string>)[colourKey]} />)}
          </Bar>
        ))}
      </BarChart>
    </Box>
  );
}

/** Steps from one figure to another: green adds, red takes away, blue is a total. */
export function Waterfall({ label, steps }: { label: string; steps: { name: string; value: number; total?: boolean }[] }) {
  let running = 0;
  const data = steps.map((s) => {
    const start = s.total ? 0 : running;
    running = s.total ? s.value : running + s.value;
    return { name: s.name, range: [start, running], fill: s.total ? COLOURS.blue : s.value >= 0 ? COLOURS.green : COLOURS.red };
  });
  return (
    <Box label={label}>
      <BarChart data={data}>
        {grid}<XAxis dataKey="name" {...axis} interval={0} /><YAxis width={80} {...axis} tickFormatter={(v: number) => `₹${v.toLocaleString("en-IN")}`} />
        <Tooltip {...tip} cursor={{ fill: "currentColor", fillOpacity: 0.08 }} formatter={(v) => (Array.isArray(v) ? `₹${Math.abs(Number(v[1]) - Number(v[0])).toLocaleString("en-IN")}` : String(v))} />
        <Bar dataKey="range" name="Amount" isAnimationActive={false}>
          {data.map((d) => <Cell key={d.name} fill={d.fill} />)}
        </Bar>
      </BarChart>
    </Box>
  );
}
