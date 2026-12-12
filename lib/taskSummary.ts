import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/fetchAll";
import { getSignedDaysRemaining } from "@/lib/projectDateTime";
import { normalizeStatus } from "@/lib/statusConfig";

export type SummaryRow = {
  project_id: string;
  status: string | null;
  end_date: string | null;
  completed_at: string | null;
  assigned_to: string | null;
};

export type ProjectCounts = { done: number; open: number; overdue: number };

export const isDone = (task: Pick<SummaryRow, "status" | "completed_at">) =>
  normalizeStatus(task.status) === "done" || Boolean(task.completed_at);

/** One slim read of every task in the given projects, counted per project. "open" excludes overdue. */
export async function fetchTaskSummary(supabase: SupabaseClient, projectIds: string[]) {
  const counts = new Map<string, ProjectCounts>(projectIds.map((id) => [id, { done: 0, open: 0, overdue: 0 }]));
  if (projectIds.length === 0) return { data: { rows: [] as SummaryRow[], counts }, error: null };

  const [tasks, settings] = await Promise.all([
    fetchAllRows<SummaryRow>(() =>
      supabase.from("tasks").select("project_id, status, end_date, completed_at, assigned_to").in("project_id", projectIds).order("id"),
    ),
    supabase.from("projects").select("id, time_zone, normal_workday_end").in("id", projectIds),
  ]);
  if (tasks.error || settings.error) return { data: null, error: tasks.error ?? settings.error };

  const byProject = new Map((settings.data ?? []).map((row) => [row.id as string, row]));
  const rows = tasks.data ?? [];
  for (const task of rows) {
    const entry = counts.get(task.project_id);
    if (!entry) continue;
    if (isDone(task)) {
      entry.done += 1;
      continue;
    }
    const project = byProject.get(task.project_id);
    const days = getSignedDaysRemaining({ dueDate: task.end_date, timeZone: project?.time_zone, workdayEnd: project?.normal_workday_end });
    entry[days !== null && days < 0 ? "overdue" : "open"] += 1;
  }
  return { data: { rows, counts }, error: null };
}
