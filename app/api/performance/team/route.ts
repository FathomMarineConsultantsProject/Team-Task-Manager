import { getAdminContext, json } from "@/lib/adminAuth";
import { PERIODS, type Period } from "@/lib/performance";
import { getReport } from "@/lib/reportCache";

export const dynamic = "force-dynamic";

/** Anyone signed in: the team's scores only. No costs, hours or task details. */
export async function GET(req: Request) {
  const context = await getAdminContext(req);
  if (context instanceof Response) return context;
  const query = new URL(req.url).searchParams;
  const asked = query.get("period") as Period;

  try {
    const report = await getReport(context.adminClient, PERIODS.includes(asked) ? asked : "month", false, query.get("team") === "fmc");
    return json({
      people: report.people.map(({ name, department, score, done, onTime, firstTime, sentBack, overdue }) => ({
        name, department, score, done, onTime, firstTime, sentBack, overdue,
      })),
    });
  } catch (error) {
    console.error("Team scores failed", error);
    return json({ error: "Could not load the team." }, 500);
  }
}
