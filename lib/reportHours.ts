// Man-hours for every project at once. Calling the get_project_man_hours database
// function per project overloaded the database. It differs from that function in two
// ways, because a timer runs for as long as a task sits in progress: someone with
// several running at once has the time split between them (see share), and forgotten
// timers on tasks with no planned days are limited (see unplannedMs).
import { addDaysToDateOnly, getProjectLocalDate, getProjectTimeSettings, projectLocalDateTimeToUtc, type ProjectTimeSettings } from "@/lib/projectDateTime";

const DAY = 86_400_000;
export const FORGOTTEN_AFTER_DAYS = 3;

type Span = [start: number, end: number];

/** The part of [start, end) that falls inside one day's working hours. */
const within = (spans: Span[], start: number, end: number, day: string, opensAt: string, closesAt: string, timeZone: string) => {
  try {
    const opens = Math.max(start, projectLocalDateTimeToUtc(day, opensAt, timeZone).getTime());
    const closes = Math.min(end, projectLocalDateTimeToUtc(day, closesAt, timeZone).getTime());
    if (closes > opens) spans.push([opens, closes]);
  } catch {
    // a clock change can make that local time not exist
  }
};

/**
 * A timer on a task with no planned days runs day and night, and many are never
 * stopped. Up to a day it counts as recorded; longer than that, only weekday
 * working hours; still running after a few days, not at all.
 */
function unplanned(spans: Span[], start: number, end: number, session: { started_at: string; ended_at: string | null }, project: ProjectTimeSettings | undefined, now: number) {
  if (!(end > start)) return;
  const began = new Date(session.started_at).getTime();
  if (!session.ended_at && now - began > FORGOTTEN_AFTER_DAYS * DAY) return;
  const length = (session.ended_at ? new Date(session.ended_at).getTime() : now) - began;
  if (length <= DAY || !project) return void spans.push([start, end]);
  const last = getProjectLocalDate(project.timeZone, new Date(end));
  for (let day = getProjectLocalDate(project.timeZone, new Date(start)); day <= last; day = addDaysToDateOnly(day, 1)) {
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) within(spans, start, end, day, project.normalWorkdayStart, project.normalWorkdayEnd, project.timeZone);
  }
}

/** One person's running tasks: each stretch of time is divided between those running in it. */
function share(spans: { taskId: string; start: number; end: number }[], add: (taskId: string, ms: number) => void) {
  const edges = spans.flatMap((s) => [{ at: s.start, taskId: s.taskId, change: 1 }, { at: s.end, taskId: s.taskId, change: -1 }]).sort((a, b) => a.at - b.at);
  const running = new Map<string, number>();
  let count = 0;
  let previous = 0;
  for (const edge of edges) {
    if (count && edge.at > previous) {
      for (const [taskId, times] of running) add(taskId, ((edge.at - previous) * times) / count);
    }
    previous = edge.at;
    count += edge.change;
    const left = (running.get(edge.taskId) ?? 0) + edge.change;
    if (left) running.set(edge.taskId, left);
    else running.delete(edge.taskId);
  }
}

export type HoursInput = {
  sessions: { task_id: string; project_id: string; assignee_id: string | null; started_at: string; ended_at: string | null }[];
  schedules: { task_id: string; effective_from: string }[];
  workingDates: { task_id: string; work_date: string }[];
  extensions: { task_id: string; work_date: string; extended_until_local_time: string }[];
  projects: { id: string; time_zone: string | null; normal_workday_start: string | null; normal_workday_end: string | null }[];
  /** When each task was first sent back; time after that is counted as rework too. */
  sentBackAt?: Map<string, number>;
};

/** Seconds per task, and per person on each task, inside [from, to). */
export function computeHours(input: HoursInput, from: number, to: number) {
  const settings = new Map(
    input.projects.map((p) => [p.id, getProjectTimeSettings({ timeZone: p.time_zone, normalWorkdayStart: p.normal_workday_start, normalWorkdayEnd: p.normal_workday_end })]),
  );
  const startsScheduleAt = new Map(input.schedules.map((s) => [s.task_id, new Date(s.effective_from).getTime()]));
  const extended = new Map(input.extensions.map((e) => [`${e.task_id} ${e.work_date}`, e.extended_until_local_time]));
  const days = new Map<string, string[]>();
  for (const d of input.workingDates) (days.get(d.task_id) ?? days.set(d.task_id, []).get(d.task_id)!).push(d.work_date);

  const personSpans = new Map<string, { taskId: string; start: number; end: number }[]>();
  const byTask = new Map<string, number>();
  const reworkByTask = new Map<string, number>();
  const byPerson: { userId: string; taskId: string; seconds: number; reworkSeconds: number }[] = [];
  const addTo = (map: Map<string, number>, key: string, value: number) => map.set(key, (map.get(key) ?? 0) + value);
  /** Cuts a stretch of time at the moment the task was first sent back. */
  const split = (taskId: string, [a, b]: Span) => {
    const at = input.sentBackAt?.get(taskId) ?? Number.POSITIVE_INFINITY;
    const parts: { start: number; end: number; redo: boolean }[] = [];
    if (a < at) parts.push({ start: a, end: Math.min(b, at), redo: false });
    if (b > at) parts.push({ start: Math.max(a, at), end: b, redo: true });
    return parts;
  };
  const addTask = (taskId: string, redo: boolean, ms: number) => {
    addTo(byTask, taskId, ms / 1000);
    if (redo) addTo(reworkByTask, taskId, ms / 1000);
  };

  for (const session of input.sessions) {
    const start = Math.max(new Date(session.started_at).getTime(), from);
    const end = Math.min(session.ended_at ? new Date(session.ended_at).getTime() : to, to);
    if (!(end > start)) continue;

    const effective = startsScheduleAt.get(session.task_id);
    const project = settings.get(session.project_id);
    const spans: Span[] = [];
    if (effective === undefined) unplanned(spans, start, end, session, project, to);
    else {
      // Time before the schedule began counts as unplanned; after it, only on the chosen days.
      unplanned(spans, start, Math.min(end, effective), session, project, to);
      const after = Math.max(start, effective);
      if (project && end > after) {
        for (const day of days.get(session.task_id) ?? []) {
          // Skip days nowhere near the session before doing any time zone work.
          const rough = Date.parse(`${day}T00:00:00Z`);
          if (rough > end + 172_800_000 || rough < after - 172_800_000) continue;
          within(spans, after, end, day, project.normalWorkdayStart, extended.get(`${session.task_id} ${day}`) ?? project.normalWorkdayEnd, project.timeZone);
        }
      }
    }

    // A person who has since been removed cannot be told apart, so their time is not split.
    const parts = spans.flatMap((span) => split(session.task_id, span));
    if (!session.assignee_id) for (const part of parts) addTask(session.task_id, part.redo, part.end - part.start);
    else if (parts.length) {
      const mine = personSpans.get(session.assignee_id) ?? personSpans.set(session.assignee_id, []).get(session.assignee_id)!;
      // The key keeps first-time work and rework apart while the time is shared out.
      for (const part of parts) mine.push({ taskId: `${part.redo ? 1 : 0}${session.task_id}`, start: part.start, end: part.end });
    }
  }

  for (const [userId, spans] of personSpans) {
    const tasks = new Map<string, { seconds: number; reworkSeconds: number }>();
    share(spans, (key, ms) => {
      const taskId = key.slice(1);
      const row = tasks.get(taskId) ?? tasks.set(taskId, { seconds: 0, reworkSeconds: 0 }).get(taskId)!;
      row.seconds += ms / 1000;
      if (key[0] === "1") row.reworkSeconds += ms / 1000;
      addTask(taskId, key[0] === "1", ms);
    });
    for (const [taskId, row] of tasks) byPerson.push({ userId, taskId, ...row });
  }
  return { byTask, reworkByTask, byPerson };
}
