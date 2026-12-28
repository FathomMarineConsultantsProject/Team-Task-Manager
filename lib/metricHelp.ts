export type Help = { what: string; how: string };

const HOURS: Help = {
  what: "The time tasks spent In Progress with the timer running.",
  how: "Counted inside each task's working hours (default 9:00 to 18:00, weekdays), for the period you chose. When someone has several tasks running at once, the time is split between them. It is not a timesheet.",
};
const OVERDUE: Help = {
  what: "Open tasks whose due date has passed.",
  how: "Counts tasks that are not Done and are due before today, in projects that are active and not completed.",
};
const ON_TIME: Help = {
  what: "How many finished tasks were done by their due date.",
  how: "Finished tasks that had a due date: the ones finished on or before the due date, divided by all of them. Tasks without a due date are left out.",
};
const REWORK: Help = {
  what: "How much finished work had to be redone.",
  how: "Finished tasks that were sent back at least once, divided by all tasks finished in the period. The target is 5% or less.",
};
const EFFICIENCY: Help = {
  what: "Whether work took the time it was expected to take.",
  how: "Estimated hours divided by actual hours, on finished tasks that have both an estimate and tracked time. 100% means on estimate, above 100% means faster than estimated. Estimates are typed in Performance, Setup, Estimated hours. Until some are entered there is nothing to compare, so it shows a dash.",
};
const LOST: Help = {
  what: "Time that was wasted rather than moving work forward.",
  how: "Two parts added together: the timer time spent on a task after it was sent back (redoing it), plus, for tasks that have an estimate, the share of the time that went over that estimate.",
};
const SCORE: Help = {
  what: "One number out of 100 for how someone is doing, used to compare people in the same department.",
  how: "On-time finishing counts 40% (tasks still overdue count as misses), approved first time 35%, and volume 25% (finished tasks against the busiest person in the department, or the whole team if the department has fewer than three people). It needs 5 finished tasks, and with few tasks the score stays close to the team average.",
};
const STAGE: Help = {
  what: "How long tasks sit in each stage before moving on.",
  how: "The average number of calendar days between a task entering a stage and leaving it, using the status changes that happened in this period.",
};
const PLANNED: Help = {
  what: "Where a project should be today compared with where it is.",
  how: "Planned is the share of the project's start-to-due-date time that has passed. Actual is the share of its tasks that are done. The gap between the two is the variance.",
};

export const METRIC_HELP: Record<string, Help> = {
  // Overview, hours, rework, delays
  "Tasks finished": { what: "Tasks moved to Done in the period.", how: "Counts tasks in active projects whose finish time falls inside the period, compared with the period before it." },
  "Finished today": { what: "Tasks moved to Done today.", how: "Counts tasks whose finish time is today." },
  "Finished on time": ON_TIME,
  "Overdue now": OVERDUE,
  "Overdue tasks": OVERDUE,
  "Hours tracked": HOURS,
  "Hours tracked today": HOURS,
  "Hours by person": HOURS,
  "Hours by project": HOURS,
  "Hours tracked each day": HOURS,
  "Timesheet, last 7 days": { what: "Hours each person's task timers ran, day by day.", how: "Same counting as Hours tracked, shown for the last 7 days. Darker means more hours." },
  "Rework rate": REWORK,
  "Sent back": { what: "Tasks a reviewer sent back for changes.", how: "Counts distinct tasks that had a Sent back entry in the activity log during the period." },
  "Waiting on input": { what: "Tasks that cannot move until someone supplies something.", how: "Counts open pending inputs and blockers raised on tasks. Blockers escalate: 3 days to the project lead, 7 to the manager, 14 to the CEO." },
  "Stuck in review": { what: "Work that has been waiting for a reviewer too long.", how: "Tasks that have sat in review for 2 days or more." },
  "Timers left running": { what: "Timers that are probably forgotten.", how: "Tasks whose timer has been running for 3 days or more. They inflate hours until someone stops them." },
  "Delays": { what: "Overdue tasks, listed.", how: "Open tasks past their due date, with how many days late each one is." },
  "Efficiency": EFFICIENCY,
  "Earned against actual hours": EFFICIENCY,
  "Hours spent redoing": { what: "Time spent redoing work that was sent back.", how: "Timer time logged on a task after the moment it was sent back." },
  "Lost hours": LOST,
  "Cost of lost hours": {
    what: "What the lost hours and overdue hours cost the company.",
    how: "Lost hours plus overdue hours, multiplied by the average hourly cost set in Setup. Overdue hours: each workday a person's 8 hours are shared between their open tasks, and the share held by tasks past their due date is lost. It is the company's cost of wasted time, shown so the team can see it. It is not used for pay.",
  },
  "Overdue hours": { what: "Workdays lost to tasks past their due date.", how: "Each workday a person's 8 hours are shared between the tasks they had open. The share held by tasks already past their due date counts as lost, so 200 overdue tasks cost at most one workday a day. Days off and holidays are skipped." },
  "Hours saved": { what: "Hours won by finishing before the due date.", how: "With an estimate: the estimate minus the hours used. Without one: the working days left before the due date at 8 hours a day, never more than the time the task was given minus the hours it really took. A task with no tracked time saves nothing." },
  "Where the hours went": { what: "How all tracked hours split into useful and lost work.", how: "Lost hours (redoing plus time over estimate) against the rest of the tracked hours, which count as useful work." },
  "How the hours were used": { what: "How a project's tracked hours split into useful and lost work.", how: "Same split as Where the hours went, for this project only." },
  "Rework by cause": { what: "Why work was sent back.", how: "Counts the reason chosen when a task was sent back. The line is the running share, so the few causes behind most rework stand out." },
  "Tasks sent back": { what: "The tasks that were sent back, with the reason.", how: "Lists tasks sent back in the period. Choose a reason to see its causes in the chart above." },
  "Sent back by project": { what: "Where rework happens, by project.", how: "Number of tasks sent back, grouped by project." },
  "Stage it was sent back from": { what: "Which stage rejected the work.", how: "Number of send-backs grouped by the stage the task was in when it was sent back." },
  "Average days spent in each stage": STAGE,
  "Where the time goes": STAGE,
  "Escalation by age": { what: "How long open blockers and overdue work have been waiting.", how: "Open blockers grouped by how long they have waited. Past 3 days they go to the project lead, past 7 to the manager and past 14 to the CEO." },
  "Overdue tasks by project": { what: "Which projects hold the late work.", how: "Open tasks past their due date, grouped by project." },
  "Longest overdue": { what: "The tasks that have been late the longest.", how: "Open tasks sorted by days past their due date." },
  "Active against waiting": { what: "Time a task spent being worked on against time it spent waiting.", how: "The average days tasks spend In Progress against the average days they spend in every other stage." },

  // People and scores
  "People with activity": { what: "People who did something today.", how: "A person counts if today they finished a task, changed a task's status or posted an update." },
  "No activity yet": { what: "People who have open tasks but nothing to show today.", how: "No finished task, status change or update since the start of today." },
  "What each person has done today": { what: "A running list of today's work, by person.", how: "Tasks finished, status changes and updates since the start of today." },
  "No activity yet today": { what: "People with open tasks and no activity today.", how: "No finished task, status change or update since the start of today." },
  "Scores": SCORE,
  "Compared with peers": SCORE,
  "Peer ranking": SCORE,
  "Ranking in 3D": SCORE,
  "Team in 3D": { what: "The twelve people who finished the most tasks, drawn as towers.", how: "Tower height is the number of tasks finished in the period." },
  "How the score is weighted": { what: "A what-if for the score.", how: "Move the weights to see how the ranking would change. It changes this screen only and nothing is saved." },
  "Against peers": { what: "How one person compares with their department.", how: "Their figures set against the other people in the same department. The score rules are under Scores." },
  "Tasks finished, last 8 weeks": { what: "A person's finished tasks week by week.", how: "Tasks moved to Done in each of the last 8 weeks." },
  "On-time finishing": ON_TIME,
  "Approved first time": { what: "How often work passed review without being sent back.", how: "Finished tasks that were never sent back, divided by all finished tasks." },
  "Volume": { what: "How much someone finished.", how: "Finished tasks compared with the busiest person in the same department." },
  "Department comparison": { what: "How departments compare with each other.", how: "The average of the figures for the people in each department." },
  "Departments": { what: "Which department each person is in.", how: "People are compared within their department. A blank department uses the job title." },
  "Team workload": { what: "How each person's tasks divide up.", how: "Finished, open and overdue tasks for each person." },
  "Early, on the day or late": { what: "When finished tasks landed against their due date.", how: "Finished tasks that had a due date, split into before the date, on it and after it." },
  "Tasks finished per week": { what: "Weekly output.", how: "Tasks moved to Done in each week. The forecast uses the last four weeks." },
  "Finished per week": { what: "Average weekly output lately.", how: "The change in finished tasks across the last four weeks, divided by four." },
  "Week on week": { what: "This week against last week.", how: "Where tasks stood at the end of last week and where they stand now." },

  // Projects and forecasts
  "Needs your decision": { what: "Things waiting on a senior person.", how: "Work waiting in review, projects in the red and blockers older than a week." },
  "Projects needing attention": { what: "Projects that are behind.", how: "Projects rated Red or Amber, the most overdue first." },
  "Project health": {
    what: "A traffic light for each project.",
    how: "Red when more than a quarter of the open tasks are overdue or the project is more than 25 points behind plan. Amber when anything is overdue or it is more than 10 points behind. Green otherwise.",
  },
  "Projects in 3D": { what: "Projects drawn as towers.", how: "Height is the number of tasks. Colour is the project's health." },
  "Progress and forecast": { what: "Where each project is and when it will probably finish.", how: "Planned is the share of the project's time that has passed. The forecast divides the open tasks by the weekly pace of the last four weeks. Confidence is High with 10 or more tasks finished in those weeks, Medium with 4 or more, otherwise Low." },
  "Planned against actual progress": PLANNED,
  "Planned against actual": { what: "Tasks that were due against tasks that were finished.", how: "Planned counts tasks by due date and actual counts them by finish date. The gap between the lines is the delay." },
  "Where all tasks stand": { what: "A count of every task by stage.", how: "To Do, In Progress, Draft review, In Review and Done, across all active projects." },
  "Where all tasks stand now": { what: "A count of every task by stage.", how: "To Do, In Progress, Draft review, In Review and Done, across all active projects." },
  "Cumulative flow, last 12 weeks": { what: "Where every task stood at the end of each week.", how: "Stacked counts per stage. A widening band is where work piles up." },
  "Projects at risk": { what: "Projects with a serious warning.", how: "Projects that are past their due date or forecast to finish after it." },
  "Warnings": { what: "Everything the forecast flags.", how: "Past due, Forecast late, Stalled (nothing finished in four weeks) and Behind plan (more than 10 points behind the calendar)." },
  "Warnings by kind": { what: "The warnings split by type.", how: "Counts of Past due, Forecast late, Stalled and Behind plan." },
  "Against targets": { what: "How the company is doing against three fixed goals.", how: "Finished on time should be 90% or more, rework rate 5% or less, and efficiency 100% or more. A measure with no data yet shows No data." },
  "Open tasks": { what: "Tasks that are not Done.", how: "Counts tasks in active projects that are not finished." },
  "Done %": { what: "How much of the project is finished.", how: "Done tasks divided by all tasks in the project." },
  "Project comparison": { what: "Projects side by side on one measure.", how: "Choose a measure to compare every project on it." },
  "Next two weeks": { what: "The work planned for the next two weeks.", how: "From the working dates chosen on open tasks, less weekends, leave and holidays." },
  "Next four weeks in 3D": { what: "Planned work against available days.", how: "Task-days planned for each person. Red means more than the days they have." },
  "Allocation by person and week": { what: "Planned work against available days, per week.", how: "Planned task-days, then available days after weekends, leave and holidays." },
  "Shortfall by department": { what: "Departments with more planned than they can do.", how: "Planned task-days minus available days over the four weeks." },

  // Money
  "Finances and earned value": { what: "A project's money and progress together.", how: "Contract value and budgeted hours are typed in. Cost is tracked hours times the hourly cost. A cost index under 1 means more hours were used than the finished work earned. Hours, cost and margin count all time." },
  "Earned value": { what: "Whether a project is ahead or behind on time and on hours.", how: "Earned hours are the budget times the share done. Schedule index is earned divided by planned hours. Cost index is earned divided by actual hours. Above 1.00 is ahead, below 1.00 is behind." },
  "Earned value and profit bridge": { what: "Earned value and the profit forecast for a project.", how: "See Earned value and Profit bridge below." },
  "Schedule index": { what: "Is the project on schedule?", how: "Earned hours divided by planned hours, where planned hours are the budget times the share of the project's time that has passed. Above 1.00 is ahead, below 1.00 is behind." },
  "Cost index": { what: "Is the project using hours well?", how: "Earned hours divided by actual hours. Above 1.00 means fewer hours than the finished work earned, below 1.00 means more." },
  "Hours at completion": { what: "The hours the project will use if it carries on like this.", how: "Budgeted hours divided by the cost index." },
  "Earned hours": { what: "The hours the finished work is worth.", how: "The budgeted hours multiplied by the share of tasks done." },
  "Profit bridge": { what: "How the contract value turns into profit.", how: "Contract value minus the planned cost (budgeted hours times the average hourly cost from Setup) is the planned profit. The overrun or saving is the difference between the budgeted hours and the hours at completion, times the hourly cost. Forecast profit is the contract value minus the hours at completion times the hourly cost." },
  "Average hourly cost": { what: "The company-wide cost of one hour of work.", how: "A single figure in rupees, typed here once. It prices lost hours and project costs. It is not set per person." },
  "Estimated hours": { what: "How long each task is expected to take.", how: "Type an estimate against a started task. Efficiency, time over estimate and Earned against actual hours use these. Without estimates they have nothing to compare." },
  "Leave and holidays": { what: "Days people are not working.", how: "Leave and company holidays are taken out of the working days used for planning, forecasts and capacity." },
  "Decision log": { what: "A record of decisions.", how: "Each entry has the decision, who carries it out and by when." },
  "Raise a blocker": { what: "A way to flag work that is stuck.", how: "A blocker also appears on the task as a pending input. It escalates to the project lead after 3 days, the manager after 7 and the CEO after 14." },
  "New meeting": { what: "A record of a meeting.", how: "Enter the notes, decisions and actions agreed." },
};

/** The help for a metric's title, or null when there is none. */
export function helpFor(title: string): Help | null {
  if (METRIC_HELP[title]) return METRIC_HELP[title];
  if (title.endsWith(" against their department")) return METRIC_HELP["Against peers"];
  return null;
}
