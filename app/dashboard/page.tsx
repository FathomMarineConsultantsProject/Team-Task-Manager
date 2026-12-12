"use client";

import Link from "next/link";
import { LayoutGroup, motion, MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CompletedPerWeek, OpenByStatus, type Week } from "@/components/overview/Charts";
import { YardPanel } from "@/components/overview/YardPanel";
import { useAppData } from "@/components/providers/AppDataProvider";
import { fetchAllRows } from "@/lib/fetchAll";
import { getSignedDaysRemaining } from "@/lib/projectDateTime";
import { fetchTaskSummary, isDone, type ProjectCounts, type SummaryRow } from "@/lib/taskSummary";
import { getWorkflowStatusLabel } from "@/lib/taskReportingStage";
import { normalizeStatus, STATUS_CONFIG, type StatusKey } from "@/lib/statusConfig";

type Task = {
  id: string;
  title: string | null;
  status: string | null;
  end_date: string | null;
  completed_at: string | null;
  project_id: string;
  project: { time_zone: string | null; normal_workday_end: string | null } | null;
};
type Update = {
  id: string;
  content: string;
  created_at: string;
  task_id: string;
  project_id: string;
  author: { name: string | null; email: string | null } | null;
  task: { title: string | null } | null;
};
type Data = { mine: Task[]; rows: SummaryRow[]; counts: Map<string, ProjectCounts>; updates: Update[] };

// Only the columns this page shows.
const TASK_FIELDS = "id, title, status, end_date, completed_at, project_id, project:projects(time_zone, normal_workday_end)";
const WEEKS = 8;

/** Monday 00:00 of the week containing `date`. */
function weekStart(date: Date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

type Bucket = "overdue" | "week" | "later";
const BUCKETS: { key: Bucket; label: string; empty: string }[] = [
  { key: "overdue", label: "Overdue", empty: "Nothing is overdue." },
  { key: "week", label: "Due this week", empty: "Nothing is due in the next seven days." },
  { key: "later", label: "Later", empty: "No other open tasks." },
];
const ROWS = 8;
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600";
const panel = "rounded-xl border border-slate-200 bg-white";

function dueText(days: number | null) {
  if (days === null) return "No due date";
  if (days < 0) return days === -1 ? "Just overdue" : `${-days - 1} days late`;
  if (days === 0) return "Due today";
  return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
}

function ago(iso: string) {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export default function DashboardPage() {
  const { supabase, profile, projects, hasLoadedProjects } = useAppData();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const [picked, setPicked] = useState<Bucket | null>(null);
  const [showAll, setShowAll] = useState(false);

  const openProjects = useMemo(() => projects.filter((p) => p.is_active !== false && !p.is_completed), [projects]);
  const idKey = openProjects.map((p) => p.id).join(",");

  const load = useCallback(async () => {
    if (!profile?.id || !hasLoadedProjects) return;
    setError(false);
    const ids = idKey ? idKey.split(",") : [];
    const openIds = new Set(ids);

    // Your unfinished tasks (as main or extra assignee), the latest updates, and a slim summary of every project.
    const [primary, extra, updates, summary] = await Promise.all([
      fetchAllRows<Task>(() =>
        supabase
          .from("tasks")
          .select(TASK_FIELDS)
          .eq("assigned_to", profile.id)
          .is("completed_at", null)
          .neq("status", "done")
          .order("id"),
      ),
      fetchAllRows<{ task: Task | null }>(() =>
        supabase
          .from("task_assignees")
          .select(`task:tasks!inner(${TASK_FIELDS})`)
          .eq("user_id", profile.id)
          .is("task.completed_at", null)
          .neq("task.status", "done")
          .order("id"),
      ),
      ids.length
        ? supabase
            .from("task_updates")
            .select("id, content, created_at, task_id, project_id, author:users(name, email), task:tasks(title)")
            .in("project_id", ids)
            .order("created_at", { ascending: false })
            .limit(6)
        : Promise.resolve({ data: [], error: null }),
      fetchTaskSummary(supabase, ids),
    ]);
    if (primary.error || extra.error || updates.error || !summary.data) {
      setError(true);
      return;
    }

    const byId = new Map<string, Task>();
    for (const task of [...(primary.data ?? []), ...(extra.data ?? []).map((row) => row.task)]) {
      if (task && openIds.has(task.project_id) && !isDone(task)) byId.set(task.id, task);
    }

    setData({ mine: [...byId.values()], ...summary.data, updates: (updates.data ?? []) as unknown as Update[] });
  }, [supabase, profile?.id, idKey, hasLoadedProjects]);

  useEffect(() => {
    void load();
  }, [load]);

  const view = useMemo(() => {
    if (!data || !profile?.id) return null;
    const settings = new Map(data.mine.map((task) => [task.project_id, task.project]));
    const daysFor = (task: Task) =>
      getSignedDaysRemaining({
        dueDate: task.end_date,
        timeZone: settings.get(task.project_id)?.time_zone,
        workdayEnd: settings.get(task.project_id)?.normal_workday_end,
      });

    const mine: Record<Bucket, { task: Task; days: number | null }[]> = { overdue: [], week: [], later: [] };
    for (const task of data.mine) {
      const days = daysFor(task);
      const bucket: Bucket = days !== null && days < 0 ? "overdue" : days !== null && days <= 7 ? "week" : "later";
      mine[bucket].push({ task, days });
    }
    for (const list of Object.values(mine)) list.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));

    const yard = openProjects
      .map((project) => ({ id: project.id, name: project.name, ...(data.counts.get(project.id) ?? { done: 0, open: 0, overdue: 0 }) }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name));

    const byStatus: Record<StatusKey, number> = { todo: 0, in_progress: 0, draft_review: 0, in_review: 0, done: 0 };
    for (const task of data.mine) byStatus[normalizeStatus(task.status)] += 1;

    const weeks: Week[] = [];
    const indexByStart = new Map<number, number>();
    for (let back = WEEKS - 1; back >= 0; back -= 1) {
      const start = weekStart(new Date());
      start.setDate(start.getDate() - 7 * back);
      indexByStart.set(start.getTime(), weeks.length);
      weeks.push({ label: start.toLocaleDateString(undefined, { day: "numeric", month: "short" }), yours: 0, others: 0 });
    }
    for (const done of data.rows) {
      if (!done.completed_at) continue;
      const week = weeks[indexByStart.get(weekStart(new Date(done.completed_at)).getTime()) ?? -1];
      if (week) week[done.assigned_to === profile.id ? "yours" : "others"] += 1;
    }

    return { mine, yard, byStatus, weeks, mineIds: new Set(data.mine.map((task) => task.project_id)) };
  }, [data, profile?.id, openProjects]);

  if (error) {
    return (
      <div role="alert" className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-sm text-slate-600">
        Your dashboard could not be loaded.
        <button type="button" onClick={() => void load()} className={`h-10 rounded-lg bg-slate-900 px-4 text-white ${focusRing}`}>
          Try again
        </button>
      </div>
    );
  }
  if (!view || !data) {
    return (
      <div role="status" className="flex min-h-[60vh] items-center justify-center text-sm text-slate-500">
        Loading your dashboard…
      </div>
    );
  }

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = (profile?.name ?? "").trim().split(/\s+/)[0];
  const overdue = view.mine.overdue.length;
  const week = view.mine.week.length;
  const active = picked ?? BUCKETS.find((b) => view.mine[b.key].length)?.key ?? "overdue";
  const list = view.mine[active];
  const projectName = new Map(openProjects.map((p) => [p.id, p.name]));

  const finished = view.weeks[view.weeks.length - 1]?.yours ?? 0;
  const before = view.weeks[view.weeks.length - 2]?.yours ?? 0;
  const figures: { label: string; value: number; note: string; alert?: boolean; bucket?: Bucket }[] = [
    { label: "Overdue", value: overdue, note: "", alert: overdue > 0, bucket: "overdue" },
    { label: "Due this week", value: week, note: "Next seven days", bucket: "week" },
    { label: "Open in total", value: data.mine.length, note: `In ${view.mineIds.size} ${view.mineIds.size === 1 ? "project" : "projects"}`, bucket: "later" },
    { label: "You finished this week", value: finished, note: `${before} last week` },
  ];
  const show = (bucket: Bucket) => {
    setPicked(bucket);
    setShowAll(false);
    document.getElementById("your-tasks")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <MotionConfig reducedMotion="user">
    <div className="mx-auto max-w-[1400px] space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-900">
            {greeting}
            {firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
          </p>
        </div>
        <dl className="grid w-full grid-cols-2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:grid-cols-4 xl:w-auto">
          {figures.map((figure) => (
            <div key={figure.label} className="relative min-w-[150px] border-l border-t border-slate-200 px-4 py-2.5 first:border-l-0 sm:border-t-0">
              <dt className="text-xs text-slate-500">{figure.label}</dt>
              <dd className="flex items-baseline gap-2">
                <span className={`text-2xl font-bold tabular-nums ${figure.alert ? "text-red-600" : "text-slate-900"}`}>{figure.value}</span>
                {figure.note && <span className="text-xs text-slate-500">{figure.note}</span>}
              </dd>
              {figure.bucket && (
                <button type="button" aria-label={`Show ${figure.label.toLowerCase()} tasks`} onClick={() => show(figure.bucket!)} className={`absolute inset-0 hover:bg-slate-900/[0.04] focus-visible:-outline-offset-2 ${focusRing}`} />
              )}
            </div>
          ))}
        </dl>
      </header>

      {view.yard.length > 0 && <YardPanel projects={view.yard} mineIds={view.mineIds} />}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-5">
          <section aria-labelledby="your-tasks" className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
              <h2 id="your-tasks" className="text-base font-semibold text-slate-900">Your tasks</h2>
              <LayoutGroup>
              <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1">
                {BUCKETS.map((bucket) => (
                  <button
                    key={bucket.key}
                    type="button"
                    aria-pressed={active === bucket.key}
                    onClick={() => {
                      setPicked(bucket.key);
                      setShowAll(false);
                    }}
                    className={`relative h-8 rounded-md px-3 text-xs font-medium ${focusRing} ${active === bucket.key ? "text-slate-900" : "text-slate-600 hover:text-slate-900"}`}
                  >
                    {active === bucket.key && (
                      <motion.span layoutId="bucket" className="absolute inset-0 rounded-md bg-white shadow-sm" transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} />
                    )}
                    <span className="relative">
                      {bucket.label} <span className="tabular-nums text-slate-500">{view.mine[bucket.key].length}</span>
                    </span>
                  </button>
                ))}
              </div>
              </LayoutGroup>
            </div>

            {list.length === 0 ? (
              <p className="px-5 py-8 text-sm text-slate-500">{BUCKETS.find((b) => b.key === active)?.empty}</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {(showAll ? list : list.slice(0, ROWS)).map(({ task, days }) => (
                  <motion.li key={task.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.18 }}>
                    <Link
                      href={`/dashboard/projects/${task.project_id}?taskId=${task.id}`}
                      className={`flex items-center gap-4 px-5 py-3 hover:bg-slate-50 focus-visible:-outline-offset-2 ${focusRing}`}
                    >
                      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STATUS_CONFIG[normalizeStatus(task.status)].dot}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-slate-900">{task.title || "Untitled task"}</span>
                        <span className="block truncate text-xs text-slate-500">
                          {projectName.get(task.project_id)} · {getWorkflowStatusLabel(task.status)}
                        </span>
                      </span>
                      <span className={`shrink-0 text-xs tabular-nums ${days !== null && days < 0 ? "font-medium text-red-700" : "text-slate-600"}`}>
                        {dueText(days)}
                      </span>
                    </Link>
                  </motion.li>
                ))}
              </ul>
            )}
            {list.length > ROWS && (
              <button
                type="button"
                onClick={() => setShowAll((value) => !value)}
                className={`w-full border-t border-slate-200 py-3 text-sm font-medium text-blue-700 hover:bg-slate-50 ${focusRing}`}
              >
                {showAll ? "Show fewer" : `Show all ${list.length}`}
              </button>
            )}
          </section>

          <CompletedPerWeek weeks={view.weeks} />
        </div>

        <div className="space-y-5">
        <section aria-labelledby="recent-updates" className={panel}>
          <h2 id="recent-updates" className="border-b border-slate-200 px-5 py-4 text-base font-semibold text-slate-900">
            Recent updates
          </h2>
          {data.updates.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">Updates posted on tasks will show up here.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.updates.map((update) => (
                <li key={update.id}>
                  <Link
                    href={`/dashboard/projects/${update.project_id}?taskId=${update.task_id}`}
                    className={`block px-5 py-3 hover:bg-slate-50 focus-visible:-outline-offset-2 ${focusRing}`}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium text-slate-900">{update.author?.name ?? update.author?.email ?? "Someone"}</span>
                      <span className="shrink-0 text-xs text-slate-500">{ago(update.created_at)}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 break-words text-sm text-slate-700">{update.content}</span>
                    <span className="mt-1 block truncate text-xs text-slate-500">
                      {update.task?.title ?? projectName.get(update.project_id)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
          <OpenByStatus counts={view.byStatus} />
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}
