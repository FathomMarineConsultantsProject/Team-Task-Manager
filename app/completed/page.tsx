"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { fetchAllRows } from "@/lib/fetchAll";
import { setProjectCompleted } from "@/lib/completeProject";
import { useSeesEverything } from "@/lib/performanceClient";

type TaskRow = { id: string; project_id: string; status: string | null; completed_at: string | null };
type Totals = { tasks: number; finishedOn: string | null };

const field = "min-h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-900";
const day = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export default function CompletedProjectsPage() {
  const { supabase, projects, hasLoadedProjects, profile, refreshProjects } = useAppData();
  const seesEverything = useSeesEverything();
  const [totals, setTotals] = useState<Map<string, Totals> | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const completed = useMemo(() => projects.filter((p) => p.is_completed && p.is_active !== false), [projects]);
  const idKey = completed.map((p) => p.id).join(",");

  const load = useCallback(async () => {
    if (!hasLoadedProjects) return;
    const ids = idKey ? idKey.split(",") : [];
    if (!ids.length) return setTotals(new Map());
    const tasks = await fetchAllRows<TaskRow>(() => supabase.from("tasks").select("id, project_id, status, completed_at").in("project_id", ids).order("id"));
    if (tasks.error) return setError("Couldn't load the completed projects.");
    const map = new Map<string, Totals>();
    for (const task of tasks.data ?? []) {
      const entry = map.get(task.project_id) ?? { tasks: 0, finishedOn: null };
      entry.tasks += 1;
      if (task.completed_at && (!entry.finishedOn || task.completed_at > entry.finishedOn)) entry.finishedOn = task.completed_at;
      map.set(task.project_id, entry);
    }
    setTotals(map);
  }, [supabase, idKey, hasLoadedProjects]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = completed
    .filter((p) => `${p.name} ${p.ownerName}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => (totals?.get(b.id)?.finishedOn ?? "").localeCompare(totals?.get(a.id)?.finishedOn ?? ""));

  const reopen = async (projectId: string, name: string) => {
    if (!window.confirm(`Reopen "${name}"? It goes back to Projects. Its tasks stay done until you move them.`)) return;
    setError("");
    setBusy(projectId);
    const failure = await setProjectCompleted(supabase, projectId, false);
    setBusy("");
    if (failure) return setError(failure);
    await refreshProjects();
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Completed projects</h1>
        {totals && <p className="text-sm text-slate-500">{shown.length} {shown.length === 1 ? "project" : "projects"}</p>}
      </div>
      <input aria-label="Search completed projects" placeholder="Search project or owner" value={search} onChange={(e) => setSearch(e.target.value)} className={`${field} w-full`} />
      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!totals ? (
        <p role="status" className="text-sm text-slate-500">Loading completed projects…</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4">
          {shown.length === 0 && <li className="py-4 text-sm text-slate-500">{completed.length ? "No completed projects match." : "No project has been completed yet. Use Mark project complete on a project to archive it here."}</li>}
          {shown.map((project) => {
            const info = totals.get(project.id);
            const canReopen = seesEverything || project.ownerId === profile?.id;
            return (
              <li key={project.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <Link href={`/project/${project.id}/board`} className="font-medium text-slate-900 hover:underline">{project.name}</Link>
                  <p className="text-slate-500">{project.ownerName}, {info?.tasks ?? 0} {info?.tasks === 1 ? "task" : "tasks"}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                    {info?.finishedOn ? `Finished ${day(info.finishedOn)}` : "No finish date"}
                  </span>
                  {canReopen && (
                    <button type="button" disabled={busy === project.id} onClick={() => void reopen(project.id, project.name)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50">Reopen</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
