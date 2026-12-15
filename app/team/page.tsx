"use client";

import { useEffect, useState } from "react";
import { Chip, Panel, Table } from "@/components/performance/ui";
import { FmcSwitch, useFmcOnly } from "@/components/ui/FmcSwitch";
import type { Period } from "@/lib/performance";
import { usePerformanceApi } from "@/lib/performanceClient";

type Person = {
  name: string; department: string; score: number | null; done: number;
  onTime: number | null; firstTime: number | null; sentBack: number; overdue: number;
};
const LABELS: Partial<Record<Period, string>> = { week: "This week", month: "This month", quarter: "This quarter", all: "All time" };
const pct = (value: number | null) => (value === null ? "–" : `${value}%`);

export default function TeamPage() {
  const call = usePerformanceApi();
  const fmcOnly = useFmcOnly();
  const [period, setPeriod] = useState<Period>("month");
  const [loaded, setLoaded] = useState<{ key: string; people: Person[] } | null>(null);
  const [error, setError] = useState("");
  const key = `${period}:${fmcOnly}`;

  useEffect(() => {
    setError("");
    call<{ people: Person[] }>(`/api/performance/team?period=${period}${fmcOnly ? "&team=fmc" : ""}`)
      .then(({ people }) => setLoaded({ key: `${period}:${fmcOnly}`, people }))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load the team."));
    // `call` is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, fmcOnly]);

  const people = loaded?.key === key ? [...loaded.people].sort((a, b) => (b.score ?? -1) - (a.score ?? -1)) : null;
  const departments = [...new Set((people ?? []).map((p) => p.department))].map((name) => {
    const list = people!.filter((p) => p.department === name);
    const scored = list.filter((p) => p.score !== null);
    return {
      name,
      people: list.length,
      score: scored.length ? Math.round(scored.reduce((n, p) => n + p.score!, 0) / scored.length) : null,
      done: list.reduce((n, p) => n + p.done, 0),
      overdue: list.reduce((n, p) => n + p.overdue, 0),
    };
  }).sort((a, b) => b.done - a.done);
  const chip = (score: number | null) => <Chip tone={score === null ? "amber" : score >= 75 ? "green" : score >= 50 ? "amber" : "red"}>{score ?? "Too few"}</Chip>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">Team and peers</h1>
        <div className="flex flex-wrap gap-2">
          <FmcSwitch />
          <select aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as Period)} className="min-h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-900">
            {(Object.keys(LABELS) as Period[]).map((p) => <option key={p} value={p}>{LABELS[p]}</option>)}
          </select>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!people && !error && <div role="status" aria-label="Loading the team" className="h-64 rounded-2xl bg-slate-100 motion-safe:animate-pulse" />}
      {people && (
        <>
          <Panel title="Team scores" note="Score: on-time finishing 40% (tasks still overdue count as misses), approved first time 35%, volume against the busiest person in the same department 25%. Needs 5 finished tasks; with few tasks the score stays close to the team average.">
            <Table
              head={["Person", "Department", "Score", "Finished", "On time", "First time", "Sent back", "Overdue"]}
              empty="No activity in this period."
              rows={people.map((p) => [p.name, p.department, chip(p.score), p.done, pct(p.onTime), pct(p.firstTime), p.sentBack, p.overdue])}
            />
          </Panel>
          <Panel title="Department comparison">
            <Table
              head={["Department", "People", "Average score", "Finished", "Overdue"]}
              empty="No activity in this period."
              rows={departments.map((d) => [d.name, d.people, d.score ?? "–", d.done, d.overdue])}
            />
          </Panel>
        </>
      )}
    </div>
  );
}
