// Server only. Turns the raw records into everything the performance pages show.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dayOf } from "@/lib/companyDay";
import { fetchAllRows } from "@/lib/fetchAll";
import { hiddenUserIds } from "@/lib/hiddenUsers";
import { computeHours, type HoursInput } from "@/lib/reportHours";
import { buildExtra } from "@/lib/performanceExtra";
import { normalizeStatus, STATUS_KEYS } from "@/lib/statusConfig";
import { isFmcTeam, isMonitoringAccount, jobTitle } from "@/lib/team";

export const PERIODS = ["today", "week", "month", "quarter", "year", "all"] as const;
export type Period = (typeof PERIODS)[number];

const DAY = 86_400_000;
const startOfDay = (day: string) => new Date(`${day}T00:00:00+05:30`).getTime();
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const mondayOf = (day: string) => addDays(day, -((weekday(day) + 6) % 7));
/** Working days after `from`, up to and including `to`. Zero when `to` is not later. */
function weekdaysBetween(from: string, to: string) {
  let count = 0;
  for (let day = addDays(from, 1); day <= to && count < 400; day = addDays(day, 1)) if (![0, 6].includes(weekday(day))) count++;
  return count;
}
const WORKDAY_HOURS = 8;

function periodStart(period: Period, today: string) {
  if (period === "all") return null;
  if (period === "today") return today;
  if (period === "week") return mondayOf(today);
  if (period === "month") return `${today.slice(0, 7)}-01`;
  if (period === "year") return `${today.slice(0, 4)}-01-01`;
  const month = Math.floor((Number(today.slice(5, 7)) - 1) / 3) * 3 + 1;
  return `${today.slice(0, 4)}-${String(month).padStart(2, "0")}-01`;
}

const round = (n: number) => Math.round(n * 10) / 10;
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const push = <K, V>(map: Map<K, V[]>, key: K, value: V) => (map.get(key) ?? map.set(key, []).get(key)!).push(value);
const sendsBack = (log: { from_status: string | null; to_status: string | null }) =>
  ["done", "in_review", "draft_review"].includes(log.from_status ?? "") && ["todo", "in_progress"].includes(log.to_status ?? "");

type Task = {
  id: string; title: string | null; status: string | null; project_id: string; assigned_to: string | null;
  created_at: string | null; completed_at: string | null; end_date: string | null;
};
type Log = { task_id: string; from_status: string | null; to_status: string | null; user_id: string | null; created_at: string };

/** `fmcOnly` keeps our own company's people and the tasks they are on. */
export async function buildReport(db: SupabaseClient, period: Period, fmcOnly = false) {
  const now = Date.now();
  const today = dayOf(now);
  const from = periodStart(period, today);
  const fromTime = from ? startOfDay(from) : 0;
  const inPeriod = (value: string | null | undefined) => Boolean(value) && new Date(value!).getTime() >= fromTime;
  // The timesheet always needs the last seven days, however short the period.
  const hoursFrom = from && from > addDays(today, -6) ? addDays(today, -6) : from;
  let setupNeeded = false;

  async function all<T>(table: string, columns: string, order = "id", filter?: (query: any) => any) {
    const result = await fetchAllRows<T>(() => {
      const query = db.from(table).select(columns);
      return (filter ? filter(query) : query).order(order);
    });
    if (result.error) throw new Error(`${table}: ${result.error.message}`);
    return result.data ?? [];
  }
  /** Tables added by performance_module.sql: empty until it has been run. */
  async function optional<T>(table: string, columns: string, order: string) {
    try {
      return await all<T>(table, columns, order);
    } catch {
      setupNeeded = true;
      return [] as T[];
    }
  }

  const [everyone, projects, tasks, extra, logs, sessions, blockers, updates, planned] = await Promise.all([
    all<{ id: string; name: string | null; job_role: string | null; email: string | null }>("users", "id, name, job_role, email"),
    all<HoursInput["projects"][number] & { name: string; start_date: string | null; end_date: string | null; is_active: boolean | null; is_completed: boolean | null }>(
      "projects", "id, name, start_date, end_date, is_active, is_completed, time_zone, normal_workday_start, normal_workday_end"),
    all<Task>("tasks", "id, title, status, project_id, assigned_to, created_at, completed_at, end_date"),
    all<{ task_id: string; user_id: string }>("task_assignees", "task_id, user_id"),
    all<Log>("task_logs", "task_id, from_status, to_status, user_id, created_at"),
    all<{ task_id: string; project_id: string; started_at: string; ended_at: string | null }>(
      "task_work_sessions", "task_id, project_id, started_at, ended_at"),
    all<{ id: string; task_id: string; title: string; created_at: string; due_at: string | null }>(
      "task_dependencies", "id, task_id, title, created_at, due_at", "id", (q) => q.eq("status", "pending")),
    all<{ task_id: string; user_id: string; created_at: string }>("task_updates", "task_id, user_id, created_at", "id",
      (q) => (from ? q.gte("created_at", new Date(fromTime).toISOString()) : q)),
    all<{ task_id: string; work_date: string }>("task_working_dates", "task_id, work_date", "id",
      (q) => q.gte("work_date", mondayOf(today)).lte("work_date", addDays(today, 27))),
  ]);
  const [assigneeSessions, schedules, workingDates, extensions] = await Promise.all([
    all<HoursInput["sessions"][number]>("task_assignee_work_sessions", "task_id, project_id, assignee_id, started_at, ended_at", "id",
      (q) => (hoursFrom ? q.or(`ended_at.is.null,ended_at.gt.${new Date(startOfDay(hoursFrom)).toISOString()}`) : q)),
    all<HoursInput["schedules"][number]>("task_work_schedules", "task_id, effective_from", "task_id"),
    all<HoursInput["workingDates"][number]>("task_working_dates", "task_id, work_date", "id",
      (q) => (hoursFrom ? q.gte("work_date", addDays(hoursFrom, -1)) : q).lte("work_date", addDays(today, 1))),
    all<HoursInput["extensions"][number]>("task_workday_extensions", "task_id, work_date, extended_until_local_time", "id",
      (q) => q.is("cancelled_at", null)),
  ]);
  const [departments, estimates, reasons, daysOff, settings, checklist] = await Promise.all([
    optional<{ user_id: string; department: string }>("user_departments", "user_id, department", "user_id"),
    optional<{ task_id: string; hours: number }>("task_estimates", "task_id, hours", "task_id"),
    optional<{ task_id: string; reason: string }>("task_rework_reasons", "task_id, reason", "task_id"),
    optional<{ id: string; user_id: string | null; day: string }>("days_off", "id, user_id, day", "id"),
    optional<{ hourly_cost: number | null }>("performance_settings", "hourly_cost", "id"),
    optional<{ user_id: string; day: string; done: boolean }>("checklist_items", "user_id, day, done", "id"),
  ]);
  const [decisions, meetings, actions, finances, owners] = await Promise.all([
    optional<{ id: string; title: string; owner_id: string | null; due: string | null; done: boolean; created_at: string }>("decisions", "id, title, owner_id, due, done, created_at", "id"),
    optional<{ id: string; title: string; held_on: string; notes: string }>("meetings", "id, title, held_on, notes", "id"),
    optional<{ id: string; meeting_id: string; title: string; owner_id: string | null; due: string | null; done: boolean }>("meeting_actions", "id, meeting_id, title, owner_id, due, done", "id"),
    optional<{ project_id: string; contract_value: number | null; budget_hours: number | null }>("project_finances", "project_id, contract_value, budget_hours", "project_id"),
    optional<{ dependency_id: string; owner_id: string }>("blocker_owners", "dependency_id, owner_id", "dependency_id"),
  ]);
  const ownerOf = new Map(owners.map((o) => [o.dependency_id, o.owner_id]));

  const hidden = await hiddenUserIds(db);
  const users = everyone.filter((u) => !hidden.has(u.id));
  const liveProjects = projects.filter((p) => p.is_active !== false);
  const projectById = new Map(liveProjects.map((p) => [p.id, p]));
  // A task only hidden people worked on leaves every count.
  const workers = new Map<string, string[]>();
  for (const row of extra) push(workers, row.task_id, row.user_id);
  const idsOn = (t: Task) => [...(t.assigned_to ? [t.assigned_to] : []), ...(workers.get(t.id) ?? [])];
  const onlyHidden = (t: Task) => {
    const ids = idsOn(t);
    return ids.length > 0 && ids.every((id) => hidden.has(id));
  };
  const measured = users.filter((u) => !isMonitoringAccount(u.job_role) && (!fmcOnly || isFmcTeam(u)));
  const measuredIds = new Set(measured.map((u) => u.id));
  const liveTasks = tasks.filter(
    (t) => projectById.has(t.project_id) && !onlyHidden(t) && (!fmcOnly || idsOn(t).some((id) => measuredIds.has(id))),
  );
  const taskById = new Map(liveTasks.map((t) => [t.id, t]));
  const userName = new Map(users.map((u) => [u.id, u.name?.trim() || "Unnamed"]));
  const estimate = new Map(estimates.map((e) => [e.task_id, Number(e.hours)]));
  const reason = new Map(reasons.map((r) => [r.task_id, r.reason]));

  const assignees = new Map<string, Set<string>>();
  const addAssignee = (taskId: string, userId: string) => (assignees.get(taskId) ?? assignees.set(taskId, new Set()).get(taskId)!).add(userId);
  for (const task of liveTasks) if (task.assigned_to) addAssignee(task.id, task.assigned_to);
  for (const row of extra) if (taskById.has(row.task_id)) addAssignee(row.task_id, row.user_id);
  const namesFor = (taskId: string) => [...(assignees.get(taskId) ?? [])].map((id) => userName.get(id)).filter(Boolean).join(", ") || "Unassigned";

  const isDone = (t: Task) => normalizeStatus(t.status) === "done" || Boolean(t.completed_at);
  const isLate = (t: Task) => !isDone(t) && Boolean(t.end_date) && t.end_date!.slice(0, 10) < today;

  const logsByTask = new Map<string, Log[]>();
  for (const log of logs) if (taskById.has(log.task_id)) push(logsByTask, log.task_id, log);
  for (const list of logsByTask.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at));
  const everSentBack = new Set<string>();
  const sentBack: Log[] = [];
  for (const list of logsByTask.values()) {
    for (const log of list) {
      if (!sendsBack(log)) continue;
      everSentBack.add(log.task_id);
      if (inPeriod(log.created_at)) sentBack.push(log);
    }
  }
  const sentBackAt = new Map<string, number>();
  for (const [taskId, list] of logsByTask) {
    const first = list.find(sendsBack);
    if (first) sentBackAt.set(taskId, new Date(first.created_at).getTime());
  }
  const counted = computeHours({ sessions: assigneeSessions, schedules, workingDates, extensions, projects: liveProjects, sentBackAt }, fromTime, now);
  const inHours = (map: Map<string, number>) => new Map([...map].filter(([id]) => taskById.has(id)).map(([id, seconds]) => [id, seconds / 3600]));
  const taskHours = inHours(counted.byTask);
  const reworkHours = inHours(counted.reworkByTask);
  // Project money and earned value compare all the work done with all the hours, whatever the period.
  const everyHour = fromTime ? inHours(computeHours({ sessions: assigneeSessions, schedules, workingDates, extensions, projects: liveProjects, sentBackAt }, 0, now).byTask) : taskHours;
  const personTaskHours = counted.byPerson
    .filter((r) => taskById.has(r.taskId))
    .map((r) => ({ userId: r.userId, taskId: r.taskId, hours: r.seconds / 3600, rework: r.reworkSeconds / 3600 }));

  const completed = liveTasks.filter((t) => inPeriod(t.completed_at));
  const onTime = (t: Task) => Boolean(t.end_date) && dayOf(t.completed_at!) <= t.end_date!.slice(0, 10);
  const hourlyCost = settings[0]?.hourly_cost == null ? null : Number(settings[0].hourly_cost);

  // Time spent redoing work, plus the share of the rest that ran over its estimate.
  const lostShare = (row: { taskId: string; hours: number; rework: number }) => {
    const est = estimate.get(row.taskId);
    const total = taskHours.get(row.taskId) ?? 0;
    return row.rework + (est && total > est ? (row.hours - row.rework) * ((total - est) / total) : 0);
  };

  // Hours saved by finishing early. With an estimate it is the estimate minus the hours used.
  // Without one it is the working days left before the due date, never more than the unused part of the time the task was given.
  const savedOn = (t: Task) => {
    const total = everyHour.get(t.id) ?? 0;
    // Finishing with no time tracked at all is not a saving, it is missing data.
    if (total <= 0) return 0;
    const est = estimate.get(t.id);
    const sharers = Math.max(1, assignees.get(t.id)?.size ?? 1);
    if (est) return Math.max(0, est - total) / sharers;
    if (!t.end_date || !t.completed_at || !t.created_at) return 0;
    const due = t.end_date.slice(0, 10);
    const early = weekdaysBetween(dayOf(t.completed_at), due);
    const given = Math.max(1, weekdaysBetween(dayOf(t.created_at), due));
    // The time given, less what was really used, so a quick task cannot claim a whole calendar of savings.
    const unused = Math.max(0, given * WORKDAY_HOURS - total);
    return Math.min(early * WORKDAY_HOURS, unused) / sharers;
  };

  // Hours lost to being overdue. Each working day, a person's 8 hours are shared out between the tasks they had open,
  // and the share belonging to tasks already past their due date is lost. So 200 overdue tasks cost at most one workday a day.
  const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / DAY);
  const todayNumber = dayNumber(today);
  const holidayNumbers = new Set(daysOff.filter((d) => !d.user_id).map((d) => dayNumber(d.day)));
  const overdueHoursFor = (tasks: Task[], off: Set<string>) => {
    const dated = tasks.filter((t) => t.created_at && (!isDone(t) || t.completed_at));
    if (!dated.length) return 0;
    const start = from ? dayNumber(from) : Math.min(...dated.map((t) => dayNumber(dayOf(t.created_at!))));
    const length = todayNumber - start + 1;
    if (length <= 0) return 0;
    const open = new Array<number>(length).fill(0);
    const late = new Array<number>(length).fill(0);
    for (const t of dated) {
      const first = Math.max(start, dayNumber(dayOf(t.created_at!)));
      const last = t.completed_at ? Math.min(todayNumber, dayNumber(dayOf(t.completed_at)) - 1) : todayNumber;
      const due = t.end_date ? dayNumber(t.end_date.slice(0, 10)) : null;
      for (let d = first; d <= last; d++) {
        open[d - start]++;
        if (due !== null && due < d) late[d - start]++;
      }
    }
    const offNumbers = new Set([...off].map(dayNumber));
    let lost = 0;
    for (let i = 0; i < length; i++) {
      const d = start + i;
      if (![1, 2, 3, 4, 5].includes((d + 4) % 7) || holidayNumbers.has(d) || offNumbers.has(d) || !open[i]) continue;
      lost += WORKDAY_HOURS * (late[i] / open[i]);
    }
    return lost;
  };

  const departmentOf = new Map(departments.map((d) => [d.user_id, d.department]));
  const openSessionSince = new Map(sessions.filter((s) => !s.ended_at).map((s) => [s.task_id, s.started_at]));
  const nextDays = Array.from({ length: 14 }, (_, i) => addDays(today, i)).filter((d) => ![0, 6].includes(weekday(d)));
  const holidays = new Set(daysOff.filter((d) => !d.user_id).map((d) => d.day));

  const people = measured.map((user) => {
    const mine = liveTasks.filter((t) => assignees.get(t.id)?.has(user.id));
    const done = mine.filter((t) => inPeriod(t.completed_at));
    const dated = done.filter((t) => t.end_date);
    const hours = personTaskHours.filter((h) => h.userId === user.id);
    const movedToday = logs.filter((l) => l.user_id === user.id && dayOf(l.created_at) === today && taskById.has(l.task_id));
    const list = checklist.filter((c) => c.user_id === user.id && c.day === today);
    const open = mine.filter((t) => !isDone(t));
    const openIds = new Set(open.map((t) => t.id));
    const load = new Map<string, number>();
    for (const row of planned) if (row.work_date >= today && openIds.has(row.task_id)) load.set(row.work_date, (load.get(row.work_date) ?? 0) + 1);
    const off = new Set(daysOff.filter((d) => d.user_id === user.id).map((d) => d.day));
    const available = nextDays.filter((d) => !holidays.has(d) && !off.has(d));
    return {
      id: user.id,
      name: userName.get(user.id)!,
      department: departmentOf.get(user.id)?.trim() || jobTitle(user.job_role) || "No department",
      open: open.length,
      overdue: open.filter(isLate).length,
      done: done.length,
      onTime: percent(dated.filter(onTime).length, dated.length),
      early: dated.filter((t) => dayOf(t.completed_at!) < t.end_date!.slice(0, 10)).length,
      onDay: dated.filter((t) => dayOf(t.completed_at!) === t.end_date!.slice(0, 10)).length,
      finishedLate: dated.filter((t) => !onTime(t)).length,
      firstTime: percent(done.filter((t) => !everSentBack.has(t.id)).length, done.length),
      sentBack: new Set(sentBack.filter((l) => assignees.get(l.task_id)?.has(user.id)).map((l) => l.task_id)).size,
      hours: round(hours.reduce((sum, h) => sum + h.hours, 0)),
      lostHours: round(hours.reduce((sum, h) => sum + lostShare(h), 0)),
      overdueHours: round(overdueHoursFor(mine, off)),
      savedHours: round(done.reduce((sum, t) => sum + savedOn(t), 0)),
      tasks: mine.length,
      score: null as number | null,
      today: {
        finished: mine.filter((t) => t.completed_at && dayOf(t.completed_at) === today).map((t) => t.title ?? "Untitled"),
        moved: movedToday.length,
        updates: updates.filter((u) => u.user_id === user.id && dayOf(u.created_at) === today).length,
        working: open.filter((t) => normalizeStatus(t.status) === "in_progress").map((t) => t.title ?? "Untitled"),
        inReview: open.filter((t) => ["draft_review", "in_review"].includes(normalizeStatus(t.status))).map((t) => t.title ?? "Untitled"),
        checklist: list.length ? `${list.filter((c) => c.done).length}/${list.length}` : null,
      },
      capacity: {
        available: available.length,
        planned: available.filter((d) => load.has(d)).length,
        busiest: Math.max(0, ...load.values()),
      },
    };
  }).filter((p) => p.open || p.done || p.hours || p.sentBack || p.today.moved || p.today.updates || p.today.checklist);

  // "HR Lead" and "HR LEAD" are one department.
  const spelling = new Map<string, string>();
  for (const person of people) {
    const key = person.department.toLowerCase().replace(/\s+/g, " ");
    person.department = spelling.get(key) ?? spelling.set(key, person.department).get(key)!;
  }

  // Score out of 100: delivery 40, first-time approval 35, volume against the busiest peer 25.
  // Delivery counts tasks still overdue as misses, so doing one task well does not hide a long list of late ones.
  // Someone needs MIN_FINISHED finished tasks, and a score built on few tasks leans towards the team average.
  const MIN_FINISHED = 5;
  const BLEND_TASKS = 5;
  const ranked = people.filter((p) => p.done >= MIN_FINISHED);
  const rawScore = new Map<string, number>();
  for (const person of ranked) {
    const dated = person.early + person.onDay + person.finishedLate;
    if (dated + person.overdue === 0) continue;
    const delivery = ((person.early + person.onDay) / (dated + person.overdue)) * 100;
    // A department of one or two has no real peers to compare with, so the whole team is the yardstick.
    const peers = ranked.filter((p) => p.department === person.department);
    const most = Math.max(1, ...(peers.length >= 3 ? peers : ranked).map((p) => p.done));
    rawScore.set(person.id, delivery * 0.4 + (person.firstTime ?? 0) * 0.35 + (person.done / most) * 25);
  }
  const average = rawScore.size ? [...rawScore.values()].reduce((n, v) => n + v, 0) / rawScore.size : 0;
  for (const person of people) {
    const raw = rawScore.get(person.id);
    if (raw === undefined) continue;
    const weight = person.done / (person.done + BLEND_TASKS);
    person.score = Math.round(raw * weight + average * (1 - weight));
  }

  // Earned against actual hours, on finished tasks that have an estimate.
  const byDepartment = new Map<string, { earned: number; actual: number }>();
  for (const row of personTaskHours) {
    const est = estimate.get(row.taskId);
    const total = taskHours.get(row.taskId) ?? 0;
    const person = people.find((p) => p.id === row.userId);
    if (!est || !total || !person || !inPeriod(taskById.get(row.taskId)!.completed_at)) continue;
    const sum = byDepartment.get(person.department) ?? { earned: 0, actual: 0 };
    byDepartment.set(person.department, { earned: sum.earned + est * (row.hours / total), actual: sum.actual + row.hours });
  }

  const fourWeeksAgo = now - 28 * DAY;
  const projectRows = liveProjects.map((project) => {
    const list = liveTasks.filter((t) => t.project_id === project.id);
    const doneCount = list.filter(isDone).length;
    const open = list.length - doneCount;
    const late = list.filter(isLate).length;
    const recent = list.filter((t) => t.completed_at && new Date(t.completed_at).getTime() >= fourWeeksAgo).length;
    const actual = percent(doneCount, list.length);
    const start = project.start_date ? startOfDay(project.start_date.slice(0, 10)) : null;
    const end = project.end_date ? startOfDay(project.end_date.slice(0, 10)) : null;
    const expected = start !== null && end !== null && end > start ? Math.round(Math.min(1, Math.max(0, (now - start) / (end - start))) * 100) : null;
    const variance = expected !== null && actual !== null ? actual - expected : null;
    const finish = open && recent ? dayOf(now + (open / (recent / 4)) * 7 * DAY) : null;
    const health = (open && late / open > 0.25) || (variance !== null && variance < -25) ? "Red" : late || (variance !== null && variance < -10) ? "Amber" : "Green";
    return {
      id: project.id, name: project.name, completed: Boolean(project.is_completed), total: list.length, open, late,
      expected, actual, variance, health, due: project.end_date?.slice(0, 10) ?? null, finish, recent,
      confidence: recent >= 10 ? "High" : recent >= 4 ? "Medium" : "Low",
      hours: round(list.reduce((sum, t) => sum + (taskHours.get(t.id) ?? 0), 0)),
    };
  }).filter((p) => p.total > 0 && !p.completed);

  const taskRef = (t: Task) => ({
    taskId: t.id, projectId: t.project_id, title: t.title ?? "Untitled", project: projectById.get(t.project_id)!.name, who: namesFor(t.id),
    whoIds: [...(assignees.get(t.id) ?? [])],
  });
  const age = (iso: string) => Math.floor((now - new Date(iso).getTime()) / DAY);

  const stages = new Map<string, number[]>();
  const waiting: (ReturnType<typeof taskRef> & { days: number; stage: string })[] = [];
  for (const [taskId, list] of logsByTask) {
    const task = taskById.get(taskId)!;
    list.forEach((log, i) => {
      const stage = log.to_status;
      if (!stage || stage === "done") return;
      const next = list[i + 1];
      if (next) {
        if (inPeriod(next.created_at)) push(stages, stage, (new Date(next.created_at).getTime() - new Date(log.created_at).getTime()) / DAY);
      } else if (["in_review", "draft_review"].includes(stage) && normalizeStatus(task.status) === stage && age(log.created_at) >= 2) {
        waiting.push({ ...taskRef(task), days: age(log.created_at), stage });
      }
    });
  }

  const thisWeek = mondayOf(today);
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(thisWeek, (i - 7) * 7)).map((start) => ({
    week: start.slice(5),
    done: liveTasks.filter((t) => t.completed_at && mondayOf(dayOf(t.completed_at)) === start).length,
  }));

  const estimated = completed.filter((t) => estimate.has(t.id) && (taskHours.get(t.id) ?? 0) > 0);
  const earned = estimated.reduce((sum, t) => sum + estimate.get(t.id)!, 0);
  const actualOnEstimated = estimated.reduce((sum, t) => sum + taskHours.get(t.id)!, 0);
  const openTasks = liveTasks.filter((t) => !isDone(t));
  const lostHours = round(people.reduce((sum, p) => sum + p.lostHours, 0));

  return {
    period,
    from,
    today,
    setupNeeded,
    hourlyCost,
    totals: {
      completed: completed.length,
      onTime: percent(completed.filter((t) => t.end_date && onTime(t)).length, completed.filter((t) => t.end_date).length),
      overdue: openTasks.filter(isLate).length,
      hours: round([...taskHours.values()].reduce((sum, h) => sum + h, 0)),
      reworkRate: percent(completed.filter((t) => everSentBack.has(t.id)).length, completed.length),
      reworkHours: round([...reworkHours.values()].reduce((sum, h) => sum + h, 0)),
      blockers: blockers.filter((b) => taskById.has(b.task_id)).length,
      lostHours,
      overdueHours: round(people.reduce((sum, p) => sum + p.overdueHours, 0)),
      savedHours: round(people.reduce((sum, p) => sum + p.savedHours, 0)),
      efficiency: percent(earned, actualOnEstimated),
      estimatedTasks: estimated.length,
      undated: liveTasks.filter((t) => isDone(t) && !t.completed_at).length,
    },
    people,
    departmentHours: [...byDepartment].map(([name, h]) => ({ name, earned: round(h.earned), actual: round(h.actual) })),
    // People with no tasks and no activity, who are not in `people`.
    idle: measured.filter((u) => !people.some((p) => p.id === u.id)).map((u) => userName.get(u.id)!),
    projects: projectRows,
    weeks,
    byStatus: STATUS_KEYS.map((key) => ({ key, count: liveTasks.filter((t) => normalizeStatus(t.status) === key).length })),
    stages: STATUS_KEYS.filter((k) => stages.has(k)).map((key) => {
      const values = stages.get(key)!;
      return { key, days: round(values.reduce((a, b) => a + b, 0) / values.length), samples: values.length };
    }),
    rework: sentBack
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 200)
      .map((l) => ({
        ...taskRef(taskById.get(l.task_id)!), date: dayOf(l.created_at), from: l.from_status!, to: l.to_status!,
        reason: reason.get(l.task_id) ?? "", hours: round(taskHours.get(l.task_id) ?? 0),
      })),
    blockers: blockers.filter((b) => taskById.has(b.task_id))
      .map((b) => ({
        ...taskRef(taskById.get(b.task_id)!), id: b.id, waitingFor: b.title, days: age(b.created_at), due: b.due_at?.slice(0, 10) ?? null,
        ownerId: ownerOf.get(b.id) ?? "",
      }))
      .sort((a, b) => b.days - a.days),
    late: openTasks.filter(isLate)
      .map((t) => ({ ...taskRef(t), days: Math.round((startOfDay(today) - startOfDay(t.end_date!.slice(0, 10))) / DAY), status: normalizeStatus(t.status) }))
      .sort((a, b) => b.days - a.days),
    waiting: waiting.sort((a, b) => b.days - a.days),
    stuck: [...openSessionSince]
      .filter(([id, since]) => taskById.has(id) && age(since) >= 3)
      .map(([id, since]) => ({ ...taskRef(taskById.get(id)!), days: age(since) }))
      .sort((a, b) => b.days - a.days),
    ...buildExtra({
      today, now, from, tasks: liveTasks, logs: logsByTask, everSentBack, assignees, people,
      projects: liveProjects.filter((p) => !p.is_completed), planned, daysOff,
      hoursInput: { sessions: assigneeSessions.filter((s) => taskById.has(s.task_id)), schedules, workingDates, extensions, projects: liveProjects, sentBackAt },
    }),
    decisions: decisions
      .map((d) => ({ ...d, owner: d.owner_id ? userName.get(d.owner_id) ?? "" : "" }))
      .sort((a, b) => Number(a.done) - Number(b.done) || b.created_at.localeCompare(a.created_at)),
    meetings: meetings
      .sort((a, b) => b.held_on.localeCompare(a.held_on))
      .map((m) => ({ ...m, actions: actions.filter((a) => a.meeting_id === m.id).map((a) => ({ ...a, owner: a.owner_id ? userName.get(a.owner_id) ?? "" : "" })) })),
    finances: liveProjects.filter((p) => !p.is_completed).map((p) => {
      const list = liveTasks.filter((t) => t.project_id === p.id);
      const row = finances.find((f) => f.project_id === p.id);
      return {
        id: p.id, name: p.name,
        contract: row?.contract_value == null ? null : Number(row.contract_value),
        budget: row?.budget_hours == null ? null : Number(row.budget_hours),
        done: percent(list.filter(isDone).length, list.length),
        hours: round(list.reduce((sum, t) => sum + (everyHour.get(t.id) ?? 0), 0)),
      };
    }).sort((a, b) => a.name.localeCompare(b.name)),
    openTasks: openTasks.map((t) => ({ taskId: t.id, label: `${t.title ?? "Untitled"} (${projectById.get(t.project_id)!.name})` })),
    // For the setup screen.
    users: users.map((u) => ({ id: u.id, name: userName.get(u.id)!, jobRole: jobTitle(u.job_role), department: departmentOf.get(u.id) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    estimates: openTasks
      .filter((t) => normalizeStatus(t.status) !== "todo" || estimate.has(t.id))
      // Newest first, or today's work ends up under months of old tasks.
      .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
      .map((t) => ({ ...taskRef(t), hours: estimate.get(t.id) ?? null })),
    daysOff: daysOff.filter((d) => d.day >= today)
      .map((d) => ({ id: d.id, day: d.day, who: d.user_id ? userName.get(d.user_id) ?? "" : "Everyone" }))
      .sort((a, b) => a.day.localeCompare(b.day)),
  };
}

export type Report = Awaited<ReturnType<typeof buildReport>>;
