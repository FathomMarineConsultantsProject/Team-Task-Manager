"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { STATUS_CONFIG, STATUS_KEYS, type StatusKey } from "@/lib/statusConfig";
import { getWorkflowStatusLabel } from "@/lib/taskReportingStage";

const YOURS = "var(--chart-a)";
// Grey on purpose: the rest of the team is context for your own bar.
const OTHERS = "var(--chart-b)";
const panel = "rounded-xl border border-slate-200 bg-white p-5";

export type Week = { label: string; yours: number; others: number };

export function CompletedPerWeek({ weeks }: { weeks: Week[] }) {
  const total = weeks.reduce((sum, week) => sum + week.yours + week.others, 0);
  const yours = weeks.reduce((sum, week) => sum + week.yours, 0);

  return (
    <section aria-labelledby="completed-chart" className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="completed-chart" className="text-base font-semibold text-slate-900">Tasks completed</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {total} in the last 8 weeks, {yours} of them yours
          </p>
        </div>
        <ul className="flex gap-4 text-xs text-slate-600">
          {[["Yours", YOURS], ["Rest of team", OTHERS]].map(([name, color]) => (
            <li key={name} className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />
              {name}
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="mt-4 h-52">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weeks} margin={{ top: 4, right: 0, bottom: 0, left: -24 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--chart-axis)" }} tick={{ fontSize: 12, fill: "var(--chart-tick)" }} />
            <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--chart-tick)" }} />
            <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
              {/* The white stroke keeps a gap between the two stacked parts. */}
            <Bar dataKey="yours" name="Yours" stackId="done" fill={YOURS} stroke="var(--surface)" strokeWidth={1} maxBarSize={28} isAnimationActive={false} />
            <Bar dataKey="others" name="Rest of team" stackId="done" fill={OTHERS} stroke="var(--surface)" strokeWidth={1} maxBarSize={28} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <table className="sr-only">
        <caption>Tasks completed per week</caption>
        <thead>
          <tr><th>Week starting</th><th>Yours</th><th>Rest of team</th></tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week.label}><td>{week.label}</td><td>{week.yours}</td><td>{week.others}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function OpenByStatus({ counts }: { counts: Record<StatusKey, number> }) {
  const rows = STATUS_KEYS.filter((key) => key !== "done");
  const max = Math.max(1, ...rows.map((key) => counts[key]));
  const total = rows.reduce((sum, key) => sum + counts[key], 0);

  return (
    <section aria-labelledby="status-chart" className={panel}>
      <h2 id="status-chart" className="text-base font-semibold text-slate-900">Your open tasks</h2>
      <p className="mt-0.5 text-sm text-slate-500">{total} by status</p>
      <ul className="mt-5 space-y-4">
        {rows.map((key) => (
          <li key={key} className="grid grid-cols-[96px_minmax(0,1fr)_32px] items-center gap-3 text-sm">
            <span className="text-slate-600">{getWorkflowStatusLabel(key)}</span>
            <span aria-hidden="true" className="h-4">
              <span className="block h-full rounded-r" style={{ width: `${(counts[key] / max) * 100}%`, background: STATUS_CONFIG[key].barColor }} />
            </span>
            <span className="text-right font-medium tabular-nums text-slate-900">{counts[key]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
