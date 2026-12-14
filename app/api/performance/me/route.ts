import { getAdminContext, json } from "@/lib/adminAuth";
import { getReport } from "@/lib/reportCache";

export const dynamic = "force-dynamic";

/** Anyone signed in, about themselves only. No scores, costs or comparisons with others. */
export async function GET(req: Request) {
  const context = await getAdminContext(req);
  if (context instanceof Response) return context;
  const id = context.user.id;

  try {
    const report = await getReport(context.adminClient, "month");
    const person = report.people.find((p) => p.id === id);
    if (!person) return json({ me: null });
    return json({
      me: { name: person.name, open: person.open, overdue: person.overdue, done: person.done, onTime: person.onTime, firstTime: person.firstTime, hours: person.hours },
      working: person.today.working,
      inReview: person.today.inReview,
      weeks: report.trendWeeks.map((week, i) => ({ week, done: report.trends[id]?.[i] ?? 0 })),
      late: report.late
        .filter((t) => t.whoIds.includes(id))
        .map((t) => ({ taskId: t.taskId, projectId: t.projectId, title: t.title, project: t.project, days: t.days })),
    });
  } catch (error) {
    console.error("My progress failed", error);
    return json({ error: "Could not load your progress." }, 500);
  }
}
