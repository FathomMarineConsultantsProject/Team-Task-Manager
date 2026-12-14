"use client";

// The colourful panels from the CEO's design, screen by screen. Every figure comes from the report.
import { useState } from "react";
import type { Report } from "@/lib/performance";
import { getWorkflowStatusLabel } from "@/lib/taskReportingStage";
import { normalizeStatus } from "@/lib/statusConfig";
import { Chip, Panel, Stats, Table } from "./ui";
import { Across, COLOURS, Columns, Donut, PALETTE, Waterfall } from "./charts";

type Props = { r: Report };

const stage = (status: string) => getWorkflowStatusLabel(normalizeStatus(status));
const round = (n: number) => Math.round(n * 10) / 10;
const HEALTH: Record<string, string> = { Green: COLOURS.green, Amber: COLOURS.amber, Red: COLOURS.red };
const STAGE: Record<string, string> = { todo: COLOURS.grey, in_progress: COLOURS.amber, draft_review: "#14b8a6", in_review: COLOURS.violet, done: COLOURS.green };
const scoreColour = (score: number) => (score >= 75 ? COLOURS.green : score >= 50 ? COLOURS.amber : COLOURS.red);
const Two = ({ children }: { children: React.ReactNode }) => <div className="grid gap-4 xl:grid-cols-2">{children}</div>;

/** A coloured square whose strength follows the figure. */
export const Heat = ({ value, max, colour = "59,130,246" }: { value: number; max: number; colour?: string }) => (
  <span
    className="inline-block min-w-12 rounded-md px-2 py-1 text-center font-semibold text-slate-900"
    style={{ background: value ? `rgba(${colour},${0.15 + 0.5 * Math.min(1, value / (max || 1))})` : "transparent" }}
  >
    {value || "–"}
  </span>
);

/** The biggest few, with the rest added together. */
function slices(rows: { name: string; value: number }[]) {
  const sorted = rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  const top = sorted.slice(0, 7);
  const rest = round(sorted.slice(7).reduce((sum, r) => sum + r.value, 0));
  return [...top, ...(rest ? [{ name: "Everything else", value: rest }] : [])].map((r, i) => ({ ...r, colour: PALETTE[i % PALETTE.length] }));
}

/** Tracked hours split into useful work, redoing and running over estimate. */
function hourSplit(r: Report) {
  // Redoing is capped at the lost hours, so the three parts always add up to the hours tracked.
  const redo = Math.min(r.totals.reworkHours, r.totals.lostHours);
  const over = round(r.totals.lostHours - redo);
  return [
    { name: "Useful work", value: round(Math.max(0, r.totals.hours - r.totals.lostHours)), colour: COLOURS.green },
    { name: "Redoing after a send-back", value: redo, colour: COLOURS.amber },
    { name: "Over the estimate", value: over, colour: COLOURS.red },
  ];
}

export function CommandVisuals({ r }: Props) {
  const top = [...r.projects].sort((a, b) => b.total - a.total).slice(0, 12);
  const [last, before] = [r.flow.at(-1), r.flow.at(-2)];
  const rows = last && before ? ([["Finished", "done", true], ["In review", "review", false], ["In progress", "inProgress", null], ["To do", "todo", false]] as const).map(([name, key, moreIsGood]) => {
    const difference = last[key] - before[key];
    const tone = !difference || moreIsGood === null ? "grey" : difference > 0 === moreIsGood ? "green" : "red";
    return [name, before[key], last[key], <Chip key="c" tone={tone}>{difference > 0 ? "+" : ""}{difference}</Chip>];
  }) : [];
  return (
    <>
      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Project health">
          <Donut label="Projects by health" data={["Green", "Amber", "Red"].map((name) => ({ name, value: r.projects.filter((p) => p.health === name).length, colour: HEALTH[name] }))} />
        </Panel>
        <Panel title="Where all tasks stand">
          <Donut label="Tasks by stage" data={r.byStatus.map((s) => ({ name: stage(s.key), value: s.count, colour: STAGE[s.key] }))} />
        </Panel>
        <Panel title="Where the hours went">
          <Donut label="Tracked hours by how they were used" unit="h" data={hourSplit(r)} />
        </Panel>
      </div>
      <Panel title="Planned against actual progress" note="The twelve largest projects. Planned is the share of the project's time that has passed.">
        <Across
          label="Planned and actual progress for each project, as percentages"
          data={top.map((p) => ({ name: p.name, planned: p.expected ?? 0, actual: p.actual ?? 0 }))}
          series={[{ key: "planned", name: "Planned %", colour: COLOURS.grey }, { key: "actual", name: "Actual %", colour: COLOURS.blue }]}
        />
      </Panel>
      <Panel title="Week on week" note="Where tasks stood at the end of last week and now.">
        <Table head={["Stage", "Last week", "This week", "Change"]} empty="Not enough history yet." rows={rows} />
      </Panel>
    </>
  );
}

export function TeamVisuals({ r }: Props) {
  const scored = r.people.filter((p) => p.score !== null).sort((a, b) => b.score! - a.score!);
  const departments = [...new Set(r.people.map((p) => p.department))].map((name) => {
    const list = r.people.filter((p) => p.department === name);
    const mean = (pick: (p: (typeof list)[number]) => number | null) => {
      const values = list.map(pick).filter((v): v is number => v !== null);
      return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : 0;
    };
    return { name, onTime: mean((p) => p.onTime), firstTime: mean((p) => p.firstTime), score: mean((p) => p.score) };
  }).filter((d) => d.onTime || d.firstTime || d.score);
  const load = r.people.filter((p) => p.open || p.done).sort((a, b) => b.open + b.done - (a.open + a.done)).slice(0, 15);
  const timing = r.people.filter((p) => p.early + p.onDay + p.finishedLate).sort((a, b) => b.early - a.early).slice(0, 15);
  return (
    <>
      <Two>
        <Panel title="Scores" note="Green is 75 and over, amber 50 to 74, red under 50.">
          <Across label="Score for each person" colourKey="colour" series={[{ key: "score", name: "Score", colour: COLOURS.blue }]} data={scored.map((p) => ({ name: p.name, score: p.score, colour: scoreColour(p.score!) }))} />
        </Panel>
        <Panel title="Department comparison">
          <Across
            label="On-time, first-time approval and score by department"
            data={departments}
            series={[{ key: "onTime", name: "On time %", colour: COLOURS.blue }, { key: "firstTime", name: "First time %", colour: COLOURS.green }, { key: "score", name: "Score", colour: COLOURS.violet }]}
          />
        </Panel>
      </Two>
      <Two>
        <Panel title="Team workload">
          <Across
            stacked
            label="Finished, open and overdue tasks for each person"
            data={load.map((p) => ({ name: p.name, done: p.done, active: p.open - p.overdue, overdue: p.overdue }))}
            series={[{ key: "done", name: "Finished", colour: COLOURS.green }, { key: "active", name: "Open", colour: COLOURS.blue }, { key: "overdue", name: "Overdue", colour: COLOURS.red }]}
          />
        </Panel>
        <Panel title="Early, on the day or late" note="Finished tasks that had a due date.">
          <Across
            stacked
            label="Tasks finished early, on the due date or late, for each person"
            data={timing.map((p) => ({ name: p.name, early: p.early, onDay: p.onDay, late: p.finishedLate }))}
            series={[{ key: "early", name: "Early", colour: COLOURS.green }, { key: "onDay", name: "On the day", colour: COLOURS.blue }, { key: "late", name: "Late", colour: COLOURS.amber }]}
          />
        </Panel>
      </Two>
    </>
  );
}

const rupees = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

export function EarnedValue({ r }: Props) {
  const usable = r.finances.filter((p) => p.budget && p.done !== null);
  const [chosen, setChosen] = useState("");
  const project = usable.find((p) => p.id === chosen) ?? usable[0];
  if (!project) {
    return (
      <Panel title="Earned value and profit bridge">
        <p className="text-sm text-slate-500">Type budget hours and a contract value for a project in the finances table below to see these.</p>
      </Panel>
    );
  }
  const planned = r.projects.find((p) => p.id === project.id)?.expected ?? null;
  const budget = project.budget!;
  const earned = (budget * project.done!) / 100;
  const spi = planned ? round((earned / ((budget * planned) / 100)) * 10) / 10 : null;
  const cpi = project.hours ? Math.round((earned / project.hours) * 100) / 100 : null;
  const atCompletion = cpi ? budget / cpi : null;
  const tone = (value: number | null) => (value === null ? "grey" : value >= 1 ? "green" : value >= 0.8 ? "amber" : "red") as "grey" | "green" | "amber" | "red";
  const money = r.hourlyCost !== null && project.contract !== null;
  return (
    <>
      <Panel title="Earned value" note="Above 1.00 is ahead, below 1.00 is behind.">
        <select aria-label="Project for earned value" value={project.id} onChange={(e) => setChosen(e.target.value)} className="mb-3 min-h-9 max-w-full rounded-lg border border-slate-200 px-2 text-sm text-slate-900">
          {usable.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <Stats
          items={[
            { label: "Schedule index", value: spi ?? "–", tone: tone(spi), note: "Earned ÷ planned hours" },
            { label: "Cost index", value: cpi ?? "–", tone: tone(cpi), note: "Earned ÷ actual hours" },
            { label: "Hours at completion", value: atCompletion ? Math.round(atCompletion) : "–", tone: "violet", note: `Budget ${budget}` },
            { label: "Earned hours", value: round(earned), tone: "blue", note: `${project.done}% done` },
          ]}
        />
      </Panel>
      <Panel title="Profit bridge" note="From the contract value to the forecast gross profit.">
        {money ? (
          <Waterfall
            label={`Contract value to forecast profit for ${project.name}`}
            steps={[
              { name: "Contract", value: project.contract!, total: true },
              { name: "Planned cost", value: -budget * r.hourlyCost! },
              { name: "Planned profit", value: project.contract! - budget * r.hourlyCost!, total: true },
              { name: atCompletion && atCompletion > budget ? "Overrun" : "Saving", value: atCompletion ? (budget - atCompletion) * r.hourlyCost! : 0 },
              { name: "Forecast profit", value: project.contract! - (atCompletion ?? budget) * r.hourlyCost!, total: true },
            ]}
          />
        ) : (
          <p className="text-sm text-slate-500">
            {r.hourlyCost === null ? "Set the hourly cost in Setup" : `Type a contract value for ${project.name} below`} to see the profit bridge{r.hourlyCost !== null && ` at ${rupees(r.hourlyCost)} an hour`}.
          </p>
        )}
      </Panel>
    </>
  );
}

export function HoursVisuals({ r }: Props) {
  const perDay = r.timesheet.days.map((day, i) => ({ name: day, hours: round(r.timesheet.people.reduce((sum, p) => sum + p.hours[i], 0)) }));
  const most = Math.max(0, ...r.timesheet.people.flatMap((p) => p.hours));
  return (
    <>
      <Two>
        <Panel title="How the hours were used">
          <Donut label="Tracked hours by how they were used" unit="h" data={hourSplit(r)} />
        </Panel>
        <Panel title="Hours by project">
          <Donut label="Share of tracked hours by project" unit="h" data={slices(r.projects.map((p) => ({ name: p.name, value: p.hours })))} />
        </Panel>
      </Two>
      <Two>
        <Panel title="Earned against actual hours" note="Finished tasks that have an estimate. Add estimates in Setup.">
          <Across label="Earned and actual hours by department" data={r.departmentHours} series={[{ key: "earned", name: "Earned", colour: COLOURS.green }, { key: "actual", name: "Actual", colour: COLOURS.amber }]} />
        </Panel>
        <Panel title="Hours tracked each day">
          <Columns label="Hours tracked on each of the last seven days" data={perDay} series={[{ key: "hours", name: "Hours", colour: COLOURS.violet }]} />
        </Panel>
      </Two>
      <Panel title="Timesheet, last 7 days" note="Hours from task timers. Darker is more.">
        <Table
          head={["Person", ...r.timesheet.days, "Total"]}
          empty="No tracked time in the last seven days."
          rows={r.timesheet.people.map((p) => [p.name, ...p.hours.map((h, i) => <Heat key={i} value={h} max={most} />), round(p.hours.reduce((a, b) => a + b, 0))])}
        />
      </Panel>
    </>
  );
}

export function QualityVisuals({ r }: Props) {
  const count = (pick: (row: Report["rework"][number]) => string) => {
    const counts = new Map<string, number>();
    for (const row of r.rework) counts.set(pick(row), (counts.get(pick(row)) ?? 0) + 1);
    return [...counts].map(([name, value]) => ({ name, value }));
  };
  if (!r.rework.length) return null;
  return (
    <Two>
      <Panel title="Sent back by project">
        <Donut label="Tasks sent back, by project" data={slices(count((row) => row.project))} />
      </Panel>
      <Panel title="Stage it was sent back from">
        <Donut label="Tasks sent back, by the stage they were in" data={slices(count((row) => stage(row.from)))} />
      </Panel>
    </Two>
  );
}

const AGES = [
  { name: "0 to 2 days", from: 0, to: 2, told: "Not yet", colour: COLOURS.grey },
  { name: "3 to 6 days", from: 3, to: 6, told: "Project lead", colour: COLOURS.amber },
  { name: "7 to 13 days", from: 7, to: 13, told: "Manager", colour: "#f97316" },
  { name: "14 days or more", from: 14, to: Infinity, told: "CEO", colour: COLOURS.red },
];

export function BlockerVisuals({ r }: Props) {
  const perProject = new Map<string, number>();
  for (const task of r.late) perProject.set(task.project, (perProject.get(task.project) ?? 0) + 1);
  return (
    <>
      <Two>
        <Panel title="Escalation by age">
          <Donut label="Open blockers by how long they have waited" data={AGES.map((a) => ({ name: `${a.name}: ${a.told}`, value: r.blockers.filter((b) => b.days >= a.from && b.days <= a.to).length, colour: a.colour }))} />
        </Panel>
        <Panel title="Overdue tasks by project">
          <Across label="Overdue tasks in each project" series={[{ key: "late", name: "Overdue", colour: COLOURS.red }]} data={[...perProject].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, late]) => ({ name, late }))} />
        </Panel>
      </Two>
      <Panel title="Longest overdue">
        <Across label="Days late for the ten longest overdue tasks" series={[{ key: "days", name: "Days late", colour: COLOURS.amber }]} data={r.late.slice(0, 10).map((t) => ({ name: t.title, days: t.days }))} />
      </Panel>
    </>
  );
}

export function WorkflowVisuals({ r }: Props) {
  const total = r.stages.reduce((sum, s) => sum + s.days, 0);
  const active = r.stages.filter((s) => s.key === "in_progress").reduce((sum, s) => sum + s.days, 0);
  return (
    <Two>
      <Panel title="Where the time goes" note="Average days in each stage.">
        <Donut label="Average days spent in each stage" unit="d" data={r.stages.map((s) => ({ name: stage(s.key), value: s.days, colour: STAGE[s.key] }))} />
      </Panel>
      <Panel title="Active against waiting">
        <Donut
          label="Share of time actively worked against waiting"
          unit="d"
          data={[{ name: "In progress", value: round(active), colour: COLOURS.green }, { name: "Waiting in another stage", value: round(total - active), colour: COLOURS.red }]}
        />
      </Panel>
    </Two>
  );
}
