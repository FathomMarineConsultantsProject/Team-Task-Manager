"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Report } from "@/lib/performance";
import { getWorkflowStatusLabel } from "@/lib/taskReportingStage";
import { normalizeStatus } from "@/lib/statusConfig";
import { REWORK_REASONS } from "@/lib/reworkReasons";
import { Bars, Chip, Panel, Stats, Table, type Tone } from "./ui";
import { COLOURS, Columns, Donut, PALETTE, Pareto } from "./charts";
import {
  Benchmarks, CapacityCharts, Decisions, escalation, Finances, FlowChart, Forecasts, Meetings, ProjectCharts, RaiseBlocker, TeamCharts,
} from "./extra";
import { BlockerVisuals, CommandVisuals, EarnedValue, HoursVisuals, QualityVisuals, TeamVisuals, WorkflowVisuals } from "./visuals";

export type Save = (body: Record<string, unknown>) => Promise<void>;
type Props = { r: Report; save: Save };

const HEALTH: Record<string, Tone> = { Green: "green", Amber: "amber", Red: "red" };
const STAGE_TONE: Record<string, Tone> = { todo: "grey", in_progress: "amber", draft_review: "teal", in_review: "violet", done: "green" };
const CYCLE: Tone[] = ["blue", "violet", "teal", "amber", "pink", "green"];

const stage = (status: string) => getWorkflowStatusLabel(normalizeStatus(status));
const pct = (value: number | null) => (value === null ? "–" : `${value}%`);
const money = (hours: number, rate: number | null) => (rate === null ? "–" : `₹${Math.round(hours * rate).toLocaleString("en-IN")}`);
const net = (hours: number, rate: number | null) => (rate === null ? "–" : `${hours < 0 ? "-" : "+"}${money(Math.abs(hours), rate)}`);
const taskLink = (t: { projectId: string; title: string }) => (
  <Link href={`/project/${t.projectId}/board`} className="font-medium text-slate-900 underline-offset-2 hover:underline">{t.title}</Link>
);
const field = "min-h-9 rounded-lg border border-slate-200 px-2 text-sm text-slate-900";
const button = "min-h-9 rounded-lg bg-slate-900 px-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50";

const matches = (text: string, ...values: string[]) => values.join(" ").toLowerCase().includes(text.trim().toLowerCase());
const PersonSearch = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
  <input type="search" aria-label="Search people" placeholder="Search name or role" value={value} onChange={(e) => onChange(e.target.value)} className={`${field} w-64 max-w-full`} />
);

function Today({ r }: Props) {
  const [search, setSearch] = useState("");
  const active = r.people.filter((p) => p.today.finished.length || p.today.moved || p.today.updates || p.today.working.length || p.today.inReview.length || p.today.checklist);
  const moved = active.filter((p) => p.today.finished.length || p.today.moved || p.today.updates);
  const quiet = r.people.filter((p) => p.open && !moved.includes(p));
  return (
    <>
      <Stats
        items={[
          { label: "Finished today", value: r.people.reduce((n, p) => n + p.today.finished.length, 0), tone: "green" },
          { label: "People with activity", value: moved.length, tone: "blue" },
          { label: "No activity yet", value: quiet.length, tone: "amber", note: "Have open tasks" },
          { label: "Hours tracked today", value: r.totals.hours, tone: "violet" },
        ]}
      />
      <PersonSearch value={search} onChange={setSearch} />
      <Panel title="What each person has done today">
        <Table
          search={false}
          head={["Person", "Finished", "Working on", "In review", "Status changes", "Updates", "Hours", "Checklist"]}
          empty="No activity yet today."
          rows={active
            .filter((p) => matches(search, p.name, p.department))
            .sort((a, b) => b.today.finished.length - a.today.finished.length || b.today.moved - a.today.moved)
            .map((p) => [
              <span key="n" className="font-semibold text-slate-900">{p.name}</span>,
              p.today.finished.length ? p.today.finished.join(", ") : "–",
              p.today.working.length ? `${p.today.working.slice(0, 3).join(", ")}${p.today.working.length > 3 ? ` +${p.today.working.length - 3}` : ""}` : "–",
              p.today.inReview.length ? `${p.today.inReview.slice(0, 3).join(", ")}${p.today.inReview.length > 3 ? ` +${p.today.inReview.length - 3}` : ""}` : "–",
              p.today.moved,
              p.today.updates,
              p.hours,
              p.today.checklist ?? "–",
            ])}
        />
      </Panel>
      <Panel title="No activity yet today" note="No finished task, status change or update.">
        <div className="flex flex-wrap gap-2">
          {quiet.length ? quiet.map((p) => <Chip key={p.id} tone="amber">{p.name}, {p.open} open</Chip>) : <span className="text-sm text-slate-500">Everyone with open tasks has posted something.</span>}
        </div>
      </Panel>
    </>
  );
}

/** "4 more than the period before" */
const change = (now: number | null, before: number | null | undefined, unit = "") =>
  now === null || before === null || before === undefined ? undefined
    : now === before ? "Same as the period before"
      : `${Math.abs(now - before)}${unit} ${now > before ? "more" : "less"} than the period before`;

function Command({ r, save }: Props) {
  const t = r.totals;
  const needed = [
    ...r.waiting.slice(0, 8).map((w) => [`Review ${w.title}`, w.project, `Waiting ${w.days} days`]),
    ...r.projects.filter((p) => p.health === "Red").slice(0, 8).map((p) => [`Recovery plan for ${p.name}`, p.name, `${p.late} overdue`]),
    ...r.blockers.filter((b) => b.days >= 7).slice(0, 8).map((b) => [`Unblock ${b.title}`, b.project, `${b.waitingFor}, ${b.days} days`]),
  ];
  const targets = [
    { label: "Finished on time", actual: t.onTime, target: 90, ok: (t.onTime ?? 0) >= 90 },
    { label: "Rework rate", actual: t.reworkRate, target: 5, ok: (t.reworkRate ?? 0) <= 5 },
    { label: "Efficiency", actual: t.efficiency, target: 100, ok: (t.efficiency ?? 0) >= 100 },
  ];
  return (
    <>
      <Stats
        items={[
          { label: "Tasks finished", value: t.completed, tone: "green", note: change(t.completed, r.previous?.completed) },
          { label: "Finished on time", value: pct(t.onTime), tone: "blue", note: change(t.onTime, r.previous?.onTime, " points") },
          { label: "Overdue now", value: t.overdue, tone: "red" },
          { label: "Hours tracked", value: t.hours, tone: "violet" },
          { label: "Rework rate", value: pct(t.reworkRate), tone: "amber", note: "Finished tasks that were sent back" },
          { label: "Waiting on input", value: t.blockers, tone: "pink" },
          { label: "Cost of lost hours", value: money(t.lostHours + t.overdueHours, r.hourlyCost), tone: "red", note: r.hourlyCost === null ? "Add the hourly cost in Setup" : `${Math.round((t.lostHours + t.overdueHours) * 10) / 10} hours` },
          { label: "Efficiency", value: pct(t.efficiency), tone: "teal", note: t.estimatedTasks ? `${t.estimatedTasks} estimated tasks` : <>No estimates yet. Add them in <Link href="/performance/setup" className="font-semibold underline">Setup, Estimated hours</Link>.</> },
        ]}
      />
      <Panel title="Tasks finished per week">
        <Columns x="week" label="Tasks finished in each of the last eight weeks" data={r.weeks} series={[{ key: "done", name: "Finished", colour: COLOURS.blue }]} />
      </Panel>
      <CommandVisuals r={r} />
      <Panel title="Against targets">
        <Table head={["Measure", "Now", "Target", "Reading"]} empty=""
          rows={targets.map((m) => [m.label, pct(m.actual), pct(m.target), m.actual === null ? "No data" : <Chip key="r" tone={m.ok ? "green" : "red"}>{m.ok ? "On target" : "Off target"}</Chip>])} />
      </Panel>
      <Panel title="Needs your decision" note="Work waiting in review, projects in the red and blockers older than a week.">
        <Table head={["Decision", "Project", "Why"]} empty="Nothing is waiting on you." rows={needed} />
      </Panel>
      <FlowChart r={r} />
      <Decisions r={r} save={save} />
      <Panel title="Projects needing attention" note="Red and amber projects, most overdue first.">
        <Table
          head={["Project", "Health", "Done", "Overdue", "Forecast finish"]}
          empty="Every project is green."
          rows={r.projects.filter((p) => p.health !== "Green").sort((a, b) => b.late - a.late).map((p) => [
            p.name, <Chip key="h" tone={HEALTH[p.health]}>{p.health}</Chip>, pct(p.actual), p.late, p.finish ?? "–",
          ])}
        />
      </Panel>
    </>
  );
}

function Team({ r }: Props) {
  const [search, setSearch] = useState("");
  const people = [...r.people].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  const departments = [...new Set(people.map((p) => p.department))].map((name) => {
    const list = people.filter((p) => p.department === name);
    const scored = list.filter((p) => p.score !== null);
    return {
      name, people: list.length,
      done: list.reduce((n, p) => n + p.done, 0),
      overdue: list.reduce((n, p) => n + p.overdue, 0),
      hours: Math.round(list.reduce((n, p) => n + p.hours, 0) * 10) / 10,
      score: scored.length ? Math.round(scored.reduce((n, p) => n + p.score!, 0) / scored.length) : null,
    };
  }).sort((a, b) => b.done - a.done);
  return (
    <>
      <TeamVisuals r={r} />
      <TeamCharts r={r} />
      <PersonSearch value={search} onChange={setSearch} />
      <Panel
        title="Compared with peers"
        note="Score: on-time finishing 40% (tasks still overdue count as misses), approved first time 35%, volume against the busiest person in the same department 25%. Needs 5 finished tasks; with few tasks the score stays close to the team average."
      >
        <Table
          search={false}
          head={["Person", "Department", "Score", "Finished", "On time", "First time", "Sent back", "Overdue", "Hours", "Cost of lost hours"]}
          empty="No activity in this period."
          rows={people.filter((p) => matches(search, p.name, p.department)).map((p) => [
            <span key="n" className="font-semibold text-slate-900">{p.name}</span>,
            p.department,
            p.score === null ? <span className="text-slate-500">Too few</span> : <Chip tone={p.score >= 75 ? "green" : p.score >= 50 ? "amber" : "red"}>{p.score}</Chip>,
            p.done, pct(p.onTime), pct(p.firstTime), p.sentBack, p.overdue, p.hours, money(p.lostHours + p.overdueHours, r.hourlyCost),
          ])}
        />
      </Panel>
      <Panel title="Departments">
        <Table
          head={["Department", "People", "Average score", "Finished", "Overdue", "Hours"]}
          empty="No activity in this period."
          rows={departments.map((d) => [d.name, d.people, d.score ?? "–", d.done, d.overdue, d.hours])}
        />
      </Panel>
    </>
  );
}

function Projects({ r, save }: Props) {
  return (
    <>
    <ProjectCharts r={r} />
    <EarnedValue r={r} />
    <Panel
      title="Progress and forecast"
      note="Planned is the share of the project's time that has passed. The forecast uses the last four weeks of finished tasks."
    >
      <Table
        head={["Project", "Health", "Planned", "Done", "Difference", "Overdue", "Due", "Forecast finish", "Confidence", "Hours"]}
        empty="No open projects with tasks."
        rows={[...r.projects].sort((a, b) => b.late - a.late).map((p) => [
          <span key="n" className="font-medium text-slate-900">{p.name}</span>,
          <Chip key="h" tone={HEALTH[p.health]}>{p.health}</Chip>,
          pct(p.expected), pct(p.actual),
          p.variance === null ? "–" : <Chip key="v" tone={p.variance >= 0 ? "green" : "red"}>{p.variance > 0 ? "+" : ""}{p.variance}</Chip>,
          p.late, p.due ?? "–",
          p.open === 0 ? "Finished" : p.finish ? <span key="f" className={p.due && p.finish > p.due ? "font-semibold text-red-700" : ""}>{p.finish}</span> : "Nothing finished lately",
          p.finish ? `${p.confidence} (${p.recent} finished)` : "–",
          p.hours,
        ])}
      />
    </Panel>
    <Finances r={r} save={save} />
    </>
  );
}

function Hours({ r }: Props) {
  const people = r.people.filter((p) => p.hours).sort((a, b) => b.hours - a.hours);
  return (
    <>
      <Stats
        items={[
          { label: "Hours tracked", value: r.totals.hours, tone: "violet" },
          { label: "Hours spent redoing", value: r.totals.reworkHours, tone: "amber" },
          { label: "Lost hours", value: r.totals.lostHours, tone: "red", note: "After a send-back, plus time over estimate" },
          { label: "Overdue hours", value: r.totals.overdueHours, tone: "red", note: "Workdays spent with tasks past their due date" },
          { label: "Hours saved", value: r.totals.savedHours, tone: "teal", note: "Tasks finished before the due date" },
          { label: "Efficiency", value: pct(r.totals.efficiency), tone: "teal", note: r.totals.estimatedTasks ? `Estimated hours ÷ actual hours, ${r.totals.estimatedTasks} estimated tasks` : <>No estimates yet. Add them in <Link href="/performance/setup" className="font-semibold underline">Setup, Estimated hours</Link>.</> },
        ]}
      />
      <Panel title="Hours by person" note="Time tasks spent in progress, not a timesheet. When someone has several running at once the time is split between them, so these differ from the man-hours reports.">
        <Bars unit=" h" rows={people.slice(0, 15).map((p, i) => ({ label: p.name, value: p.hours, tone: CYCLE[i % CYCLE.length] }))} />
      </Panel>
      <HoursVisuals r={r} />
      <Panel
        title="Cost and profit of hours"
        note={r.hourlyCost === null ? "Add the average hourly cost in Setup to see money." : `At ₹${r.hourlyCost.toLocaleString("en-IN")} an hour.`}
        help={r.hourlyCost === null ? undefined : `Lost hours cost the company money, and so do overdue hours: each workday a person's 8 hours are shared between their open tasks, and the share held by tasks past their due date is lost. Hours saved by finishing before the due date are profit. Net is profit minus cost. Saved hours use the estimate when there is one, otherwise the working days left before the due date at 8 hours a day, never more than the time the task was given minus the hours it really took. Everyone is listed, including people with no tracked time.`}
      >
        <Table
          head={["Person", "Tasks open / total", "Tracked hours", "Lost hours", "Overdue hours", "Cost of lost and overdue hours", "Hours saved", "Profit", "Net"]}
          empty="No one to show in this period."
          rows={[
            ...[...r.people].sort((a, b) => a.name.localeCompare(b.name)).map((p) => [p.name, `${p.open} / ${p.tasks}`, p.hours, p.lostHours, p.overdueHours, money(p.lostHours + p.overdueHours, r.hourlyCost), p.savedHours, money(p.savedHours, r.hourlyCost), net(p.savedHours - p.lostHours - p.overdueHours, r.hourlyCost)]),
            ...(r.people.length
              ? [[<strong key="all">Whole company</strong>, <strong key="t">{r.people.reduce((n, p) => n + p.open, 0)} / {r.people.reduce((n, p) => n + p.tasks, 0)}</strong>, <strong key="h">{Math.round(r.people.reduce((n, p) => n + p.hours, 0) * 10) / 10}</strong>, <strong key="l">{Math.round(r.people.reduce((n, p) => n + p.lostHours, 0) * 10) / 10}</strong>, <strong key="o">{Math.round(r.people.reduce((n, p) => n + p.overdueHours, 0) * 10) / 10}</strong>, <strong key="c">{money(r.people.reduce((n, p) => n + p.lostHours + p.overdueHours, 0), r.hourlyCost)}</strong>, <strong key="s">{Math.round(r.people.reduce((n, p) => n + p.savedHours, 0) * 10) / 10}</strong>, <strong key="p">{money(r.people.reduce((n, p) => n + p.savedHours, 0), r.hourlyCost)}</strong>, <strong key="n">{net(r.people.reduce((n, p) => n + p.savedHours - p.lostHours - p.overdueHours, 0), r.hourlyCost)}</strong>]]
              : []),
          ]}
        />
      </Panel>
    </>
  );
}

function Quality({ r, save }: Props) {
  const counts = new Map<string, number>();
  for (const row of r.rework) counts.set(row.reason || "No reason given", (counts.get(row.reason || "No reason given") ?? 0) + 1);
  return (
    <>
      <Stats
        items={[
          { label: "Sent back", value: r.rework.length, tone: "amber" },
          { label: "Rework rate", value: pct(r.totals.reworkRate), tone: "red", note: "Target 5% or less" },
          { label: "Hours spent redoing", value: r.totals.reworkHours, tone: "violet" },
          { label: "Finished on time", value: pct(r.totals.onTime), tone: "blue" },
        ]}
      />
      <QualityVisuals r={r} />
      <Panel title="Rework by cause" note="The line shows the running share, so the few causes behind most rework stand out.">
        {counts.size ? <Pareto label="Rework by cause" data={[...counts].map(([name, value]) => ({ name, value }))} /> : <p className="text-sm text-slate-500">Nothing was sent back in this period.</p>}
      </Panel>
      <Panel title="Tasks sent back" note="Choose a reason to see the causes above.">
        <Table
          head={["Date", "Task", "Project", "Who", "From", "Back to", "Reason"]}
          empty="Nothing was sent back in this period."
          rows={r.rework.map((row) => [
            row.date, taskLink(row), row.project, row.who, stage(row.from), stage(row.to),
            <select key="s" aria-label={`Reason ${row.title} was sent back`} className={field} value={row.reason} onChange={(e) => void save({ action: "reworkReason", taskId: row.taskId, value: e.target.value })}>
              <option value="">Choose a reason</option>
              {REWORK_REASONS.map((reason) => <option key={reason}>{reason}</option>)}
            </select>,
          ])}
        />
      </Panel>
    </>
  );
}

function Blockers({ r, save }: Props) {
  return (
    <>
      <Stats
        items={[
          { label: "Waiting on input", value: r.blockers.length, tone: "pink" },
          { label: "Overdue tasks", value: r.late.length, tone: "red" },
          { label: "Stuck in review", value: r.waiting.length, tone: "violet", note: "2 days or more" },
          { label: "Timers left running", value: r.stuck.length, tone: "amber", note: "3 days or more, check these" },
        ]}
      />
      <BlockerVisuals r={r} />
      <RaiseBlocker r={r} save={save} />
      <Panel title="Waiting on input">
        <Table head={["Waiting for", "Task", "Project", "Who", "Days", "Needed by", "Escalate to", "Owner", "Action"]} empty="Nothing is waiting on input."
          rows={r.blockers.map((b) => [
            b.waitingFor, taskLink(b), b.project, b.who, b.days, b.due ?? "–",
            <Chip key="e" tone={b.days >= 14 ? "red" : b.days >= 3 ? "amber" : "grey"}>{escalation(b.days)}</Chip>,
            <select key="o" aria-label={`Owner of ${b.waitingFor}`} className={field} value={b.ownerId} onChange={(e) => void save({ action: "blockerOwner", id: b.id, userId: e.target.value })}>
              <option value="">Nobody</option>
              {r.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>,
            <button key="x" type="button" className="text-sm font-semibold text-emerald-700" onClick={() => void save({ action: "resolveBlocker", id: b.id })}>Resolve</button>,
          ])} />
      </Panel>
      <Panel title="Delays">
        <Table head={["Task", "Project", "Who", "Stage", "Days late"]} empty="Nothing is overdue."
          rows={r.late.map((t) => [taskLink(t), t.project, t.who, stage(t.status), <Chip key="d" tone={t.days > 14 ? "red" : "amber"}>{t.days}</Chip>])} />
      </Panel>
      <Panel title="Stuck in review">
        <Table head={["Task", "Project", "Who", "Stage", "Days"]} empty="Nothing has waited more than a day."
          rows={r.waiting.map((t) => [taskLink(t), t.project, t.who, stage(t.stage), t.days])} />
      </Panel>
      <Panel title="Timers left running">
        <Table head={["Task", "Project", "Who", "Days running"]} empty="No stuck timers."
          rows={r.stuck.map((t) => [taskLink(t), t.project, t.who, t.days])} />
      </Panel>
    </>
  );
}

function Workflow({ r }: Props) {
  return (
    <>
      <FlowChart r={r} />
      <WorkflowVisuals r={r} />
      <Panel title="Average days spent in each stage" note="From status changes that happened in this period. Calendar days.">
        <Bars unit=" d" rows={r.stages.map((s) => ({ label: stage(s.key), value: s.days, tone: STAGE_TONE[s.key] }))} />
      </Panel>
      <Panel title="Tasks finished per week">
        <Columns x="week" label="Tasks finished in each of the last eight weeks" data={r.weeks} series={[{ key: "done", name: "Finished", colour: "#14b8a6" }]} />
      </Panel>
      <Panel title="Where all tasks stand now">
        <Donut label="Tasks by stage" data={r.byStatus.map((s, i) => ({ name: stage(s.key), value: s.count, colour: PALETTE[i] }))} />
      </Panel>
    </>
  );
}

function Capacity({ r, save }: Props) {
  const people = r.people.filter((p) => p.open).sort((a, b) => b.capacity.busiest - a.capacity.busiest);
  return (
    <>
    <CapacityCharts r={r} />
    <Panel title="Next two weeks" note="From the working dates chosen on open tasks, less weekends, leave and holidays.">
      <Table
        head={["Person", "Open tasks", "Days available", "Days planned", "Most tasks on one day", "Reading"]}
        empty="Nobody has open tasks."
        rows={people.map((p) => [
          <span key="n" className="font-semibold text-slate-900">{p.name}</span>, p.open, p.capacity.available, p.capacity.planned, p.capacity.busiest,
          p.capacity.busiest > 3 ? <Chip key="c" tone="red">Overloaded</Chip>
            : p.capacity.planned === 0 ? <Chip key="c" tone="amber">Nothing planned</Chip>
            : <Chip key="c" tone="green">OK</Chip>,
        ])}
      />
    </Panel>
    <Decisions r={r} save={save} />
    </>
  );
}

function Commit({ label, initial, type, onSave }: { label: string; initial: string; type: "number" | "text"; onSave: (value: string) => Promise<void> }) {
  const [value, setValue] = useState(initial);
  return (
    <input
      aria-label={label}
      type={type}
      min={type === "number" ? 0 : undefined}
      step="any"
      className={`${field} w-40`}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => value !== initial && void onSave(value)}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

function Setup({ r, save }: Props) {
  const [day, setDay] = useState("");
  const [who, setWho] = useState("");
  return (
    <>
      <Panel title="Average hourly cost" note="One company-wide figure in rupees. Used for the cost of lost hours. Saves when you leave the box.">
        <Commit label="Average hourly cost in rupees" type="number" initial={r.hourlyCost === null ? "" : String(r.hourlyCost)} onSave={(value) => save({ action: "hourlyCost", value })} />
      </Panel>
      <Panel title="Departments" note="People are compared within their department. Blank uses the job title.">
        <Table head={["Person", "Job title", "Department"]} empty="No people."
          rows={r.users.map((u) => [u.name, u.jobRole || "–", <Commit key={u.id} label={`Department of ${u.name}`} type="text" initial={u.department} onSave={(value) => save({ action: "department", userId: u.id, value })} />])} />
      </Panel>
      <Panel title="Estimated hours" note="Type how many hours you expect each task to take. Once the task is finished, Efficiency compares this with the hours actually worked. Tasks without an estimate are left out.">
        <Table head={["Task", "Project", "Who", "Estimate in hours"]} empty="No started tasks."
          rows={r.estimates.map((t) => [taskLink(t), t.project, t.who, <Commit key={t.taskId} label={`Estimate for ${t.title}`} type="number" initial={t.hours === null ? "" : String(t.hours)} onSave={(value) => save({ action: "estimate", taskId: t.taskId, value })} />])} />
      </Panel>
      <Panel title="Leave and holidays">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (day) void save({ action: "addDayOff", day, userId: who }).then(() => setDay(""));
          }}
        >
          <label className="text-sm text-slate-600">Date<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} className={`${field} mt-1 block`} /></label>
          <label className="text-sm text-slate-600">Who
            <select value={who} onChange={(e) => setWho(e.target.value)} className={`${field} mt-1 block`}>
              <option value="">Everyone (holiday)</option>
              {r.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </label>
          <button type="submit" className={button}>Add day off</button>
        </form>
        <div className="mt-4">
          <Table head={["Date", "Who", ""]} empty="No days off added."
            rows={r.daysOff.map((d) => [d.day, d.who, <button key={d.id} type="button" className="text-sm font-semibold text-red-700" onClick={() => void save({ action: "removeDayOff", id: d.id })}>Remove</button>])} />
        </div>
      </Panel>
    </>
  );
}

export const VIEWS: Record<string, { title: string; period: boolean; render: (props: Props) => ReactNode }> = {
  today: { title: "Today", period: false, render: (p) => <Today {...p} /> },
  command: { title: "Command centre", period: true, render: (p) => <Command {...p} /> },
  team: { title: "Team and peers", period: true, render: (p) => <Team {...p} /> },
  projects: { title: "Project performance", period: true, render: (p) => <Projects {...p} /> },
  hours: { title: "Hours and cost", period: true, render: (p) => <Hours {...p} /> },
  quality: { title: "Quality and rework", period: true, render: (p) => <Quality {...p} /> },
  blockers: { title: "Blockers and delays", period: false, render: (p) => <Blockers {...p} /> },
  workflow: { title: "Workflow", period: true, render: (p) => <Workflow {...p} /> },
  capacity: { title: "Capacity", period: false, render: (p) => <Capacity {...p} /> },
  benchmarks: { title: "Benchmarks", period: true, render: (p) => <Benchmarks {...p} /> },
  forecasts: { title: "Forecasts", period: false, render: (p) => <Forecasts {...p} /> },
  meetings: { title: "Meetings", period: false, render: (p) => <Meetings {...p} /> },
  setup: { title: "Setup", period: false, render: (p) => <Setup {...p} /> },
};
