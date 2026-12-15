// Paid hours that no task accounts for: the company day, less the time each person had a task in progress.
import { dayOf } from "@/lib/companyDay";
import { computeHours, type HoursInput } from "@/lib/reportHours";

export type WorkDay = { start: string; end: string; paid: number };
export const DEFAULT_WORK_DAY: WorkDay = { start: "09:15", end: "18:15", paid: 7 };
/** Someone with no task timer for this long does not use timers, so there is nothing to measure. */
const QUIET_DAYS = 30;

const DAY = 86_400_000;
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const at = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`).getTime();
const round = (n: number) => Math.round(n * 10) / 10;

export function unaccountedHours(input: {
  people: { id: string; name: string }[];
  hours: HoursInput;
  daysOff: { user_id: string | null; day: string }[];
  /** First day of the period, or null for all time. */
  from: string | null;
  today: string;
  now: number;
  workDay: WorkDay;
}) {
  const { today, now, workDay, daysOff } = input;
  // Every project is measured against the company day, whatever its own hours are.
  const hours: HoursInput = {
    ...input.hours,
    projects: input.hours.projects.map((p) => ({ ...p, time_zone: "Asia/Kolkata", normal_workday_start: workDay.start, normal_workday_end: workDay.end })),
  };

  const since = at(addDays(today, -QUIET_DAYS), workDay.start);
  const recent = new Set<string>();
  const firstDay = new Map<string, string>();
  for (const s of hours.sessions) {
    if (!s.assignee_id) continue;
    const started = new Date(s.started_at).getTime();
    if (started >= since || (s.ended_at && new Date(s.ended_at).getTime() >= since)) recent.add(s.assignee_id);
    const day = dayOf(started);
    if (!firstDay.has(s.assignee_id) || day < firstDay.get(s.assignee_id)!) firstDay.set(s.assignee_id, day);
  }
  const tracked = input.people.filter((p) => recent.has(p.id));

  const holidays = new Set(daysOff.filter((d) => !d.user_id).map((d) => d.day));
  const leave = new Set(daysOff.filter((d) => d.user_id).map((d) => `${d.user_id} ${d.day}`));
  const rows = new Map(tracked.map((p) => [p.id, { id: p.id, name: p.name, days: 0, paid: 0, accounted: 0 }]));
  // Today only counts once the working day is over.
  const through = now >= at(today, workDay.end) ? today : addDays(today, -1);
  const first = input.from ?? [...firstDay.values()].sort()[0] ?? today;
  // Each day only needs the timers running then and that day's planned tasks, which keeps long periods quick.
  const spans = hours.sessions.map((s) => ({ s, start: new Date(s.started_at).getTime(), end: s.ended_at ? new Date(s.ended_at).getTime() : now }));
  const planned = new Map<string, HoursInput["workingDates"]>();
  for (const row of hours.workingDates) (planned.get(row.work_date) ?? planned.set(row.work_date, []).get(row.work_date)!).push(row);

  for (let day = first; day <= through; day = addDays(day, 1)) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6 || holidays.has(day)) continue;
    const worked = new Map<string, number>();
    const [opens, closes] = [at(day, workDay.start), at(day, workDay.end)];
    const thatDay = { ...hours, sessions: spans.filter((x) => x.start < closes && x.end > opens).map((x) => x.s), workingDates: planned.get(day) ?? [] };
    for (const row of computeHours(thatDay, opens, closes).byPerson) {
      worked.set(row.userId, (worked.get(row.userId) ?? 0) + row.seconds / 3600);
    }
    for (const person of rows.values()) {
      // All time starts each person at their first timer.
      if (leave.has(`${person.id} ${day}`) || (!input.from && day < firstDay.get(person.id)!)) continue;
      person.days++;
      person.paid += workDay.paid;
      person.accounted += Math.min(worked.get(person.id) ?? 0, workDay.paid);
    }
  }

  const people = [...rows.values()]
    .map((p) => ({ ...p, accounted: round(p.accounted), unaccounted: round(p.paid - p.accounted) }))
    .sort((a, b) => b.unaccounted - a.unaccounted);
  const sum = (key: "paid" | "accounted" | "unaccounted") => round(people.reduce((n, p) => n + p[key], 0));

  return {
    ...workDay,
    through,
    people,
    totals: { paid: sum("paid"), accounted: sum("accounted"), unaccounted: sum("unaccounted") },
    notTracking: input.people.filter((p) => !recent.has(p.id)).map((p) => p.name).sort(),
  };
}
