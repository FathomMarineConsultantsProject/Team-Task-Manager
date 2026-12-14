import { getAdminContext, json } from "@/lib/adminAuth";
import { clearReports } from "@/lib/reportCache";
import { REWORK_REASONS } from "@/lib/reworkReasons";

/** Why a task was sent back. Feeds "Quality and rework". */
export async function POST(req: Request, { params }: { params: Promise<{ taskId: string }> }) {
  const context = await getAdminContext(req);
  if (context instanceof Response) return context;
  const { taskId } = await params;
  const { reason } = ((await req.json().catch(() => null)) ?? {}) as { reason?: string };
  if (!reason || !REWORK_REASONS.includes(reason)) return json({ error: "Choose a reason." }, 400);

  const db = context.adminClient;
  const task = await db.from("tasks").select("project_id").eq("id", taskId).maybeSingle();
  if (!task.data) return json({ error: "Task not found." }, 404);
  if (context.role !== "admin") {
    const member = await db.from("project_members").select("user_id").eq("project_id", task.data.project_id).eq("user_id", context.user.id).limit(1);
    if (!member.data?.length) return json({ error: "You are not on this project." }, 403);
  }

  const { error } = await db.from("task_rework_reasons").upsert({ task_id: taskId, reason });
  if (error) return json({ error: error.message }, 500);
  clearReports();
  return json({ saved: true });
}
