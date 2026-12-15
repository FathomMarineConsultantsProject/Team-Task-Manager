import { json } from "@/lib/adminAuth";
import { PERIODS, type Period } from "@/lib/performance";
import { isDateOnly } from "@/lib/projectDateTime";
import { clearReports, getReport } from "@/lib/reportCache";
import { requireSuperAdmin } from "@/lib/superAdmin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const context = await requireSuperAdmin(req);
  if (context instanceof Response) return context;

  const query = new URL(req.url).searchParams;
  const asked = query.get("period") as Period;
  try {
    return json(await getReport(context.adminClient, PERIODS.includes(asked) ? asked : "month", query.has("fresh"), query.get("team") === "fmc"));
  } catch (error) {
    console.error("Performance report failed", error);
    return json({ error: error instanceof Error ? error.message : "Could not build the report." }, 500);
  }
}

/** Values the super admin types in. */
export async function POST(req: Request) {
  const context = await requireSuperAdmin(req);
  if (context instanceof Response) return context;
  const db = context.adminClient;
  const body = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

  const text = (key: string) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, 200) : "");
  const id = (key: string) => (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(text(key)) ? text(key) : "");
  const number = (key: string) => {
    const value = Number(body[key]);
    return Number.isFinite(value) && value > 0 && value < 1e9 ? value : null;
  };

  const date = (key: string) => (isDateOnly(text(key)) ? text(key) : null);

  let result: { error: { message: string } | null } | null = null;
  switch (body.action) {
    case "hourlyCost":
      result = await db.from("performance_settings").upsert({ id: 1, hourly_cost: number("value") });
      break;
    case "workDay": {
      const [start, end, paid] = [text("start"), text("end"), number("paid")];
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      const hours = (value: string) => Number(value.slice(0, 2)) + Number(value.slice(3)) / 60;
      if (!time.test(start) || !time.test(end) || !paid || paid > hours(end) - hours(start)) {
        return json({ error: "The day must end after it starts, and be at least as long as the paid hours." }, 400);
      }
      result = await db.from("performance_settings").upsert({ id: 1, day_start: start, day_end: end, paid_hours: paid });
      break;
    }
    case "department":
      if (!id("userId")) break;
      result = text("value")
        ? await db.from("user_departments").upsert({ user_id: id("userId"), department: text("value") })
        : await db.from("user_departments").delete().eq("user_id", id("userId"));
      break;
    case "estimate":
      if (!id("taskId")) break;
      result = number("value")
        ? await db.from("task_estimates").upsert({ task_id: id("taskId"), hours: number("value") })
        : await db.from("task_estimates").delete().eq("task_id", id("taskId"));
      break;
    case "reworkReason":
      if (!id("taskId")) break;
      result = text("value")
        ? await db.from("task_rework_reasons").upsert({ task_id: id("taskId"), reason: text("value") })
        : await db.from("task_rework_reasons").delete().eq("task_id", id("taskId"));
      break;
    case "addDayOff":
      if (!isDateOnly(text("day"))) break;
      result = await db.from("days_off").insert({ day: text("day"), user_id: id("userId") || null });
      break;
    case "addDecision":
      if (!text("title")) break;
      result = await db.from("decisions").insert({ title: text("title"), owner_id: id("userId") || null, due: date("due") });
      break;
    case "decisionDone":
      if (!id("id")) break;
      result = await db.from("decisions").update({ done: body.done === true }).eq("id", id("id"));
      break;
    case "addMeeting":
      if (!text("title") || !date("day")) break;
      result = await db.from("meetings").insert({
        title: text("title"), held_on: date("day"), notes: typeof body.notes === "string" ? body.notes.trim().slice(0, 5000) : "",
      });
      break;
    case "addAction":
      if (!id("meetingId") || !text("title")) break;
      result = await db.from("meeting_actions").insert({ meeting_id: id("meetingId"), title: text("title"), owner_id: id("userId") || null, due: date("due") });
      break;
    case "actionDone":
      if (!id("id")) break;
      result = await db.from("meeting_actions").update({ done: body.done === true }).eq("id", id("id"));
      break;
    case "finance":
      if (!id("projectId") || !["contract_value", "budget_hours"].includes(text("field"))) break;
      result = await db.from("project_finances").upsert({ project_id: id("projectId"), [text("field")]: number("value") }, { onConflict: "project_id" });
      break;
    case "raiseBlocker": {
      if (!id("taskId") || !text("title")) break;
      const task = await db.from("tasks").select("project_id").eq("id", id("taskId")).maybeSingle();
      if (!task.data) break;
      result = await db.from("task_dependencies").insert({
        task_id: id("taskId"), project_id: task.data.project_id, title: text("title"), status: "pending", created_by: context.user.id, due_at: date("due"),
      });
      break;
    }
    case "blockerOwner":
      if (!id("id")) break;
      result = id("userId")
        ? await db.from("blocker_owners").upsert({ dependency_id: id("id"), owner_id: id("userId") })
        : await db.from("blocker_owners").delete().eq("dependency_id", id("id"));
      break;
    case "resolveBlocker":
      if (!id("id")) break;
      result = await db.from("task_dependencies")
        .update({ status: "resolved", resolved_by: context.user.id, resolved_at: new Date().toISOString() })
        .eq("id", id("id"));
      break;
    case "removeDayOff":
      if (!id("id")) break;
      result = await db.from("days_off").delete().eq("id", id("id"));
      break;
  }

  if (!result) return json({ error: "That change was not understood." }, 400);
  if (result.error) return json({ error: result.error.message }, 500);
  clearReports();
  return json({ saved: true });
}
