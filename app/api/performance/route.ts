import { json } from "@/lib/adminAuth";
import { PERIODS, type Period } from "@/lib/performance";
import { isDateOnly } from "@/lib/projectDateTime";
import { clearReports, getReport } from "@/lib/reportCache";
import { requireSuperAdmin } from "@/lib/superAdmin";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const context = await requireSuperAdmin(req);
  if (context instanceof Response) return context;

  const asked = new URL(req.url).searchParams.get("period") as Period;
  try {
    return json(await getReport(context.adminClient, PERIODS.includes(asked) ? asked : "month", new URL(req.url).searchParams.has("fresh")));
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

  let result: { error: { message: string } | null } | null = null;
  switch (body.action) {
    case "hourlyCost":
      result = await db.from("performance_settings").upsert({ id: 1, hourly_cost: number("value") });
      break;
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
