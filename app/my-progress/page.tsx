"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { COLOURS, Columns } from "@/components/performance/charts";
import { Panel, Stats, Table } from "@/components/performance/ui";
import { usePerformanceApi } from "@/lib/performanceClient";

type Mine = {
  me: { name: string; open: number; overdue: number; done: number; onTime: number | null; firstTime: number | null; hours: number } | null;
  working: string[];
  inReview: string[];
  weeks: { week: string; done: number }[];
  late: { taskId: string; projectId: string; title: string; project: string; days: number }[];
};
const pct = (value: number | null) => (value === null ? "–" : `${value}%`);

export default function MyProgressPage() {
  const call = usePerformanceApi();
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    call<Mine>("/api/performance/me").then(setData).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not load your progress."));
    // `call` is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold text-slate-900">My progress</h1>
      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!data && !error && <div role="status" className="h-64 rounded-2xl bg-slate-100 motion-safe:animate-pulse"><span className="sr-only">Loading</span></div>}
      {data && !data.me && <p className="text-sm text-slate-600">No tasks or activity recorded for you yet.</p>}
      {data?.me && (
        <>
          <Stats
            items={[
              { label: "Finished this month", value: data.me.done, tone: "green" },
              { label: "Open now", value: data.me.open, tone: "blue" },
              { label: "Overdue", value: data.me.overdue, tone: "red" },
              { label: "Hours tracked this month", value: data.me.hours, tone: "violet" },
              { label: "Finished on time", value: pct(data.me.onTime), tone: "teal" },
              { label: "Approved first time", value: pct(data.me.firstTime), tone: "amber" },
            ]}
          />
          <Panel title="Tasks you finished, last 8 weeks">
            <Columns x="week" label="Tasks you finished each week" data={data.weeks} series={[{ key: "done", name: "Finished", colour: COLOURS.green }]} />
          </Panel>
          <div className="grid gap-4 xl:grid-cols-2">
            {([["In progress", data.working], ["In review", data.inReview]] as const).map(([title, list]) => (
              <Panel key={title} title={title}>
                {list.length ? <ul className="space-y-1.5 text-sm text-slate-700">{list.map((t, i) => <li key={i}>{t}</li>)}</ul> : <p className="text-sm text-slate-500">Nothing here.</p>}
              </Panel>
            ))}
          </div>
          <Panel title="Overdue">
            <Table head={["Task", "Project", "Days late"]} empty="Nothing is overdue."
              rows={data.late.map((t) => [<Link key="t" href={`/project/${t.projectId}/board`} className="font-medium text-slate-900 hover:underline">{t.title}</Link>, t.project, t.days])} />
          </Panel>
        </>
      )}
    </div>
  );
}
