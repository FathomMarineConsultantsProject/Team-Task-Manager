"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { fetchAllRows } from "@/lib/fetchAll";
import { getHiddenIds, isHiddenTask } from "@/lib/hiddenPeople";

type Row = { id: string; title: string | null; project_id: string; assigned_to: string | null; completed_at: string | null; updated_at: string | null };

const field = "min-h-10 rounded-lg border border-slate-200 px-3 text-sm text-slate-900";
const STEP = 100;

export default function CompletedPage() {
  const { supabase, projects, hasLoadedProjects } = useAppData();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [search, setSearch] = useState("");
  const [project, setProject] = useState("");
  const [shown, setShown] = useState(STEP);
  const [error, setError] = useState("");
  const idKey = projects.map((p) => p.id).join(",");

  const load = useCallback(async () => {
    if (!hasLoadedProjects) return;
    const ids = idKey ? idKey.split(",") : [];
    if (!ids.length) return setRows([]);
    const [tasks, users] = await Promise.all([
      fetchAllRows<Row>(() =>
        supabase.from("tasks").select("id, title, project_id, assigned_to, completed_at, updated_at").in("project_id", ids).eq("status", "done").order("id"),
      ),
      supabase.from("users").select("id, name, email"),
    ]);
    if (tasks.error) return setError("Couldn't load completed tasks.");
    const when = (r: Row) => r.completed_at ?? r.updated_at ?? "";
    const hidden = await getHiddenIds();
    setNames(new Map((users.data ?? []).filter((u) => !hidden.has(u.id as string)).map((u) => [u.id as string, (u.name ?? u.email) as string])));
    const extra = await fetchAllRows<{ task_id: string; user_id: string }>(() => supabase.from("task_assignees").select("task_id, user_id").order("id"));
    const also = new Map<string, string[]>();
    for (const a of extra.data ?? []) also.set(a.task_id, [...(also.get(a.task_id) ?? []), a.user_id]);
    const visible = (tasks.data ?? []).filter((r) => !isHiddenTask(hidden, [r.assigned_to, ...(also.get(r.id) ?? [])]));
    setRows(visible.sort((a, b) => when(b).localeCompare(when(a))));
  }, [supabase, idKey, hasLoadedProjects]);

  useEffect(() => {
    void load();
  }, [load]);

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);
  const filtered = (rows ?? []).filter(
    (r) => (!project || r.project_id === project) && `${r.title} ${names.get(r.assigned_to ?? "") ?? ""}`.toLowerCase().includes(search.toLowerCase()),
  );

  const reopen = async (row: Row) => {
    setError("");
    const { data } = await supabase.auth.getSession();
    const response = await fetch(`/api/tasks/${row.id}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify({ status: "in_progress" }),
    });
    if (!response.ok) return setError((await response.json().catch(() => ({}))).error ?? "Couldn't reopen the task.");
    setRows((list) => list?.filter((r) => r.id !== row.id) ?? null);
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Completed tasks</h1>
        {rows && <p className="text-sm text-slate-500">{filtered.length} finished</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Search completed tasks" placeholder="Search task or person" value={search} onChange={(e) => { setSearch(e.target.value); setShown(STEP); }} className={`${field} min-w-0 flex-1`} />
        <select aria-label="Project" value={project} onChange={(e) => { setProject(e.target.value); setShown(STEP); }} className={`${field} max-w-full`}>
          <option value="">All projects</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-100 px-4 py-3 text-sm text-red-700">{error}</p>}
      {!rows ? (
        <p role="status" className="text-sm text-slate-500">Loading completed tasks…</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white px-4">
          {filtered.length === 0 && <li className="py-4 text-sm text-slate-500">No completed tasks match.</li>}
          {filtered.slice(0, shown).map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0">
                <Link href={`/project/${row.project_id}/board`} className="font-medium text-slate-900 hover:underline">{row.title ?? "Untitled"}</Link>
                <p className="text-slate-500">{projectName.get(row.project_id)}, {names.get(row.assigned_to ?? "") ?? "Unassigned"}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                  {row.completed_at ? new Date(row.completed_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "No finish date"}
                </span>
                <button type="button" onClick={() => void reopen(row)} className="min-h-9 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50">Reopen</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {filtered.length > shown && (
        <button type="button" onClick={() => setShown(shown + STEP)} className="min-h-10 rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-900">Show more</button>
      )}
    </div>
  );
}
