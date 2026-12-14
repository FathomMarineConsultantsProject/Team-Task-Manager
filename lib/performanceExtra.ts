// Server only. The trends, forecasts and lists behind the charts, worked out from rows buildReport already has.
import { dayOf } from "@/lib/companyDay";
import { computeHours, type HoursInput } from "@/lib/reportHours";
import { normalizeStatus } from "@/lib/statusConfig";

const DAY = 86_400_000;
const at = (day: string) => new Date(`${day}T00:00:00+05:30`).getTime();
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const mondayOf = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
const round = (n: number) => Math.round(n * 10) / 10;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);

type Task = { id: string; project_id: string; status: string | null; created_at: string | null; completed_at: string | null; end_date: string | null };
type Log = { to_status: string | null; created_at: string };
type Input = {
  today: string;
  now: number;
  from: string | null;
  tasks: Task[];
  logs: Map<string, Log[]>;
  everSentBack: Set<string>;
  assignees: Map<string, Set<string>>;
  people: { id: string; name: string; department: string }[];
  projects: { id: string; name: string; start_date: string | null; end_date: string | null }[];
  planned: { task_id: string; work_date: string }[];
  daysOff: { user_id: string | null; day: string }[];
  hoursInput: HoursInput;
};

export function buildExtra(input: Input) {
  const { today, now, from, tasks, logs, assignees, people, planned, daysOff } = input;
  const thisWeek = mondayOf(today);
  const finishedBy = (t: Task, end: number) => Boolean(t.completed_at) && new Date(t.completed_at!).getTime() < end;

  // The same length of time just before the chosen period, to compare against.
  let previous: { completed: number; onTime: number | null; reworkRate: number | null } | null = null;
  if (from) {
    const start = at(from);
    const before = start - (at(addDays(today, 1)) - start);
    const done = tasks.filter((t) => finishedBy(t, start) && new Date(t.completed_at!).getTime() >= before);
    const dated = done.filter((t) => t.end_date);
    previous = {
      completed: done.length,
      onTime: percent(dated.filter((t) => dayOf(t.completed_at!) <= t.end_date!.slice(0, 10)).length, dated.length),
      reworkRate: percent(done.filter((t) => input.everSentBack.has(t.id)).length, done.length),
    };
  }

  // Where every task stood at the end of each of the last twelve weeks.
  const flow = Array.from({ length: 12 }, (_, i) => addDays(thisWeek, (i - 11) * 7)).map((week) => {
    const end = Math.min(at(addDays(week, 7)), now + 1);
    const row = { week: week.slice(5), done: 0, review: 0, inProgress: 0, todo: 0 };
    for (const task of tasks) {
      if (task.created_at && new Date(task.created_at).getTime() >= end) continue;
      if (finishedBy(task, end)) row.done++;
      // Finished, but with no date: it cannot be placed in any week.
      else if (!task.completed_at && normalizeStatus(task.status) === "done") continue;
      else {
        const list = logs.get(task.id) ?? [];
        let status = "todo";
        for (const log of list) if (log.to_status && new Date(log.created_at).getTime() < end) status = normalizeStatus(log.to_status);
        if (status === "in_review" || status === "draft_review") row.review++;
        else if (status === "in_progress") row.inProgress++;
        else row.todo++;
      }
    }
    return row;
  });

  // Tasks finished by each person in each of the last eight weeks.
  const trendWeeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek, (i - 7) * 7));
  const trends: Record<string, number[]> = Object.fromEntries(people.map((p) => [p.id, trendWeeks.map(() => 0)]));
  for (const task of tasks) {
    if (!task.completed_at) continue;
    const index = trendWeeks.indexOf(mondayOf(dayOf(task.completed_at)));
    if (index < 0) continue;
    for (const id of assignees.get(task.id) ?? []) if (trends[id]) trends[id][index]++;
  }

  // Planned against actual, from due dates and finish dates.
  const scurves = input.projects.flatMap((project) => {
    const list = tasks.filter((t) => t.project_id === project.id);
    if (!list.some((t) => t.end_date)) return [];
    const ends = list.flatMap((t) => (t.end_date ? [t.end_date.slice(0, 10)] : []));
    const last = [project.end_date?.slice(0, 10) ?? "", today, ...ends].sort().at(-1)!;
    const first = [project.start_date?.slice(0, 10), ...ends].filter((d): d is string => Boolean(d)).sort()[0];
    const start = mondayOf(first < addDays(today, -175) ? addDays(today, -175) : first > today ? today : first);
    const points = [];
    for (let week = start; week <= mondayOf(last) && points.length < 40; week = addDays(week, 7)) {
      const sunday = addDays(week, 6);
      points.push({
        week: week.slice(5),
        planned: list.filter((t) => t.end_date && t.end_date.slice(0, 10) <= sunday).length,
        actual: week <= today ? list.filter((t) => finishedBy(t, at(addDays(week, 7)))).length : null,
      });
    }
    return [{ id: project.id, name: project.name, total: list.length, points }];
  });

  // Four weeks of planned task-days against days available.
  const open = new Set(tasks.filter((t) => !t.completed_at && normalizeStatus(t.status) !== "done").map((t) => t.id));
  const holidays = new Set(daysOff.filter((d) => !d.user_id).map((d) => d.day));
  const capacityWeeks = Array.from({ length: 4 }, (_, i) => addDays(thisWeek, i * 7));
  const load = capacityWeeks.map(() => new Map<string, number>());
  for (const row of planned) {
    const index = capacityWeeks.indexOf(mondayOf(row.work_date));
    if (index < 0 || !open.has(row.task_id)) continue;
    for (const id of assignees.get(row.task_id) ?? []) load[index].set(id, (load[index].get(id) ?? 0) + 1);
  }
  const capacity = {
    weeks: capacityWeeks.map((w) => w.slice(5)),
    people: people.map((person) => {
      const off = new Set(daysOff.filter((d) => d.user_id === person.id).map((d) => d.day));
      return {
        id: person.id,
        name: person.name,
        department: person.department,
        weeks: capacityWeeks.map((week, i) => ({
          planned: load[i].get(person.id) ?? 0,
          available: [0, 1, 2, 3, 4].map((n) => addDays(week, n)).filter((d) => !holidays.has(d) && !off.has(d)).length,
        })),
      };
    }),
  };

  // Tracked hours per person for each of the last seven days.
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const since = days.map((day) => {
    const totals = new Map<string, number>();
    for (const row of computeHours(input.hoursInput, at(day), now).byPerson) totals.set(row.userId, (totals.get(row.userId) ?? 0) + row.seconds / 3600);
    return totals;
  });
  const timesheet = {
    days: days.map((d) => d.slice(5)),
    people: people
      .map((p) => ({ id: p.id, name: p.name, hours: days.map((_, i) => round(Math.max(0, (since[i].get(p.id) ?? 0) - (since[i + 1]?.get(p.id) ?? 0)))) }))
      .filter((p) => p.hours.some(Boolean)),
  };

  return { previous, flow, trendWeeks: trendWeeks.map((w) => w.slice(5)), trends, scurves, capacity, timesheet };
}
