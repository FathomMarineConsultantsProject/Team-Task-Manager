import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { PERIODS, type Report } from "@/lib/performance";
import { getReport } from "@/lib/reportCache";
import { isSuperAdmin } from "@/lib/superAdmin";
import { reply, type Context } from "./server";

type Person = Report["people"][number];

/** Facts worth a look. Deliberately not a verdict on the person. */
function concerns(person: Person) {
  const list: string[] = [];
  if (person.overdue) list.push(`${person.overdue} overdue tasks`);
  if (person.open && !person.done) list.push("nothing finished in this period");
  if (person.onTime !== null && person.onTime < 60) list.push(`only ${person.onTime}% finished on time`);
  if (person.sentBack >= 3) list.push(`${person.sentBack} tasks sent back`);
  if (person.open && !person.today.finished.length && !person.today.moved && !person.today.updates) list.push("no activity recorded today");
  return list;
}

export function registerPerformanceTools(server: McpServer, context: Context) {
  server.registerTool(
    "team_performance",
    {
      description:
        "Super admin only. How each person is doing: finished, on time, overdue, hours, sent back, score (higher is better), what they did today, what they are working on or have in review, and what needs a look. Use it for questions like who is performing well or badly, who is behind, who has not done anything today, or how one person is doing.",
      inputSchema: {
        period: z.enum(PERIODS).default("month"),
        person: z.string().max(100).optional().describe("Part of a name, to get one person with their overdue tasks."),
        fmc_team_only: z.boolean().default(false).describe("Only our own company's people, leaving out partner companies."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ period, person, fmc_team_only }) => {
      if (!(await isSuperAdmin(context.admin, context.user.id))) throw new Error("Only a super admin can see how people are doing.");
      const report = await getReport(context.admin, period, false, fmc_team_only);
      const wanted = person?.trim().toLowerCase();
      const people = report.people
        .filter((p) => !wanted || p.name.toLowerCase().includes(wanted))
        .map((p) => ({
          name: p.name,
          department: p.department,
          needsALook: concerns(p),
          finished: p.done,
          onTimePercent: p.onTime,
          open: p.open,
          overdue: p.overdue,
          hours: p.hours,
          sentBack: p.sentBack,
          score: p.score,
          today: p.today,
          ...(wanted ? { overdueTasks: report.late.filter((t) => t.who.includes(p.name)).slice(0, 25).map((t) => ({ title: t.title, project: t.project, daysLate: t.days })) } : {}),
        }))
        .sort((a, b) => b.needsALook.length - a.needsALook.length || b.overdue - a.overdue);

      return reply({
        period,
        from: report.from,
        today: report.today,
        team: report.totals,
        people,
        // They have no tasks or activity at all, so they are not in `people`.
        nothingAssigned: report.idle.filter((name) => !wanted || name.toLowerCase().includes(wanted)),
        readWith:
          "These come from task records only. Someone may be working without updating the app, on leave, or on work with no due date, so check before drawing a conclusion. Timers left running inflate hours.",
      });
    },
  );
}
