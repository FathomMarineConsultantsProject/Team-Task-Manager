"use client";

// Screens and panels added to match the CEO's design: trends, 3D views, benchmarks, forecasts and meetings.
import dynamic from "next/dynamic";
import { useState, type FormEvent, type ReactNode } from "react";
import type { Report } from "@/lib/performance";
import { Chip, Panel, Stats, Table } from "./ui";
import { Across, COLOURS, Columns, Donut, Lines, Shape, Stacked } from "./charts";
import { Heat } from "./visuals";

const Towers = dynamic(() => import("./Towers"), {
  ssr: false,
  loading: () => <div className="h-[440px] rounded-xl bg-slate-100 motion-safe:animate-pulse" />,
});

type Save = (body: Record<string, unknown>) => Promise<void>;
type Props = { r: Report; save: Save };

const field = "min-h-9 rounded-lg border border-slate-200 px-2 text-sm text-slate-900";
const button = "min-h-9 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800";
const pct = (value: number | null) => (value === null ? "–" : `${value}%`);
const scoreColour = (score: number | null) => (score === null ? COLOURS.grey : score >= 75 ? COLOURS.green : score >= 50 ? COLOURS.amber : COLOURS.red);

const Who = ({ r }: { r: Report }) => (
  <label className="text-sm text-slate-600">Owner
    <select name="userId" className={`${field} mt-1 block`}>
      <option value="">Nobody yet</option>
      {r.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
    </select>
  </label>
);

/** Sends every named field of a form, then empties it. */
function SaveForm({ save, action, extra, label, children }: { save: Save; action: string; extra?: Record<string, unknown>; label: string; children: ReactNode }) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    void save({ action, ...extra, ...Object.fromEntries(new FormData(form)) }).then(() => form.reset());
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      {children}
      <button type="submit" className={button}>{label}</button>
    </form>
  );
}

export function TeamCharts({ r }: { r: Report }) {
  const top = [...r.people].sort((a, b) => b.done - a.done).slice(0, 12);
  const columns = [
    { name: "Finished", colour: COLOURS.green, value: (p: (typeof top)[number]) => p.done },
    { name: "Open", colour: COLOURS.blue, value: (p: (typeof top)[number]) => p.open },
    { name: "Overdue", colour: COLOURS.red, value: (p: (typeof top)[number]) => p.overdue },
    { name: "Hours", colour: COLOURS.violet, value: (p: (typeof top)[number]) => p.hours },
  ];
  return (
    <Panel title="Team in 3D" note="The twelve people who finished the most.">
      <Towers
        rows={top.map((p) => p.name)}
        cols={columns.map((c) => c.name)}
        cell={(row, col) => ({ value: columns[col].value(top[row]), colour: columns[col].colour, tip: `${top[row].name}: ${columns[col].value(top[row])} ${columns[col].name.toLowerCase()}` })}
      />
    </Panel>
  );
}

export function FlowChart({ r }: { r: Report }) {
  return (
    <Panel title="Cumulative flow, last 12 weeks" note="Where every task stood at the end of each week. A widening band is where work piles up.">
      <Stacked
        label="Tasks by stage for each of the last twelve weeks"
        data={r.flow}
        series={[
          { key: "done", name: "Done", colour: COLOURS.green },
          { key: "review", name: "In review", colour: COLOURS.violet },
          { key: "inProgress", name: "In progress", colour: COLOURS.amber },
          { key: "todo", name: "To do", colour: COLOURS.grey },
        ]}
      />
    </Panel>
  );
}

export function ProjectCharts({ r }: { r: Report }) {
  const [chosen, setChosen] = useState("");
  const curve = r.scurves.find((c) => c.id === chosen) ?? [...r.scurves].sort((a, b) => b.total - a.total)[0];
  const top = [...r.projects].sort((a, b) => b.total - a.total).slice(0, 12);
  // Carry the actual line forward at the pace of the last four weeks.
  const pace = (r.projects.find((p) => p.id === curve?.id)?.recent ?? 0) / 4;
  const now = curve ? curve.points.reduce((last, p, i) => (p.actual === null ? last : i), -1) : -1;
  const points = curve?.points.map((p, i) => ({
    ...p,
    forecast: pace && now >= 0 && i >= now ? Math.min(curve.total, Math.round((curve.points[now].actual ?? 0) + pace * (i - now))) : null,
  })) ?? [];
  const health: Record<string, string> = { Green: COLOURS.green, Amber: COLOURS.amber, Red: COLOURS.red };
  return (
    <>
      <Panel title="Projects in 3D" note="Height is the number of tasks. Colour is the project's health.">
        <Towers
          rows={top.map((p) => p.name)}
          cols={["Tasks", "Open", "Overdue"]}
          cell={(row, col) => {
            const p = top[row];
            const value = [p.total, p.open, p.late][col];
            return { value, colour: health[p.health], tip: `${p.name}: ${value} ${["tasks", "open", "overdue"][col]}, ${p.health}` };
          }}
        />
      </Panel>
      {curve && (
        <Panel title="Planned against actual" note="Planned counts tasks by due date, actual by finish date. The gap is the delay.">
          <select aria-label="Project" value={curve.id} onChange={(e) => setChosen(e.target.value)} className={`${field} mb-3 max-w-full`}>
            {r.scurves.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Lines label={`Planned and finished tasks for ${curve.name}`} data={points} series={[{ key: "planned", name: "Planned", colour: COLOURS.blue }, { key: "actual", name: "Actual", colour: COLOURS.green }, { key: "forecast", name: "Forecast", colour: COLOURS.amber }]} />
        </Panel>
      )}
    </>
  );
}

export function Finances({ r, save }: Props) {
  const input = (p: Report["finances"][number], column: "contract_value" | "budget_hours", value: number | null, label: string) => (
    <input
      key={`${p.id}-${column}-${value}`} type="number" min={0} step="any" aria-label={`${label} for ${p.name}`} defaultValue={value ?? ""} className={`${field} w-32`}
      onBlur={(e) => e.target.value !== String(value ?? "") && void save({ action: "finance", projectId: p.id, field: column, value: e.target.value })}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
  return (
    <Panel
      title="Finances and earned value"
      note={`Type the contract value in rupees and the budgeted hours. Cost is tracked hours times the hourly cost${r.hourlyCost === null ? ", which is not set yet (see Setup)" : ""}. Hours, cost and margin count all time, whatever period is chosen. A cost index under 1 means more hours than the work has earned.`}
    >
      <Table
        head={["Project", "Contract value", "Budget hours", "Done", "Hours used", "Earned hours", "Cost index", "Cost", "Margin"]}
        empty="No open projects."
        rows={r.finances.map((p) => {
          const earned = p.budget !== null && p.done !== null ? Math.round((p.budget * p.done) / 100) : null;
          const index = earned !== null && p.hours ? Math.round((earned / p.hours) * 100) / 100 : null;
          const cost = r.hourlyCost === null ? null : Math.round(p.hours * r.hourlyCost);
          const margin = cost !== null && p.contract !== null ? p.contract - cost : null;
          return [
            p.name,
            input(p, "contract_value", p.contract, "Contract value"),
            input(p, "budget_hours", p.budget, "Budget hours"),
            pct(p.done), p.hours, earned ?? "–",
            index === null ? "–" : <Chip key="i" tone={index >= 1 ? "green" : index >= 0.8 ? "amber" : "red"}>{index}</Chip>,
            cost === null ? "–" : `₹${cost.toLocaleString("en-IN")}`,
            margin === null ? "–" : <Chip key="m" tone={margin >= 0 ? "green" : "red"}>₹{margin.toLocaleString("en-IN")}</Chip>,
          ];
        })}
      />
    </Panel>
  );
}

export function CapacityCharts({ r }: { r: Report }) {
  const total = (p: Report["capacity"]["people"][number]) => p.weeks.reduce((s, w) => s + w.planned, 0);
  const people = r.capacity.people.filter((p) => total(p)).sort((a, b) => total(b) - total(a));
  const colour = (w: { planned: number; available: number }) => (w.planned > w.available ? COLOURS.red : w.planned >= w.available * 0.8 ? COLOURS.amber : COLOURS.green);
  const departments = [...new Set(r.capacity.people.map((p) => p.department))].map((name) => {
    const list = r.capacity.people.filter((p) => p.department === name).flatMap((p) => p.weeks);
    return { name, planned: list.reduce((s, w) => s + w.planned, 0), available: list.reduce((s, w) => s + w.available, 0) };
  }).filter((d) => d.planned);
  return (
    <>
      <Panel title="Next four weeks in 3D" note="Task-days planned for each person. Red is more than the days they have.">
        <Towers
          rows={people.slice(0, 14).map((p) => p.name)}
          cols={r.capacity.weeks.map((w) => `Week ${w}`)}
          cell={(row, col) => {
            const week = people[row].weeks[col];
            return { value: week.planned, colour: colour(week), tip: `${people[row].name}, week of ${r.capacity.weeks[col]}: ${week.planned} task-days planned, ${week.available} days available` };
          }}
        />
      </Panel>
      <Panel title="Allocation by person and week" note="Planned task-days, then available days.">
        <Table
          head={["Person", ...r.capacity.weeks.map((w) => `Week of ${w}`)]}
          empty="Nothing is planned in the next four weeks."
          rows={people.map((p) => [p.name, ...p.weeks.map((w, i) => (
            <span key={i} className="inline-block min-w-20 rounded-md px-2 py-1 text-center font-semibold text-slate-900"
              style={{ background: w.planned > w.available ? "rgba(239,68,68,0.45)" : w.planned ? `rgba(16,185,129,${0.15 + 0.4 * (w.planned / (w.available || 1))})` : "transparent" }}>
              {w.planned} of {w.available}
            </span>
          ))])}
        />
      </Panel>
      {departments.length > 0 && (
        <Panel title="Shortfall by department" note="Planned against available over the four weeks.">
          <Columns label="Planned and available days by department" data={departments} series={[{ key: "planned", name: "Planned", colour: COLOURS.amber }, { key: "available", name: "Available", colour: COLOURS.blue }]} />
        </Panel>
      )}
    </>
  );
}

export function Decisions({ r, save }: Props) {
  return (
    <Panel title="Decision log" note="Record a decision, who carries it out and by when.">
      <SaveForm save={save} action="addDecision" label="Add decision">
        <label className="min-w-[220px] flex-1 text-sm text-slate-600">Decision<input name="title" required maxLength={200} className={`${field} mt-1 block w-full`} /></label>
        <Who r={r} />
        <label className="text-sm text-slate-600">By<input type="date" name="due" className={`${field} mt-1 block`} /></label>
      </SaveForm>
      <div className="mt-4">
        <Table
          head={["Decision", "Owner", "By", "Status"]}
          empty="No decisions recorded."
          rows={r.decisions.map((d) => [d.title, d.owner || "–", d.due ?? "–", (
            <label key="d" className="flex items-center gap-2">
              <input type="checkbox" checked={d.done} onChange={(e) => void save({ action: "decisionDone", id: d.id, done: e.target.checked })} />
              {d.done ? "Done" : "Open"}
            </label>
          )])}
        />
      </div>
    </Panel>
  );
}

export function Meetings({ r, save }: Props) {
  return (
    <>
      <Panel title="New meeting">
        <SaveForm save={save} action="addMeeting" label="Save meeting">
          <label className="min-w-[220px] flex-1 text-sm text-slate-600">Title<input name="title" required maxLength={200} className={`${field} mt-1 block w-full`} /></label>
          <label className="text-sm text-slate-600">Date<input type="date" name="day" required defaultValue={r.today} className={`${field} mt-1 block`} /></label>
          <label className="w-full text-sm text-slate-600">Notes and decisions<textarea name="notes" rows={4} maxLength={5000} className={`${field} mt-1 block w-full py-2`} /></label>
        </SaveForm>
      </Panel>
      {r.meetings.length === 0 && <p className="text-sm text-slate-500">No meetings yet.</p>}
      {r.meetings.slice(0, 20).map((meeting) => (
        <Panel key={meeting.id} title={`${meeting.title}, ${meeting.held_on}`}>
          {meeting.notes && <p className="mb-4 whitespace-pre-wrap text-sm text-slate-700">{meeting.notes}</p>}
          <SaveForm save={save} action="addAction" extra={{ meetingId: meeting.id }} label="Add action">
            <label className="min-w-[200px] flex-1 text-sm text-slate-600">Action item<input name="title" required maxLength={200} className={`${field} mt-1 block w-full`} /></label>
            <Who r={r} />
            <label className="text-sm text-slate-600">By<input type="date" name="due" className={`${field} mt-1 block`} /></label>
          </SaveForm>
          <ul className="mt-3 space-y-2">
            {meeting.actions.map((action) => (
              <li key={action.id}>
                <label className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={action.done} onChange={(e) => void save({ action: "actionDone", id: action.id, done: e.target.checked })} />
                  <span className={action.done ? "line-through" : ""}>{action.title}</span>
                  {action.owner && <Chip tone="blue">{action.owner}</Chip>}
                  {action.due && <Chip tone={!action.done && action.due < r.today ? "red" : "grey"}>{action.due}</Chip>}
                </label>
              </li>
            ))}
          </ul>
        </Panel>
      ))}
    </>
  );
}

// Who is told, by how long something has waited.
export const escalation = (days: number) => (days >= 14 ? "CEO" : days >= 7 ? "Manager" : days >= 3 ? "Project lead" : "Not yet");

export function RaiseBlocker({ r, save }: Props) {
  const [error, setError] = useState("");
  return (
    <Panel title="Raise a blocker" note="It also appears on the task as a pending input. Escalation: 3 days to the project lead, 7 to the manager, 14 to the CEO.">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = Object.fromEntries(new FormData(form));
          const task = r.openTasks.find((t) => t.label === values.task);
          if (!task) return setError("Choose a task from the list.");
          setError("");
          void save({ action: "raiseBlocker", taskId: task.taskId, title: values.title, due: values.due }).then(() => form.reset());
        }}
      >
        <label className="min-w-[220px] flex-1 text-sm text-slate-600">Task<input name="task" required list="open-tasks" placeholder="Start typing a task name" className={`${field} mt-1 block w-full`} /></label>
        <datalist id="open-tasks">{r.openTasks.map((t) => <option key={t.taskId} value={t.label} />)}</datalist>
        <label className="min-w-[220px] flex-1 text-sm text-slate-600">Waiting for<input name="title" required maxLength={200} className={`${field} mt-1 block w-full`} /></label>
        <label className="text-sm text-slate-600">Needed by<input type="date" name="due" className={`${field} mt-1 block`} /></label>
        <button type="submit" className={button}>Raise</button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </Panel>
  );
}

const KIND = {
  "Past due": { tone: "red", colour: COLOURS.red, action: "Agree a new date with the client and list what is left." },
  "Forecast late": { tone: "red", colour: "#f97316", action: "Add people or move work so the finish comes before the due date." },
  "Stalled": { tone: "amber", colour: COLOURS.amber, action: "Ask the owner what is stopping the work." },
  "Behind plan": { tone: "violet", colour: COLOURS.violet, action: "Review the open tasks and re-order them this week." },
} as const;
type Kind = keyof typeof KIND;

export function Forecasts({ r, save }: Props) {
  const [shown, setShown] = useState<Kind | "All">("All");
  const [made, setMade] = useState<string[]>([]);
  const alerts = r.projects.flatMap((p) => {
    const list: { kind: Kind; text: string; sure: number; evidence: string }[] = [];
    const evidence = `${p.open} tasks open, ${p.late} overdue, ${p.recent} finished in the last four weeks.`;
    const sure = p.recent >= 10 ? 90 : p.recent >= 4 ? 65 : 40;
    if (p.open && p.due && p.due < r.today) list.push({ kind: "Past due", text: `Past its due date of ${p.due} with ${p.open} tasks open`, sure: 100, evidence });
    else if (p.open && p.due && p.finish && p.finish > p.due) list.push({ kind: "Forecast late", text: `Forecast to finish ${p.finish}, after the due date of ${p.due}`, sure, evidence });
    if (p.open && !p.recent) list.push({ kind: "Stalled", text: "Nothing finished in the last four weeks", sure: 100, evidence });
    if (p.variance !== null && p.variance < -10) list.push({ kind: "Behind plan", text: `${-p.variance} points behind where the calendar says it should be`, sure: 100, evidence });
    return list.map((a) => ({ ...a, project: p.name, key: `${p.id}-${a.kind}` }));
  });
  const kinds = Object.keys(KIND) as Kind[];
  const last = r.flow.at(-1)?.done ?? 0;
  const average = (last - (r.flow.at(-5)?.done ?? last)) / 4;
  return (
    <>
      <Stats
        items={[
          { label: "Projects at risk", value: new Set(alerts.filter((a) => KIND[a.kind].tone === "red").map((a) => a.project)).size, tone: "red" },
          { label: "Warnings", value: alerts.length, tone: "amber" },
          { label: "Finished per week", value: Math.round(average * 10) / 10, tone: "green", note: "Average of the last four weeks" },
          { label: "Open tasks", value: r.openTasks.length, tone: "blue" },
        ]}
      />
      <Panel title="Warnings by kind">
        <Donut label="Warnings by kind" data={kinds.map((k) => ({ name: k, value: alerts.filter((a) => a.kind === k).length, colour: KIND[k].colour }))} />
      </Panel>
      <div className="flex flex-wrap gap-2">
        {(["All", ...kinds] as const).map((k) => (
          <button key={k} type="button" aria-pressed={shown === k} onClick={() => setShown(k)}
            className={`min-h-9 rounded-full border px-3 text-sm font-semibold ${shown === k ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>
            {k} {k === "All" ? alerts.length : alerts.filter((a) => a.kind === k).length}
          </button>
        ))}
      </div>
      {alerts.length === 0 && <p className="text-sm text-slate-500">No warnings.</p>}
      <div className="grid gap-4 xl:grid-cols-2">
        {alerts.filter((a) => shown === "All" || a.kind === shown).slice(0, 40).map((a) => (
          <section key={a.key} className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">{a.project}</h2>
              <Chip tone={KIND[a.kind].tone}>{a.kind}</Chip>
            </div>
            <p className="mt-1 text-sm text-slate-700">{a.text}.</p>
            {a.kind === "Forecast late" && <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              <span>Confidence</span>
              <span aria-hidden="true" className="h-2 flex-1 rounded-full bg-slate-100"><span className="block h-full rounded-full" style={{ width: `${a.sure}%`, background: KIND[a.kind].colour }} /></span>
              <span className="tabular-nums">{a.sure}%</span>
            </div>}
            <p className="mt-2 text-xs text-slate-500">{a.evidence}</p>
            <p className="mt-2 text-sm text-slate-700">{KIND[a.kind].action}</p>
            <button type="button" disabled={made.includes(a.key)} className="mt-3 text-sm font-semibold text-emerald-700 disabled:text-slate-500"
              onClick={() => void save({ action: "addDecision", title: `${a.project}: ${KIND[a.kind].action}`.slice(0, 200), userId: "", due: "" }).then(() => setMade((m) => [...m, a.key]))}>
              {made.includes(a.key) ? "Added to the decision log" : "Create action"}
            </button>
          </section>
        ))}
      </div>
    </>
  );
}

/** One person's figure as a bar, with marks for the middle and best of their department. */
function PeerBar({ label, value, median, best }: { label: string; value: number; median: number; best: number }) {
  const at = (n: number) => `${Math.min(100, Math.max(0, n))}%`;
  return (
    <li className="grid grid-cols-[110px_minmax(0,1fr)_44px] items-center gap-3 text-sm">
      <span className="text-slate-600">{label}</span>
      <span role="img" aria-label={`${label}: ${value}, middle ${median}, best ${best}`} className="relative h-4 rounded-full bg-slate-100">
        <span className="block h-full rounded-full" style={{ width: at(value), background: COLOURS.blue }} />
        <span className="absolute -top-1 h-6 w-0.5" style={{ left: at(median), background: COLOURS.grey }} />
        <span className="absolute -top-1 h-6 w-0.5" style={{ left: at(best), background: COLOURS.green }} />
      </span>
      <span className="text-right font-semibold tabular-nums text-slate-900">{value}</span>
    </li>
  );
}

const PROJECT_MEASURES = [
  { key: "actual", label: "Done %", colour: COLOURS.green },
  { key: "open", label: "Open tasks", colour: COLOURS.blue },
  { key: "late", label: "Overdue tasks", colour: COLOURS.red },
  { key: "hours", label: "Hours tracked", colour: COLOURS.violet },
] as const;

export function ProjectComparison({ r }: { r: Report }) {
  const [measure, setMeasure] = useState<(typeof PROJECT_MEASURES)[number]["key"]>("actual");
  const chosen = PROJECT_MEASURES.find((m) => m.key === measure)!;
  const data = r.projects.map((p) => ({ name: p.name, value: p[measure] ?? 0 })).sort((a, b) => b.value - a.value).slice(0, 15);
  return (
    <Panel title="Project comparison">
      <select aria-label="Compare projects by" value={measure} onChange={(e) => setMeasure(e.target.value as typeof measure)} className={`${field} mb-3`}>
        {PROJECT_MEASURES.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
      </select>
      <Across label={`Projects by ${chosen.label}`} data={data} series={[{ key: "value", name: chosen.label, colour: chosen.colour }]} />
    </Panel>
  );
}

const WEIGHTS = [
  { key: "onTime", label: "On-time finishing", start: 40 },
  { key: "firstTime", label: "Approved first time", start: 35 },
  { key: "volume", label: "Volume", start: 25 },
] as const;

export function Benchmarks({ r }: Props) {
  const [weights, setWeights] = useState<Record<string, number>>(() => Object.fromEntries(WEIGHTS.map((w) => [w.key, w.start])));
  const [chosen, setChosen] = useState("");
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  const rows = r.people.map((p) => {
    const most = Math.max(1, ...r.people.filter((o) => o.department === p.department).map((o) => o.done));
    const volume = Math.round((p.done / most) * 100);
    const score = p.done < 3 || p.onTime === null ? null
      : Math.round((p.onTime * weights.onTime + (p.firstTime ?? 0) * weights.firstTime + volume * weights.volume) / total);
    return { ...p, volume, score };
  }).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const person = rows.find((p) => p.id === chosen) ?? rows[0];
  if (!person) return <p className="text-sm text-slate-500">No activity in this period.</p>;

  const peers = rows.filter((p) => p.department === person.department);
  const mean = (pick: (p: (typeof rows)[number]) => number) => Math.round(peers.reduce((s, p) => s + pick(p), 0) / peers.length);
  const measures = [
    { name: "On time", pick: (p: (typeof rows)[number]) => p.onTime ?? 0 },
    { name: "First time", pick: (p: (typeof rows)[number]) => p.firstTime ?? 0 },
    { name: "Volume", pick: (p: (typeof rows)[number]) => p.volume },
    { name: "Not overdue", pick: (p: (typeof rows)[number]) => (p.open ? Math.round(((p.open - p.overdue) / p.open) * 100) : 100) },
  ];
  const weekly = r.trendWeeks.map((week, i) => ({
    week,
    person: r.trends[person.id]?.[i] ?? 0,
    peers: Math.round((peers.reduce((s, p) => s + (r.trends[p.id]?.[i] ?? 0), 0) / peers.length) * 10) / 10,
  }));

  return (
    <>
      <Panel title="How the score is weighted" note="Try other weights to see how the ranking moves. This changes this screen only.">
        <div className="grid gap-4 sm:grid-cols-3">
          {WEIGHTS.map((w) => (
            <label key={w.key} className="text-sm text-slate-600">{w.label}: {Math.round((weights[w.key] / total) * 100)}%
              <input type="range" min={0} max={100} step={5} value={weights[w.key]} onChange={(e) => setWeights({ ...weights, [w.key]: Number(e.target.value) })} className="mt-1 block w-full" />
            </label>
          ))}
        </div>
      </Panel>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Against peers" note={`Compared with the ${peers.length} ${peers.length === 1 ? "person" : "people"} in ${person.department}.`}>
          <select aria-label="Person" value={person.id} onChange={(e) => setChosen(e.target.value)} className={`${field} mb-2 max-w-full`}>
            {rows.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <Shape
            label={`${person.name} against their department average`}
            data={measures.map((m) => ({ name: m.name, person: m.pick(person), peers: mean(m.pick) }))}
            series={[{ key: "peers", name: "Department average", colour: COLOURS.grey }, { key: "person", name: person.name, colour: COLOURS.blue }]}
          />
        </Panel>
        <Panel title="Tasks finished, last 8 weeks">
          <Lines label={`Tasks finished each week by ${person.name} and peers`} data={weekly} series={[{ key: "person", name: person.name, colour: COLOURS.blue }, { key: "peers", name: "Department average", colour: COLOURS.grey }]} />
        </Panel>
      </div>
      <Panel title={`${person.name} against their department`} note="The bar is this person. The grey mark is the middle of the department, the green mark is the best.">
        <ul className="space-y-4">
          {measures.map((m) => {
            const values = peers.map(m.pick).sort((a, b) => a - b);
            return <PeerBar key={m.name} label={m.name} value={m.pick(person)} median={values[Math.floor(values.length / 2)]} best={values[values.length - 1]} />;
          })}
        </ul>
      </Panel>
      <ProjectComparison r={r} />
      <Panel title="Ranking in 3D" note="Height is the score. Grey has too few finished tasks to score.">
        <Towers
          rows={rows.slice(0, 16).map((p) => p.name)}
          cols={["Score"]}
          cell={(row) => ({ value: rows[row].score ?? 0, colour: scoreColour(rows[row].score), tip: `${rows[row].name}: ${rows[row].score === null ? "too few tasks to score" : `score ${rows[row].score}`}` })}
        />
      </Panel>
      <Panel title="Peer ranking">
        <Table
          head={["Rank", "Person", "Department", "Score", "Finished", "On time", "First time"]}
          empty="No activity in this period."
          rows={rows.map((p, i) => [i + 1, p.name, p.department, p.score === null ? "Too few" : <Heat key="s" value={p.score} max={100} colour={p.score >= 75 ? "16,185,129" : p.score >= 50 ? "245,158,11" : "239,68,68"} />, p.done, pct(p.onTime), pct(p.firstTime)])}
        />
      </Panel>
    </>
  );
}

const rupees = (hours: number, rate: number | null) => (rate === null ? "–" : `₹${Math.round(hours * rate).toLocaleString("en-IN")}`);

export function Unaccounted({ r }: { r: Report }) {
  const u = r.unaccounted;
  return (
    <Panel
      title="Unaccounted hours"
      note={`Paid hours with no task in progress. Each weekday counts ${u.paid} hours, looked for between ${u.start} and ${u.end}, less leave and holidays. Today is added after ${u.end}. Meetings and work on a task that was not moved to In Progress also show here.`}
    >
      <Stats
        items={[
          { label: "Paid hours", value: u.totals.paid, tone: "blue" },
          { label: "Accounted for", value: u.totals.accounted, tone: "green" },
          { label: "Unaccounted hours", value: u.totals.unaccounted, tone: "red" },
          { label: "Cost of unaccounted hours", value: rupees(u.totals.unaccounted, r.hourlyCost), tone: "amber", note: r.hourlyCost === null ? "Add the hourly cost in Setup" : `At ₹${r.hourlyCost.toLocaleString("en-IN")} an hour` },
        ]}
      />
      <div className="mt-4">
        <Table
          head={["Person", "Working days", "Paid hours", "Accounted for", "Unaccounted", "Cost"]}
          empty="Nobody on the team has used a task timer in the last 30 days."
          rows={u.people.map((p) => [p.name, p.days, p.paid, p.accounted, p.unaccounted, rupees(p.unaccounted, r.hourlyCost)])}
        />
      </div>
      {u.notTracking.length > 0 && (
        <p className="mt-3 text-sm text-slate-500">Not counted, no task timer in the last 30 days: {u.notTracking.join(", ")}.</p>
      )}
    </Panel>
  );
}
