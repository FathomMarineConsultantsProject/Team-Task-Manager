"use client";

import { setProjectCompleted } from "@/lib/completeProject";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams, useParams } from "next/navigation";
import { CheckCircle2, Plus, Users, ArrowLeft, ChevronDown, ChevronUp, Search, SlidersHorizontal, X, FileDown, MoreHorizontal, Crown, UserMinus, Loader2, Pencil, Trash2, GripVertical, Lock } from "lucide-react";
import { useExportTasks } from "@/lib/useExportTasks";
import BoardColumn from "@/components/board/BoardColumn";
import ProjectManHours from "@/components/board/ProjectManHours";
import Button from "@/components/ui/button";
import Modal from "@/components/ui/modal";
import Avatar from "@/components/ui/Avatar";
import {
  getColumnTasks,
  initializeColumnTaskMap,
  type BoardColumnDefinition,
  type BoardColumnViewState,
  type ColumnDateFilter,
  type ColumnId,
  type ColumnSortBy,
  type ColumnSortDirection,
  type ColumnViewState,
  type ColumnTaskMap,
  type Task,
  type TaskReviewProgress,
} from "@/components/board/types";
import { useAppData } from "@/components/providers/AppDataProvider";
import { getHiddenIds, isHiddenTask } from "@/lib/hiddenPeople";
import { fetchByIds } from "@/lib/fetchAll";
import { supabase as session } from "@/lib/supabaseClient";
import CreateTaskAttachments from "@/components/tasks/CreateTaskAttachments";
import type { PendingAttachment } from "@/components/tasks/CreateTaskAttachments";
import { useTaskDetailsWorkflow } from "@/components/tasks/useTaskDetailsWorkflow";
import TaskCheckpoints from "@/components/tasks/TaskCheckpoints";
import { addWorkingDays } from "@/lib/workingDays";
import { useProjectManHours } from "@/lib/useProjectManHours";
import type { LiveTaskManHoursSummary } from "@/lib/useProjectManHours";
import TaskWorkingDatesCalendar from "@/components/tasks/TaskWorkingDatesCalendar";
import WorkdayExtensionModal from "@/components/tasks/WorkdayExtensionModal";
import ScheduleChangeReasonField from "@/components/tasks/ScheduleChangeReasonField";
import type { TaskWorkingSchedule } from "@/lib/manHours";
import { COLUMN_COLORS, COLUMN_COLOR_KEYS, type ColumnColorKey } from "@/lib/columnColors";
import { DUE_DATE_APPROVAL_REQUIRED, HISTORICAL_REASON_MESSAGE, isHistoricalReasonRequired } from "@/lib/scheduleChangeReason";
import {
  addDaysToDateOnly,
  compareDateOnly,
  formatProjectDate,
  getEffectiveTaskDueAt,
  getProjectLocalDate,
  getProjectTimeSettings,
  getSignedDaysRemaining,
  getTaskDueState,
  isDateOnly,
  listDateOnlyRange,
  parseTimeOnly,
} from "@/lib/projectDateTime";
import { buildColumnLookup, resolveTaskReportingStage, type TaskReportingStage } from "@/lib/taskReportingStage";

type DbTask = {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  column_id?: string | null;
  assigned_to: string | null;
  start_date: string | null;
  end_date: string | null;
  draft_review_started_at: string | null;
  draft_review_due_at: string | null;
  created_at?: string | null;
  completed_at?: string | null;
};

type DbUser = {
  id: string;
  name: string | null;
  email: string | null;
  job_role: string | null;
  system_role?: string | null;
  avatar_url: string | null;
};

type DbProject = {
  id: string;
  name: string | null;
  description: string | null;
  owner_id: string;
  start_date: string | null;
  end_date: string | null;
  time_zone: string;
  normal_workday_start: string;
  normal_workday_end: string;
  created_at?: string | null;
  owner?: {
    id: string | null;
    email: string | null;
  }[] | null;
  project_members?: {
    user_id: string | null;
    role: string | null;
    users: {
      id: string | null;
      email: string | null;
    }[];
  }[] | null;
};

type DbProjectMember = {
  user_id: string;
  role: string | null;
    user: {
      id: string;
      name: string | null;
      email: string | null;
      job_role: string | null;
      system_role?: string | null;
      avatar_url: string | null;
    } | null;
};

type ProjectReviewer = {
  id: string;
  project_id: string;
  user_id: string;
  created_at: string;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    job_role: string | null;
    avatar_url?: string | null;
  } | null;
};

type DraftCheckpoint = {
  id: string;
  title: string;
};

type AssignedMembersSelectProps = {
  members: DbProjectMember[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
};

function AssignedMembersSelect({ members, selectedIds, onChange, disabled = false }: AssignedMembersSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const memberOptions = useMemo(() => members.filter((member) => member.user), [members]);
  const selectedUsers = useMemo(
    () => selectedIds.flatMap((id) => memberOptions.find((member) => member.user_id === id)?.user ?? []),
    [memberOptions, selectedIds],
  );
  const displayText = selectedUsers.length === 0
    ? "Unassigned"
    : selectedUsers.length <= 2
      ? selectedUsers.map((user) => user.name ?? user.email ?? "Unknown").join(", ")
      : `${selectedUsers.slice(0, 2).map((user) => user.name ?? user.email ?? "Unknown").join(", ")} +${selectedUsers.length - 2}`;
  const filteredMembers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return memberOptions;
    return memberOptions.filter((member) => {
      const user = member.user;
      const name = user?.name?.toLowerCase() ?? "";
      const email = user?.email?.toLowerCase() ?? "";
      return name.includes(term) || email.includes(term);
    });
  }, [memberOptions, search]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setIsOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown, true);
    const frame = window.requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown, true);
      window.cancelAnimationFrame(frame);
    };
  }, [isOpen]);

  const toggleMember = (userId: string) => {
    const next = selectedSet.has(userId)
      ? selectedIds.filter((id) => id !== userId)
      : [...selectedIds, userId];
    onChange([...new Set(next)]);
  };

  return (
    <div ref={containerRef} className="relative">
      <label className="text-xs font-semibold text-slate-600">
        Assigned members (optional)
      </label>
      <button
        type="button"
        onClick={() => {
          if (disabled) return;
          setIsOpen((open) => !open);
        }}
        disabled={disabled}
        aria-expanded={isOpen}
        className="mt-1 flex w-full items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-900 focus:border-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:bg-slate-50 disabled:text-slate-500"
      >
        <span className={`min-w-0 truncate ${selectedUsers.length === 0 ? "text-slate-400" : ""}`}>{displayText}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400" />
      </button>

      {isOpen ? (
        <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg">
          <div className="border-b border-slate-100 p-2">
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search project members..."
              className="w-full rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
            />
          </div>
          <div className="max-h-64 overflow-y-auto py-1">
            {filteredMembers.length === 0 ? (
              <p className="px-3 py-3 text-sm text-slate-500">No members found.</p>
            ) : (
              filteredMembers.map((member) => {
                const user = member.user;
                if (!user) return null;
                const checked = selectedSet.has(user.id);
                const label = user.name ?? user.email ?? "Unknown";
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => toggleMember(user.id)}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(user.id)}
                      onClick={(event) => event.stopPropagation()}
                      className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                      aria-label={`${checked ? "Remove" : "Assign"} ${label}`}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{label}</span>
                      {user.email ? <span className="block truncate text-xs text-slate-400">{user.email}</span> : null}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type StatusUpdateResult = {
  task?: {
    id: string;
    status: string | null;
    column_id?: string | null;
    progress?: number | null;
    completed_at: string | null;
    updated_at: string | null;
    draft_review_started_at: string | null;
    draft_review_due_at: string | null;
  };
  error?: string;
  pendingReviewers?: string[];
};

type StatusUpdateOutcome =
  | { success: true; task?: StatusUpdateResult["task"] }
  | { success: false; error: string; pendingReviewers?: string[] };

type TaskReviewRow = {
  task_id: string | null;
  reviewer_id: string | null;
  status: string | null;
};

type BoardSortBy = "default" | ColumnSortBy;
type BoardTimeFilter = "all" | "today" | "week" | "month" | "overdue" | "near_due" | "completed";

const isColumnViewStateActive = (state: ColumnViewState | undefined) =>
  Boolean(state?.sortBy || (state?.dateFilter && state.dateFilter !== "all"));

const applyColumnDateFilter = ({
  task,
  filter,
  now,
  timeZone,
  workdayEnd,
}: {
  task: Task;
  filter: ColumnDateFilter | undefined;
  now: Date;
  timeZone: string;
  workdayEnd: string;
}) => {
  if (!filter || filter === "all") return true;

  const dueState = getTaskDueState({
    dueDate: task.end_date,
    completedAt: task.completed_at,
    now,
    timeZone,
    workdayEnd,
  });
  const today = getProjectLocalDate(timeZone, now);

  switch (filter) {
    case "today":
      return dueState.state === "due_today";
    case "tomorrow":
      return Boolean(task.end_date && compareDateOnly(task.end_date, addDaysToDateOnly(today, 1)) === 0);
    case "next_3_days":
    case "next_7_days":
    case "next_14_days": {
      if (!task.end_date || dueState.state === "overdue" || dueState.state === "completed") return false;
      const days = filter === "next_3_days" ? 3 : filter === "next_7_days" ? 7 : 14;
      return compareDateOnly(task.end_date, today) >= 0 && compareDateOnly(task.end_date, addDaysToDateOnly(today, days)) <= 0;
    }
    case "overdue":
      return dueState.state === "overdue";
    case "no_due_date":
      return dueState.state === "no_due_date";
    case "completed":
      return Boolean(task.completed_at) || dueState.state === "completed";
    default:
      return true;
  }
};

const compareNullableNumber = (left: number | null, right: number | null, direction: ColumnSortDirection) => {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return direction === "asc" ? left - right : right - left;
};

const getLeadingTaskNumber = (title: string): number | null => {
  const match = title.trim().match(/^(\d+)/);
  return match ? Number(match[1]) : null;
};

const sortTasksForColumnView = ({
  tasks,
  sortBy,
  now,
  timeZone,
  workdayEnd,
}: {
  tasks: Task[];
  sortBy: ColumnSortBy;
  now: Date;
  timeZone: string;
  workdayEnd: string;
}) => [...tasks].sort((a, b) => {
  switch (sortBy) {
    case "ascending":
    case "descending": {
      const aNumber = getLeadingTaskNumber(a.title ?? "");
      const bNumber = getLeadingTaskNumber(b.title ?? "");
      const aHasNumber = aNumber !== null;
      const bHasNumber = bNumber !== null;

      if (aHasNumber && bHasNumber) {
        if (aNumber !== bNumber) {
          return sortBy === "ascending" ? aNumber - bNumber : bNumber - aNumber;
        }
        return (a.title ?? "").localeCompare(b.title ?? "");
      }
      if (aHasNumber) return -1;
      if (bHasNumber) return 1;
      return (a.title ?? "").localeCompare(b.title ?? "");
    }
    case "alphabetical":
      return (a.title ?? "").localeCompare(b.title ?? "");
    case "due_date":
      return compareNullableNumber(
        getEffectiveTaskDueAt({ dueDate: a.end_date, timeZone, workdayEnd })?.getTime() ?? null,
        getEffectiveTaskDueAt({ dueDate: b.end_date, timeZone, workdayEnd })?.getTime() ?? null,
        "asc",
      );
    case "start_date":
      return compareNullableNumber(
        a.start_date ? new Date(a.start_date).getTime() : null,
        b.start_date ? new Date(b.start_date).getTime() : null,
        "asc",
      );
    case "near_due": {
      const aDue = Math.abs((getEffectiveTaskDueAt({ dueDate: a.end_date, timeZone, workdayEnd })?.getTime() ?? Infinity) - now.getTime());
      const bDue = Math.abs((getEffectiveTaskDueAt({ dueDate: b.end_date, timeZone, workdayEnd })?.getTime() ?? Infinity) - now.getTime());
      return aDue - bDue;
    }
    case "overdue": {
      const aDueAt = getEffectiveTaskDueAt({ dueDate: a.end_date, timeZone, workdayEnd });
      const bDueAt = getEffectiveTaskDueAt({ dueDate: b.end_date, timeZone, workdayEnd });
      const aOver = getTaskDueState({ dueDate: a.end_date, completedAt: a.completed_at, now, timeZone, workdayEnd }).state === "overdue" && aDueAt
        ? now.getTime() - aDueAt.getTime()
        : -Infinity;
      const bOver = getTaskDueState({ dueDate: b.end_date, completedAt: b.completed_at, now, timeZone, workdayEnd }).state === "overdue" && bDueAt
        ? now.getTime() - bDueAt.getTime()
        : -Infinity;
      return bOver - aOver;
    }
    default:
      return 0;
  }
});

const getColumnAccent = (colId: string, cols: BoardColumnDefinition[] = []) => {
  const col = cols.find((c) => c.id === colId);
  if (col?.color_key && COLUMN_COLORS[col.color_key]) return COLUMN_COLORS[col.color_key].indicator;
  const key = col?.stage_type || col?.status_key || colId;
  if (key === "todo") return "bg-orange-500";
  if (key === "in_progress" || key === "inProgress") return "bg-sky-500";
  if (key === "draft_review" || key === "draftReview") return "bg-cyan-500";
  if (key === "in_review" || key === "review") return "bg-amber-500";
  if (key === "done") return "bg-emerald-600";
  return "bg-indigo-500";
};

const getColumnStatusLabel = (colId: string, cols: BoardColumnDefinition[] = []) => {
  const col = cols.find((c) => c.id === colId);
  return col?.title ?? "TODO";
};

const getColumnExportLabel = (colId: string, cols: BoardColumnDefinition[] = []) => {
  const col = cols.find((c) => c.id === colId);
  return col?.title ?? "Tasks";
};

const findColumnByStatus = (
  cols: BoardColumnDefinition[],
  status: BoardColumnDefinition["status_key"],
) => cols.find((column) => column.status_key === status || column.stage_type === status);

const isDoneColumn = (column: BoardColumnDefinition) =>
  column.stage_type === "done" || column.status_key === "done";

const isReviewColumn = (column: BoardColumnDefinition | undefined) =>
  column?.stage_type === "in_review" || column?.status_key === "in_review";

const resolveTaskColumnId = (
  task: { status?: string | null; column_id?: string | null },
  cols: BoardColumnDefinition[]
): string => {
  if (task.column_id) {
    const matching = cols.find((c) => c.id === task.column_id);
    if (matching) return matching.id;
  }
  const rawStatus = (task.status ?? "todo").toLowerCase();
  let targetStage = rawStatus;
  if (rawStatus === "in_progress" || rawStatus === "inprogress") targetStage = "in_progress";
  if (rawStatus === "draft_review" || rawStatus === "draftreview") targetStage = "draft_review";
  if (rawStatus === "in_review" || rawStatus === "inreview" || rawStatus === "review") targetStage = "in_review";
  if (rawStatus === "done" || rawStatus === "completed") targetStage = "done";

  const byStage = cols.find((c) => c.stage_type === targetStage || c.status_key === targetStage);
  if (byStage) return byStage.id;

  return cols[0]?.id ?? "todo";
};

const getDraftReviewDateFields = (enteredAt = new Date()) => ({
  draft_review_started_at: enteredAt.toISOString(),
  draft_review_due_at: addWorkingDays(enteredAt, 5).toISOString(),
});

const normalizeRole = (role: string | null | undefined) => (role ?? "").toLowerCase();

const buildInitials = (name: string | null | undefined, email: string | null | undefined) => {
  const trimmedName = name?.trim();
  if (trimmedName) {
    const pieces = trimmedName.split(/\s+/).filter(Boolean).slice(0, 2);
    if (pieces.length > 0) {
      return pieces.map((piece) => piece.charAt(0).toUpperCase()).join("");
    }
  }

  const emailPrefix = email?.split("@")[0]?.replace(/[^a-zA-Z0-9]/g, "") ?? "";
  if (emailPrefix.length >= 2) {
    return emailPrefix.slice(0, 2).toUpperCase();
  }

  return "NA";
};

const formatProjectOverviewDate = (value: string | null | undefined) => {
  if (!value) {
    return "Not set";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Not set";
  }

  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const formatWorkingDate = (value: string | null, timeZone: string) => value
  ? formatProjectDate(value, timeZone, { day: "2-digit", month: "short", year: "numeric" })
  : "—";

const formatWorkdayTime = (value: string) => {
  const time = parseTimeOnly(value);
  if (!time) return value;
  return `${time.hour % 12 || 12}:${String(time.minute).padStart(2, "0")} ${time.hour >= 12 ? "PM" : "AM"}`;
};

const legacyWorkingDates = (task: Task, projectToday: string) => {
  if (task.start_date && task.end_date && compareDateOnly(task.end_date, task.start_date) >= 0) {
    const latest = addDaysToDateOnly(task.start_date, 365);
    return listDateOnlyRange(
      task.start_date,
      compareDateOnly(task.end_date, latest) > 0 ? latest : task.end_date,
    );
  }
  if (task.start_date) return [task.start_date];
  return [projectToday];
};

const formatDuration = (ms: number) => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days: String(days),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0"),
    seconds: String(seconds).padStart(2, "0"),
  };
};

function ColumnAppearanceFields({
  color,
  onColorChange,
  trackManHours,
  onTrackManHoursChange,
  trackingLockedReason,
  finalDone,
  onFinalDoneChange,
  finalDoneLockedReason,
  disabled,
}: {
  color: ColumnColorKey;
  onColorChange: (color: ColumnColorKey) => void;
  trackManHours: boolean;
  onTrackManHoursChange: (value: boolean) => void;
  trackingLockedReason?: string;
  finalDone: boolean;
  onFinalDoneChange: (value: boolean) => void;
  finalDoneLockedReason?: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-5">
      <fieldset disabled={disabled} className="border-0 p-0">
        <legend className="text-xs font-semibold text-slate-600">Color</legend>
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Column color">
          {COLUMN_COLOR_KEYS.map((key) => {
            const option = COLUMN_COLORS[key];
            const selected = color === key;
            return (
              <button
                key={key}
                type="button"
                title={option.label}
                aria-label={`${option.label}${selected ? ", selected" : ""}`}
                aria-pressed={selected}
                onClick={() => onColorChange(key)}
                className={`flex h-9 items-center gap-2 rounded-md border px-2.5 text-left text-sm font-medium focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-1 ${
                  selected ? "border-slate-800 bg-slate-50 text-slate-900" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                }`}
              >
                <span aria-hidden="true" className={`h-3 w-3 shrink-0 rounded-[2px] ${option.swatch}`} />
                <span>{option.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset disabled={disabled || Boolean(trackingLockedReason)} className="border-0 p-0">
        <legend className="text-xs font-semibold text-slate-600">Track man-hours</legend>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {trackingLockedReason ?? "Track time while tasks are in this column."}
        </p>
        <div className="mt-2 inline-flex overflow-hidden rounded-md border border-slate-300" aria-label="Track man-hours">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-label={`Track Man-Hours ${value ? "On" : "Off"}`}
              aria-pressed={trackManHours === value}
              onClick={() => onTrackManHoursChange(value)}
              className={`min-w-20 border-r border-slate-300 px-4 py-2 text-sm font-semibold last:border-r-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900 ${
                trackManHours === value ? "bg-slate-100 text-slate-950" : "bg-white text-slate-500 hover:bg-slate-50"
              }`}
            >
              {value ? "On" : "Off"}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset disabled={disabled || Boolean(finalDoneLockedReason)} className="border-0 p-0">
        <legend className="text-xs font-semibold text-slate-600">Final Done column</legend>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          {finalDoneLockedReason ?? "Tasks moved into this column are marked as done."}
        </p>
        <div className="mt-2 inline-flex overflow-hidden rounded-md border border-slate-300" aria-label="Final Done column">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-label={`Final Done column ${value ? "On" : "Off"}`}
              aria-pressed={finalDone === value}
              onClick={() => onFinalDoneChange(value)}
              className={`min-w-20 border-r border-slate-300 px-4 py-2 text-sm font-semibold last:border-r-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900 ${
                finalDone === value ? "bg-slate-100 text-slate-950" : "bg-white text-slate-500 hover:bg-slate-50"
              }`}
            >
              {value ? "On" : "Off"}
            </button>
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export default function ProjectBoardPage() {
  // Also shown at /dashboard/projects/[id], so the id has either name.
  const route = useParams<{ projectId?: string; id?: string }>();
  const projectId = route.projectId ?? route.id ?? "";
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkTaskId = searchParams?.get("taskId");
  const hasOpenedDeepLinkRef = React.useRef(false);
  const { supabase, profile, refreshProjects } = useAppData();
  const [projectColumns, setProjectColumns] = useState<BoardColumnDefinition[]>([]);
  const [columns, setColumns] = useState<ColumnTaskMap>({});
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<ColumnId | null>(null);
  const [activeDrag, setActiveDrag] = useState<{ taskId: string; from: ColumnId } | null>(null);
  const [pendingStatusTaskIds, setPendingStatusTaskIds] = useState<Set<string>>(() => new Set());
  const [activeColumnDrag, setActiveColumnDrag] = useState<string | null>(null);
  const [columnDragOverId, setColumnDragOverId] = useState<string | null>(null);

  // Column modals state
  const [showAddColumnModal, setShowAddColumnModal] = useState(false);
  const [addColumnTitle, setAddColumnTitle] = useState("");
  const [addColumnColor, setAddColumnColor] = useState<ColumnColorKey>("indigo");
  const [addColumnTracksHours, setAddColumnTracksHours] = useState(true);
  const [addColumnFinalDone, setAddColumnFinalDone] = useState(false);
  const [addColumnError, setAddColumnError] = useState<string | null>(null);
  const [isAddingColumn, setIsAddingColumn] = useState(false);

  const [editingColumn, setEditingColumn] = useState<BoardColumnDefinition | null>(null);
  const [editColumnTitle, setEditColumnTitle] = useState("");
  const [editColumnColor, setEditColumnColor] = useState<ColumnColorKey>("indigo");
  const [editColumnTracksHours, setEditColumnTracksHours] = useState(true);
  const [editColumnFinalDone, setEditColumnFinalDone] = useState(false);
  const [editColumnError, setEditColumnError] = useState<string | null>(null);
  const [isEditingColumn, setIsEditingColumn] = useState(false);
  const [boardNotice, setBoardNotice] = useState<{ title: string; detail: string } | null>(null);
  const showBoardNotice = useCallback((detail: string, title = "Action could not be completed") => {
    setBoardNotice({ title, detail });
  }, []);

  const [deletingColumn, setDeletingColumn] = useState<{ column: BoardColumnDefinition; taskCount: number } | null>(null);
  const [moveTasksTargetId, setMoveTasksTargetId] = useState<string>("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingColumn, setIsDeletingColumn] = useState(false);

  // Project state (new)
  const [project, setProject] = useState<DbProject | null>(null);
  const [members, setMembers] = useState<DbProjectMember[]>([]);
  const [reviewers, setReviewers] = useState<ProjectReviewer[]>([]);
  const [projectLoading, setProjectLoading] = useState(true);
  const [workingHoursStart, setWorkingHoursStart] = useState("09:00");
  const [workingHoursEnd, setWorkingHoursEnd] = useState("19:00");
  const [workingHoursError, setWorkingHoursError] = useState<string | null>(null);
  const [workingHoursSaved, setWorkingHoursSaved] = useState(false);
  const [isSavingWorkingHours, setIsSavingWorkingHours] = useState(false);

  // Modal state (new)
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [showAddMemberModal, setShowAddMemberModal] = useState(false);
  const [showProjectOverviewModal, setShowProjectOverviewModal] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskTargetColumnId, setNewTaskTargetColumnId] = useState<string | null>(null);
  const [newTaskStatusKey, setNewTaskStatusKey] = useState<BoardColumnDefinition["status_key"]>("todo");
  const [newTaskAssignee, setNewTaskAssignee] = useState("");
  const [newTaskDescription, setNewTaskDescription] = useState("");
  const [newTaskWorkingDates, setNewTaskWorkingDates] = useState<string[]>([]);
  const [newTaskCheckpoints, setNewTaskCheckpoints] = useState<DraftCheckpoint[]>([]);
  const [workingDatesDirty, setWorkingDatesDirty] = useState(false);
  const [createTaskError, setCreateTaskError] = useState<string | null>(null);
  const [extensionTask, setExtensionTask] = useState<{ task: Task; summary: LiveTaskManHoursSummary } | null>(null);
  const [offDayExtensionTask, setOffDayExtensionTask] = useState<{ task: Task; summary: LiveTaskManHoursSummary } | null>(null);
  const [addingToday, setAddingToday] = useState(false);
  const [addTodayError, setAddTodayError] = useState<string | null>(null);
  const [newMemberSearch, setNewMemberSearch] = useState("");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DbUser[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [taskUpdateCounts, setTaskUpdateCounts] = useState<Record<string, number>>({});
  const [reviewProgressByTaskId, setReviewProgressByTaskId] = useState<Record<string, TaskReviewProgress>>({});
  const [reviewProgressRefreshVersion, setReviewProgressRefreshVersion] = useState(0);
  const [manHoursRefreshKey, setManHoursRefreshKey] = useState(0);
  const manHours = useProjectManHours(projectId, manHoursRefreshKey);
  const [selectedAdditionalAssignees, setSelectedAdditionalAssignees] = useState<DbUser[]>([]);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editPrimaryAssigneeId, setEditPrimaryAssigneeId] = useState<string | null>(null);
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>([]);
  const [isSavingEdit2, setIsSavingEdit2] = useState(false);
  const [editWorkingDates, setEditWorkingDates] = useState<string[]>([]);
  const [editOriginalWorkingDates, setEditOriginalWorkingDates] = useState<string[]>([]);
  const [editScheduleState, setEditScheduleState] = useState<"configured" | "legacy" | null>(null);
  const [editScheduleError, setEditScheduleError] = useState<string | null>(null);
  const [editScheduleReason, setEditScheduleReason] = useState("");
  const [editScheduleReasonRequired, setEditScheduleReasonRequired] = useState(false);
  const [editScheduleReasonError, setEditScheduleReasonError] = useState<string | null>(null);
  const createTaskModalBodyRef = useRef<HTMLDivElement | null>(null);
  const editTaskModalBodyRef = useRef<HTMLDivElement | null>(null);
  const createTaskTitleRef = useRef<HTMLInputElement | null>(null);
  const editTaskTitleRef = useRef<HTMLInputElement | null>(null);
  const editTaskRequestRef = useRef<(taskId: string, target?: "task" | "working-dates") => void>(() => undefined);
  const scheduleChangedRequestRef = useRef<(taskId: string, schedule: TaskWorkingSchedule) => void>(() => undefined);
  const extensionChangedRequestRef = useRef<(taskId: string) => void>(() => undefined);
  const [unreadTaskNotifs, setUnreadTaskNotifs] = useState<Record<string, number>>({});
  const [timerNow, setTimerNow] = useState<number | null>(null);

  const manHoursTaskStagesById = useMemo<Record<string, TaskReportingStage>>(() => {
    const columnsById = buildColumnLookup(projectColumns);
    const stagesByTaskId: Record<string, TaskReportingStage> = {};

    Object.values(columns).forEach((taskList) => {
      (taskList ?? []).forEach((task) => {
        stagesByTaskId[task.id] = resolveTaskReportingStage(
          {
            column_id: task.sourceColumnId === undefined ? task.column_id ?? null : task.sourceColumnId,
            status: task.status ?? null,
            project_id: projectId,
          },
          columnsById,
        );
      });
    });

    return stagesByTaskId;
  }, [columns, projectColumns, projectId]);

  // Part 2 - Team collapse
  const [teamExpanded, setTeamExpanded] = useState(false);
  // Part 3 - Pipeline search
  const [boardSearch, setBoardSearch] = useState("");
  // Part 4 - Sort & filter
  const [boardSort, setBoardSort] = useState<BoardSortBy>("default");
  const [boardTimeFilter, setBoardTimeFilter] = useState<BoardTimeFilter>("all");
  const [boardMemberFilter, setBoardMemberFilter] = useState("all");
  const [columnViewState, setColumnViewState] = useState<BoardColumnViewState>({});
  const [showFilters, setShowFilters] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<PendingAttachment[]>([]);
  const newTaskTargetColumn = useMemo(
    () => projectColumns.find((column) => column.id === newTaskTargetColumnId) ?? null,
    [newTaskTargetColumnId, projectColumns],
  );
  const openCreateTaskForColumn = useCallback((column: BoardColumnDefinition) => {
    setNewTaskTargetColumnId(column.id);
    setNewTaskStatusKey(column.status_key);
    setWorkingDatesDirty(false);
    setCreateTaskError(null);
    setShowCreateTaskModal(true);
  }, []);
  const handleColumnViewStateChange = useCallback((columnId: ColumnId, state: ColumnViewState) => {
    setColumnViewState((current) => {
      if (!isColumnViewStateActive(state)) {
        const rest = { ...current };
        delete rest[columnId];
        return rest;
      }
      return { ...current, [columnId]: state };
    });
  }, []);
  const handleColumnViewStateReset = useCallback((columnId: ColumnId) => {
    setColumnViewState((current) => {
      const rest = { ...current };
      delete rest[columnId];
      return rest;
    });
  }, []);
  const [managingMemberId, setManagingMemberId] = useState<string | null>(null);
  const [projectTeamTab, setProjectTeamTab] = useState<"add" | "manage" | "reviewer">("add");
  const [teamMemberSearch, setTeamMemberSearch] = useState("");
  const [openTeamMemberMenuId, setOpenTeamMemberMenuId] = useState<string | null>(null);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [completingProject, setCompletingProject] = useState(false);
  useEffect(() => {
    if (!projectMenuOpen) return;
    const close = () => setProjectMenuOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [projectMenuOpen]);
  const [memberPendingRemoval, setMemberPendingRemoval] = useState<DbProjectMember | null>(null);
  const [reviewerSearch, setReviewerSearch] = useState("");
  const [selectedReviewerId, setSelectedReviewerId] = useState("");
  const [managingReviewerId, setManagingReviewerId] = useState<string | null>(null);

  const projectTimeSettings = useMemo(() => getProjectTimeSettings({
    timeZone: manHours.data?.timeZone ?? project?.time_zone,
    normalWorkdayStart: manHours.data?.normalWorkdayStart ?? project?.normal_workday_start,
    normalWorkdayEnd: manHours.data?.normalWorkdayEnd ?? project?.normal_workday_end,
  }), [manHours.data?.normalWorkdayEnd, manHours.data?.normalWorkdayStart, manHours.data?.timeZone, project?.normal_workday_end, project?.normal_workday_start, project?.time_zone]);
  const projectTimeZone = projectTimeSettings.timeZone;
  const projectWorkdayEnd = projectTimeSettings.normalWorkdayEnd;
  const boardNow = useMemo(() => new Date(timerNow ?? Date.now()), [timerNow]);
  const projectToday = useMemo(
    () => getProjectLocalDate(projectTimeZone, boardNow),
    [boardNow, projectTimeZone],
  );
  const newTaskBounds = useMemo(() => {
    const dates = [...new Set(newTaskWorkingDates)].sort();
    return { start: dates[0] ?? null, end: dates.at(-1) ?? null };
  }, [newTaskWorkingDates]);
  const editTaskBounds = useMemo(() => {
    const dates = [...new Set(editWorkingDates)].sort();
    return { start: dates[0] ?? null, end: dates.at(-1) ?? null };
  }, [editWorkingDates]);
  const createAssignedMemberIds = useMemo(() => [...new Set([
    ...(newTaskAssignee ? [newTaskAssignee] : []),
    ...selectedAdditionalAssignees.map((user) => user.id),
  ])], [newTaskAssignee, selectedAdditionalAssignees]);
  const handleCreateAssignedMembersChange = useCallback((ids: string[]) => {
    const nextIds = [...new Set(ids)];
    const nextPrimaryId = newTaskAssignee && nextIds.includes(newTaskAssignee)
      ? newTaskAssignee
      : nextIds[0] ?? "";
    setNewTaskAssignee(nextPrimaryId);
    setSelectedAdditionalAssignees(
      nextIds
        .filter((id) => id !== nextPrimaryId)
        .flatMap((id) => members.find((member) => member.user_id === id)?.user ?? []),
    );
  }, [members, newTaskAssignee]);
  const handleEditAssignedMembersChange = useCallback((ids: string[]) => {
    const nextIds = [...new Set(ids)];
    const nextPrimaryId = editPrimaryAssigneeId && nextIds.includes(editPrimaryAssigneeId)
      ? editPrimaryAssigneeId
      : nextIds[0] ?? null;
    setEditPrimaryAssigneeId(nextPrimaryId);
    setEditAssigneeIds(nextIds);
  }, [editPrimaryAssigneeId]);
  const workingDatesValidation = useMemo(() => {
    if (newTaskWorkingDates.length === 0) return "Select at least one working date.";
    if (newTaskWorkingDates.length > 366) return "Select no more than 366 working dates.";
    if (newTaskWorkingDates.some((date) => !isDateOnly(date))) return "Working dates must use YYYY-MM-DD.";
    return null;
  }, [newTaskWorkingDates]);

  useEffect(() => {
    if (!showCreateTaskModal || workingDatesDirty) return;
    setNewTaskWorkingDates([projectToday]);
  }, [projectToday, showCreateTaskModal, workingDatesDirty]);

  useEffect(() => {
    if (!showCreateTaskModal) return;
    const frame = window.requestAnimationFrame(() => {
      createTaskTitleRef.current?.focus({ preventScroll: true });
      createTaskModalBodyRef.current?.scrollTo({ top: 0, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showCreateTaskModal]);

  useEffect(() => {
    if (!editingTask) return;
    const frame = window.requestAnimationFrame(() => {
      editTaskTitleRef.current?.focus({ preventScroll: true });
      editTaskModalBodyRef.current?.scrollTo({ top: 0, behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [editingTask?.id]);

  // Excel export hook
  const { isExporting, handleExportTasks } = useExportTasks({
    supabase,
    projectId,
    projectName: project?.name ?? null,
    members: members.map((m) => ({ user_id: m.user_id, user: m.user })),
    timeZone: project?.time_zone,
    normalWorkdayEnd: project?.normal_workday_end,
  });

  const systemRole = normalizeRole(profile?.system_role ?? profile?.role);
  const isOwner = Boolean(project?.owner_id && profile?.id && project.owner_id === profile.id);
  const isProjectLead = Boolean(
    profile?.id &&
      members.some((member) => member.user_id === profile.id && normalizeRole(member.role) === "lead"),
  );
  const isSuperAdmin = systemRole === "super_admin";
  const isAdmin = systemRole === "admin";
  const canManageProject = isOwner || isAdmin || isSuperAdmin;
  const completeThisProject = async () => {
    setProjectMenuOpen(false);
    if (!window.confirm(`Mark "${project?.name ?? "this project"}" as complete? Every unfinished task will be marked done and the project moves to Completed projects, where you can still open or reopen it.`)) return;
    setCompletingProject(true);
    const failure = await setProjectCompleted(supabase, projectId, true);
    setCompletingProject(false);
    if (failure) return showBoardNotice(failure);
    await refreshProjects();
    router.push("/completed");
  };
  const canManageProjectMembers = isOwner || isProjectLead || isAdmin || isSuperAdmin;
  const canEditTaskAssignments = canManageProjectMembers;
  const canRemoveProjectMembers = isAdmin || isSuperAdmin;
  const canManageProjectColumns = canManageProjectMembers;
  const isProjectMember = Boolean(profile?.id && members.some((member) => member.user_id === profile.id));
  const isProjectOwnerMember = Boolean(
    profile?.id &&
      members.some((member) => member.user_id === profile.id && normalizeRole(member.role) === "owner"),
  );
  const canEditTaskSchedule = useCallback((task: Task) => Boolean(
    profile?.id
    && (
      isOwner
      || isProjectLead
      || isAdmin
      || isSuperAdmin
      || task.assigneeId === profile.id
      || task.assignees?.some((assignee) => assignee.id === profile.id)
    )
  ), [isAdmin, isOwner, isProjectLead, isSuperAdmin, profile?.id]);
  const canExtendTaskWorkday = canEditTaskSchedule;
  const getAccessToken = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, [supabase]);
  const updateCheckpointSummary = useCallback((taskId: string, summary: { checkpointCount: number; completedCheckpointCount: number }) => {
    setColumns((current) => {
      const next: ColumnTaskMap = {};
      Object.keys(current).forEach((columnId) => {
        next[columnId] = getColumnTasks(current, columnId).map((task) => task.id === taskId
          ? {
              ...task,
              checkpointCount: summary.checkpointCount,
              completedCheckpointCount: summary.completedCheckpointCount,
            }
          : task);
      });
      return next;
    });
  }, []);

  useEffect(() => {
    if (!project) return;
    setWorkingHoursStart(project.normal_workday_start.slice(0, 5));
    setWorkingHoursEnd(project.normal_workday_end.slice(0, 5));
  }, [project]);

  const dailyWorkingMinutes = useMemo(() => {
    const [startHour, startMinute] = workingHoursStart.split(":").map(Number);
    const [endHour, endMinute] = workingHoursEnd.split(":").map(Number);
    if (![startHour, startMinute, endHour, endMinute].every(Number.isFinite)) return null;
    const total = endHour * 60 + endMinute - (startHour * 60 + startMinute);
    return total > 0 ? total : null;
  }, [workingHoursEnd, workingHoursStart]);

  const saveProjectWorkingHours = useCallback(async () => {
    if (!dailyWorkingMinutes || isSavingWorkingHours) return;
    setIsSavingWorkingHours(true);
    setWorkingHoursError(null);
    setWorkingHoursSaved(false);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const response = await fetch(`/api/projects/${projectId}/working-hours`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ startTime: workingHoursStart, endTime: workingHoursEnd }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        workingHours?: { normal_workday_start: string; normal_workday_end: string };
      };
      if (!response.ok || !payload.workingHours) throw new Error(payload.error ?? "Failed to save working hours.");
      setProject((current) => current ? {
        ...current,
        normal_workday_start: payload.workingHours!.normal_workday_start,
        normal_workday_end: payload.workingHours!.normal_workday_end,
      } : current);
      setManHoursRefreshKey((value) => value + 1);
      setWorkingHoursSaved(true);
    } catch (error) {
      setWorkingHoursError(error instanceof Error ? error.message : "Failed to save working hours.");
    } finally {
      setIsSavingWorkingHours(false);
    }
  }, [dailyWorkingMinutes, getAccessToken, isSavingWorkingHours, projectId, workingHoursEnd, workingHoursStart]);
  const requestEditTask = useCallback((taskId: string, target: "task" | "working-dates" = "task") => {
    editTaskRequestRef.current(taskId, target);
  }, []);
  const requestScheduleChanged = useCallback((taskId: string, schedule: TaskWorkingSchedule) => {
    scheduleChangedRequestRef.current(taskId, schedule);
  }, []);
  const requestExtensionChanged = useCallback((taskId: string) => {
    extensionChangedRequestRef.current(taskId);
  }, []);
  const canViewTaskUpdates = isProjectMember || canManageProject;
  const canParticipateInTaskUpdates = isProjectMember || isProjectOwnerMember || isSuperAdmin;

  const loadProjectReviewers = useCallback(async () => {
  if (!projectId) {
      setReviewers([]);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      if (!accessToken) {
        setReviewers([]);
        return;
      }

      const response = await fetch(`/api/projects/${projectId}/reviewers`, {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      const result = (await response.json()) as { reviewers?: ProjectReviewer[]; error?: string };

      if (!response.ok) {
        throw new Error(result.error ?? "Failed to load project reviewers.");
      }

      setReviewers(result.reviewers ?? []);
    } catch (error) {
      console.error("Failed to load project reviewers", error);
      setReviewers([]);
    }
  }, [projectId, supabase]);

  useEffect(() => {
    void loadProjectReviewers();
  }, [loadProjectReviewers]);

  useEffect(() => {
    setTimerNow(Date.now());
    const interval = setInterval(() => setTimerNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!openTeamMemberMenuId) {
      return;
    }

    const closeMenu = () => setOpenTeamMemberMenuId(null);
    document.addEventListener("click", closeMenu);
    return () => document.removeEventListener("click", closeMenu);
  }, [openTeamMemberMenuId]);

  const timerStart = useMemo(() => {
    const value = project?.start_date || project?.created_at || null;
    return value ? new Date(value).getTime() : null;
  }, [project?.start_date, project?.created_at]);

  const filteredUsers = useMemo(() => {
    const search = newMemberSearch.trim().toLowerCase();
    const memberIds = new Set(members.map((member) => member.user_id));

    if (!search) {
      return [];
    }

    return directoryUsers
      .filter((user) => !memberIds.has(user.id))
      .filter((user) => {
        const name = user.name?.toLowerCase() ?? "";
        const role = user.job_role?.toLowerCase() ?? "";
        return name.includes(search) || role.includes(search);
      })
      .slice(0, 8);
  }, [directoryUsers, members, newMemberSearch]);

  const filteredTeamMembers = useMemo(() => {
    const search = teamMemberSearch.trim().toLowerCase();

    if (!search) {
      return members;
    }

    return members.filter((member) => {
      const user = member.user;
      const name = user?.name?.toLowerCase() ?? "";
      const email = user?.email?.toLowerCase() ?? "";
      const jobRole = user?.job_role?.toLowerCase() ?? "";
      const systemRoleValue = user?.system_role?.toLowerCase() ?? "";
      const memberRole = member.role?.toLowerCase() ?? "";

      return (
        name.includes(search) ||
        email.includes(search) ||
        jobRole.includes(search) ||
        systemRoleValue.includes(search) ||
        memberRole.includes(search)
      );
    });
  }, [members, teamMemberSearch]);

  const filteredReviewerMembers = useMemo(() => {
    const search = reviewerSearch.trim().toLowerCase();
    const reviewerIds = new Set(reviewers.map((reviewer) => reviewer.user_id));
    const eligibleMembers = members.filter((member) => member.user && !reviewerIds.has(member.user_id));

    if (!search) {
      return eligibleMembers;
    }

    return eligibleMembers
      .filter((member) => {
        const user = member.user;
        if (!user) return false;
        const name = user.name?.toLowerCase() ?? "";
        const email = user.email?.toLowerCase() ?? "";
        const role = user.job_role?.toLowerCase() ?? "";
        const projectRole = member.role?.toLowerCase() ?? "";
        return name.includes(search) || email.includes(search) || role.includes(search) || projectRole.includes(search);
      })
      .slice(0, 8);
  }, [members, reviewerSearch, reviewers]);

  const reviewerNames = useMemo(
    () =>
      reviewers
        .map((reviewer) => reviewer.user?.name ?? reviewer.user?.email ?? null)
        .filter((name): name is string => Boolean(name)),
    [reviewers],
  );

  const canMoveTask = useCallback(
    (assignedTo: string | null, assignees?: { id: string }[], startDate?: string | null) => {
      if (!profile?.id) return false;

      // Project owner, project lead, admin, or super admin can move tasks.
      if (canManageProject || isProjectLead) return true;

      const isAssignee = assignedTo === profile.id;
      const isMultiAssignee = assignees?.some(u => u.id === profile.id) ?? false;

      if (!isAssignee && !isMultiAssignee) return false;

      // Date lock: future tasks cannot be moved
      if (startDate) {
        if (startDate > projectToday) return false;
      }

      return true;
    },
    [profile?.id, canManageProject, isProjectLead, projectToday],
  );
  const insertTaskLog = useCallback(
    async ({
      taskId,
      action,
      fromStatus,
      toStatus,
      userId,
    }: {
      taskId: string;
      action: "moved" | "assigned" | "created";
      fromStatus?: string | null;
      toStatus?: string | null;
      userId: string;
    }) => {
      const { error } = await supabase.from("task_logs").insert([
        {
          task_id: taskId,
          action,
          from_status: fromStatus ?? null,
          to_status: toStatus ?? null,
          user_id: userId,
        },
      ]);

      if (error) {
        console.error("Task logs error:", error);
      }
    },
    [supabase],
  );

  const initializeTaskReviewCycle = useCallback(
    async (taskId: string) => {
      if (!taskId || !projectId) return;

      const { error: deleteError } = await supabase
        .from("task_reviewer_reviews")
        .delete()
        .eq("task_id", taskId);

      if (deleteError) {
        console.error("Failed to reset task review cycle", deleteError);
        return;
      }

      const { data: reviewerRows, error: reviewerError } = await supabase
        .from("project_reviewers")
        .select("user_id")
        .eq("project_id", projectId);

      if (reviewerError) {
        console.error("Failed to load project reviewers for task review cycle", reviewerError);
        return;
      }

      const rows = ((reviewerRows as { user_id: string | null }[] | null) ?? [])
        .filter((row): row is { user_id: string } => Boolean(row.user_id))
        .map((row) => ({
          task_id: taskId,
          project_id: projectId,
          reviewer_id: row.user_id,
          status: "pending",
          reviewed_at: null,
        }));

      if (rows.length === 0) return;

      const { error: insertError } = await supabase.from("task_reviewer_reviews").insert(rows);
      if (insertError) {
        console.error("Failed to initialize task review cycle", insertError);
      }
    },
    [projectId, supabase],
  );

  const applyTaskUpdateCounts = useCallback(
    (nextColumns: ColumnTaskMap) => {
      const countedColumns: ColumnTaskMap = {};

      Object.keys(nextColumns).forEach((columnId) => {
        countedColumns[columnId] = (nextColumns[columnId] ?? []).map((task) => ({
          ...task,
          updatesCount: taskUpdateCounts[task.id] ?? 0,
        }));
      });

      return countedColumns;
    },
    [taskUpdateCounts],
  );

  const loadTaskUpdateCounts = useCallback(async () => {
    if (!projectId) {
      setTaskUpdateCounts({});
      return;
    }

    try {
      const { data, error } = await supabase
        .from("task_updates")
        .select("task_id")
        .eq("project_id", projectId);

      if (error) {
        setTaskUpdateCounts({});
        return;
      }

      const rows = ((data as Array<{ task_id: string | null }> | null | undefined) ?? []).filter(
        (row): row is { task_id: string } => Boolean(row.task_id),
      );

      const counts = rows.reduce<Record<string, number>>((acc, row) => {
        acc[row.task_id] = (acc[row.task_id] ?? 0) + 1;
        return acc;
      }, {});

      setTaskUpdateCounts(counts);
    } catch {
      setTaskUpdateCounts({});
    }
  }, [projectId, supabase]);

  const inReviewTaskIds = useMemo(() => {
    const reviewColIds = projectColumns
      .filter((c) => c.stage_type === "in_review" || c.status_key === "in_review")
      .map((c) => c.id);
    return reviewColIds.flatMap((colId) => getColumnTasks(columns, colId).map((task) => task.id));
  }, [columns, projectColumns]);

  useEffect(() => {
    let isMounted = true;

    const loadReviewProgress = async () => {
      if (!profile?.id || inReviewTaskIds.length === 0) {
        if (isMounted) setReviewProgressByTaskId({});
        return;
      }

      try {
        const { data, error } = await supabase
          .from("task_reviewer_reviews")
          .select("task_id, reviewer_id, status")
          .in("task_id", inReviewTaskIds);

        if (error) {
          if (isMounted) setReviewProgressByTaskId({});
          return;
        }

        const nextProgress = ((data as TaskReviewRow[] | null | undefined) ?? []).reduce<Record<string, TaskReviewProgress>>(
          (acc, row) => {
            if (!row.task_id) return acc;
            const current = acc[row.task_id] ?? {
              total: 0,
              reviewed: 0,
              pending: 0,
              currentUserStatus: null,
            };
            const isReviewed = row.status === "reviewed";
            current.total += 1;
            current.reviewed += isReviewed ? 1 : 0;
            current.pending += isReviewed ? 0 : 1;
            if (row.reviewer_id === profile.id) {
              current.currentUserStatus = isReviewed ? "reviewed" : "pending";
            }
            acc[row.task_id] = current;
            return acc;
          },
          {},
        );

        if (isMounted) {
          setReviewProgressByTaskId(nextProgress);
        }
      } catch {
        if (isMounted) setReviewProgressByTaskId({});
      }
    };

    void loadReviewProgress();

    return () => {
      isMounted = false;
    };
  }, [inReviewTaskIds, profile?.id, reviewProgressRefreshVersion, supabase]);

  const { openTaskDetails, renderTaskDetails, taskSchedules, updateTaskDetailsAssignees } = useTaskDetailsWorkflow({
    supabase,
    profileId: profile?.id ?? null,
    members: members.map((member) => ({
      project_id: projectId,
      user_id: member.user_id,
      role: member.role,
      user: member.user
        ? {
            id: member.user.id,
            name: member.user.name,
            email: member.user.email,
            avatar_url: member.user.avatar_url,
          }
        : null,
    })),
    projectOwnerId: project?.owner_id ?? null,
    isAdmin: isAdmin || isSuperAdmin,
    canAddUpdate: canParticipateInTaskUpdates,
    canViewUpdates: canViewTaskUpdates,
    onTaskUpdated: loadTaskUpdateCounts,
    onScheduleChanged: requestScheduleChanged,
    onExtensionChanged: requestExtensionChanged,
    onEditTask: (taskId) => requestEditTask(taskId, "task"),
    onEditWorkingDates: (taskId) => requestEditTask(taskId, "working-dates"),
    onCheckpointSummaryChange: updateCheckpointSummary,
    showWorkingDaysPanel: true,
    manHoursByTaskId: manHours.taskSummaryById,
  });
  const handleScheduleChanged = useCallback((taskId: string, updatedSchedule: TaskWorkingSchedule) => {
    const dates = [...new Set(updatedSchedule.dates)].sort();
    taskSchedules.update(taskId, {
      ...updatedSchedule,
      dates,
      selectedDateCount: dates.length,
      extensions: updatedSchedule.extensions ?? [],
      dateDetails: updatedSchedule.dateDetails ?? {},
    });
    void taskSchedules.invalidate(taskId);
    setColumns((current) => {
      const next = { ...current };
      Object.keys(next).forEach((columnId) => {
        next[columnId] = getColumnTasks(next, columnId).map((task) => task.id === taskId
          ? {
              ...task,
              start_date: dates[0] ?? null,
              end_date: dates.at(-1) ?? null,
              canDrag: canMoveTask(task.assigneeId ?? null, task.assignees, dates[0] ?? null),
            }
          : task);
      });
      return next;
    });
    setManHoursRefreshKey((value) => value + 1);
  }, [canMoveTask, taskSchedules.invalidate, taskSchedules.update]);
  const handleExtensionChanged = useCallback(async (taskId: string) => {
    await taskSchedules.invalidate(taskId);
    setManHoursRefreshKey((value) => value + 1);
  }, [taskSchedules.invalidate]);
  const requestWorkdayExtension = useCallback(async (task: Task, summary: LiveTaskManHoursSummary) => {
    if (summary.todayIsSelected) {
      setExtensionTask({ task, summary });
      return;
    }
    setAddTodayError(null);
    setOffDayExtensionTask({ task, summary });
  }, [taskSchedules.load]);
  const addTodayAndContinue = useCallback(async () => {
    if (!offDayExtensionTask || addingToday) return;
    setAddingToday(true);
    setAddTodayError(null);
    try {
      const schedule = taskSchedules.getSchedule(offDayExtensionTask.task.id)
        ?? await taskSchedules.load(offDayExtensionTask.task.id);
      if (!schedule) throw new Error("Working dates could not be loaded.");
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in again.");
      const dates = [...new Set([...schedule.dates, schedule.todayLocalDate])].sort();
      const response = await fetch(`/api/tasks/${offDayExtensionTask.task.id}/working-dates`, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ dates, reason: null }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; code?: string; requiresReason?: boolean };
      if (isHistoricalReasonRequired(result)) {
        setAddTodayError("This change affects recorded work history. Use Edit Working Dates to add today with a reason.");
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Unable to add today as a working date.");
      await taskSchedules.invalidate(offDayExtensionTask.task.id);
      setColumns((current) => {
        const next = { ...current };
        Object.keys(next).forEach((columnId) => {
          next[columnId] = getColumnTasks(next, columnId).map((task) => task.id === offDayExtensionTask.task.id
            ? {
                ...task,
                start_date: dates[0] ?? null,
                end_date: dates.at(-1) ?? null,
                canDrag: canMoveTask(task.assigneeId ?? null, task.assignees, dates[0] ?? null),
              }
            : task);
        });
        return next;
      });
      setExtensionTask(offDayExtensionTask);
      setOffDayExtensionTask(null);
    } catch (error) {
      setAddTodayError(error instanceof Error ? error.message : "Unable to add today as a working date.");
    } finally {
      setAddingToday(false);
    }
  }, [addingToday, canMoveTask, getAccessToken, offDayExtensionTask, taskSchedules.getSchedule, taskSchedules.invalidate, taskSchedules.load]);
  scheduleChangedRequestRef.current = handleScheduleChanged;
  extensionChangedRequestRef.current = (taskId) => { void handleExtensionChanged(taskId); };

  const handleOpenTaskDetails = useCallback(
    async (taskId: string, column: ColumnId) => {
      const task = getColumnTasks(columns, column).find((item) => item.id === taskId);
      if (!task) {
        return;
      }

      let createdAt: string | null = null;
      let startDateValue: string | null = null;
      let endDateValue: string | null = null;
      let descriptionValue: string | null = null;
      let createdByIdValue: string | null = null;

      try {
        const { data, error } = await supabase
          .from("tasks")
          .select("created_at, start_date, end_date, description, created_by")
          .eq("id", taskId)
          .eq("project_id", projectId)
          .single();

        if (!error) {
          createdAt = (data as any)?.created_at ?? null;
          startDateValue = (data as any)?.start_date ?? null;
          endDateValue = (data as any)?.end_date ?? null;
          descriptionValue = (data as any)?.description ?? null;
          createdByIdValue = (data as any)?.created_by ?? null;
        }
      } catch {
        createdAt = null;
        startDateValue = null;
        endDateValue = null;
        descriptionValue = null;
        createdByIdValue = null;
      }

      const colDef = projectColumns.find((c) => c.id === column);
      const taskStatus = (colDef?.status_key || task.status || "todo") as any;

      openTaskDetails({
        id: task.id,
        projectId,
        title: task.title,
        description: descriptionValue,
        status: taskStatus,
        assignee: task.assigneeName ?? task.assigneeEmail ?? "Unassigned",
        createdAt,
        createdByName: null,
        projectName: project?.name ?? "Untitled project",
        projectOwnerId: project?.owner_id ?? null,
        startDate: startDateValue,
        endDate: endDateValue,
        assignees: task.assignees ?? [],
        creator: createdByIdValue ? { id: createdByIdValue, name: null, email: null } : null,
        projectTimeZone,
        normalWorkdayEnd: projectWorkdayEnd,
      });
    },
    [columns, openTaskDetails, project?.name, project?.owner_id, projectColumns, projectId, projectTimeZone, projectWorkdayEnd, supabase],
  );

  // Fetch project and members (new)
  useEffect(() => {
    let isMounted = true;

    const loadProjectAndMembers = async () => {
      if (!projectId) {
        if (isMounted) {
          setProject(null);
          setMembers([]);
          setProjectLoading(false);
        }
        return;
      }

      try {
        const { data: projectData, error: projectError } = await supabase
          .from("projects")
          .select(
            `
              id,
              name,
              description,
              owner_id,
              start_date,
              end_date,
              time_zone,
              normal_workday_start,
              normal_workday_end,
              created_at,
              owner:users!projects_owner_id_fkey (
                id,
                email
              ),
              project_members(
                user_id,
                role,
                users (
                  id,
                  name,
                  job_role,
                  system_role,
                  email
                )
              )
            `,
          )
          .eq("id", projectId)
          .single();

        if (projectError) {
          throw projectError;
        }

        const { data: membersData, error: membersError } = await supabase
          .from("project_members")
          .select(
            `
              user_id,
              role,
              user:users(id, name, email, job_role, system_role, avatar_url)
            `,
          )
          .eq("project_id", projectId);

        if (membersError) {
          throw membersError;
        }

        if (isMounted) {
          setProject(projectData as DbProject);
          const hidden = await getHiddenIds();
          setMembers((((membersData as unknown) as DbProjectMember[]) ?? []).filter((member) => !hidden.has(member.user_id)));
        }
      } catch (error) {
        console.error("Failed to load project details", error);
        if (isMounted) {
          setProject(null);
          setMembers([]);
        }
      } finally {
        if (isMounted) {
          setProjectLoading(false);
        }
      }
    };

    void loadProjectAndMembers();

    return () => {
      isMounted = false;
    };
  }, [projectId, supabase]);

  // Handlers for create task and add member (new)
  const handleCreateTask = useCallback(
    async (title: string) => {
      if (!title.trim() || !projectId || workingDatesValidation) {
        setCreateTaskError(workingDatesValidation ?? "Task title is required.");
        return;
      }

      const targetColumn = (newTaskTargetColumnId
        ? projectColumns.find((column) => column.id === newTaskTargetColumnId)
        : undefined) ?? findColumnByStatus(projectColumns, "todo");
      if (!targetColumn) {
        setCreateTaskError("The destination column is unavailable. Refresh the board and try again.");
        return;
      }
      if (newTaskStatusKey !== targetColumn.status_key) {
        setCreateTaskError("The destination column changed. Close this form and choose the column again.");
        return;
      }

      setIsSubmitting(true);
      setCreateTaskError(null);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        const currentUserId = sessionData.session?.user?.id ?? profile?.id;
        if (!token || !currentUserId) throw new Error("Please sign in again to create tasks.");

        const response = await fetch(`/api/projects/${projectId}/tasks`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            description: newTaskDescription.trim() || null,
            status: newTaskStatusKey,
            columnId: targetColumn.id,
            primaryAssigneeId: newTaskAssignee || null,
            additionalAssigneeIds: selectedAdditionalAssignees.map((user) => user.id),
            workingDates: newTaskWorkingDates,
            checkpoints: newTaskCheckpoints
              .map((checkpoint, index) => ({ title: checkpoint.title.trim(), sortOrder: index }))
              .filter((checkpoint) => checkpoint.title.length > 0),
          }),
        });
        const result = await response.json().catch(() => ({})) as {
          error?: string;
          task?: DbTask;
          checkpointCount?: number;
          completedCheckpointCount?: number;
        };
        if (!response.ok) throw new Error(result.error ?? "Failed to create task.");
        const newTask = result.task as DbTask | undefined;
        if (!newTask) throw new Error("Task creation returned no task.");

          if (newTask.status === "in_review") {
            await initializeTaskReviewCycle(newTask.id);
          }

          const additionalAssigneesToInsert = selectedAdditionalAssignees.filter((user) => user.id !== newTask.assigned_to);

          const columnId = newTask.column_id && projectColumns.some((column) => column.id === newTask.column_id)
            ? newTask.column_id
            : targetColumn.id;
          const assignee = newTask.assigned_to
            ? members.find((m) => m.user_id === newTask.assigned_to)?.user
            : undefined;

          // Build assignees array: primary + additional
          const primaryUser = assignee ? { id: assignee.id, name: assignee.name ?? null, email: assignee.email ?? null, avatar_url: assignee.avatar_url ?? null } : null;
          const assignees = [
            ...(primaryUser ? [primaryUser] : []),
            ...additionalAssigneesToInsert.map(u => ({ id: u.id, name: u.name ?? null, email: u.email ?? null, avatar_url: u.avatar_url ?? null })),
          ];

          setColumns((prev) => ({
            ...prev,
            [columnId]: [
              {
                id: newTask.id,
                column_id: columnId,
                status: newTask.status ?? targetColumn.status_key,
                title: newTask.title?.trim() || "Untitled task",
                description: newTask.description ?? null,
                accent: getColumnAccent(columnId, projectColumns),
                initials: buildInitials(assignee?.name, assignee?.email),
                assigneeId: newTask.assigned_to,
                assigneeName: assignee?.name ?? null,
                assigneeEmail: assignee?.email ?? null,
                assigneeRole: assignee?.job_role ?? null,
                avatarUrl: assignee?.avatar_url ?? null,
                start_date: newTask.start_date ?? null,
                end_date: newTask.end_date ?? null,
                draft_review_started_at: newTask.draft_review_started_at ?? null,
                draft_review_due_at: newTask.draft_review_due_at ?? null,
                statusLabel: getColumnStatusLabel(columnId, projectColumns),
                canDrag: canMoveTask(newTask.assigned_to, assignees, newTask.start_date),
                checkpointCount: result.checkpointCount ?? 0,
                completedCheckpointCount: result.completedCheckpointCount ?? 0,
                assignees,
              },
              ...getColumnTasks(prev, columnId),
            ],
          }));

          // ---- Upload pending attachments ----
          if (pendingAttachments.length > 0) {
            const failedUploads: string[] = [];
            for (const pending of pendingAttachments) {
              try {
                const timestamp = Date.now();
                const safeName = pending.file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
                const storagePath = `${newTask.id}/${timestamp}_${safeName}`;

                const { error: uploadErr } = await supabase.storage
                  .from("task-attachments")
                  .upload(storagePath, pending.file, {
                    upsert: false,
                    contentType: pending.file.type || "application/octet-stream",
                  });

                if (uploadErr) {
                  failedUploads.push(pending.name);
                  console.error("Attachment upload failed:", pending.name, uploadErr);
                  continue;
                }

                const { error: insertErr } = await supabase
                  .from("task_attachments")
                  .insert({
                    task_id: newTask.id,
                    file_name: pending.file.name,
                    storage_path: storagePath,
                    mime_type: pending.file.type || "application/octet-stream",
                    file_size: pending.file.size,
                    uploaded_by: currentUserId,
                  });

                if (insertErr) {
                  // Rollback storage
                  await supabase.storage.from("task-attachments").remove([storagePath]);
                  failedUploads.push(pending.name);
                  console.error("Attachment metadata insert failed:", pending.name, insertErr);
                }
              } catch (attachErr) {
                failedUploads.push(pending.name);
                console.error("Attachment upload error:", pending.name, attachErr);
              }
            }

            if (failedUploads.length > 0) {
              showBoardNotice(`Some attachments failed to upload: ${failedUploads.join(", ")}`, "Task created with upload issues");
            }
          }
        setNewTaskTitle("");
        setNewTaskAssignee("");
        setNewTaskTargetColumnId(null);
        setNewTaskStatusKey("todo");
        setNewTaskDescription("");
        setNewTaskCheckpoints([]);
        setSelectedAdditionalAssignees([]);
        setNewTaskWorkingDates([]);
        setWorkingDatesDirty(false);
        setPendingAttachments([]);
        setShowCreateTaskModal(false);
        setManHoursRefreshKey((value) => value + 1);
      } catch (error) {
        console.error("Failed to create task:", error);
        const errorMsg = error instanceof Error ? error.message : "Unknown error";
        setCreateTaskError(errorMsg);
      } finally {
        setIsSubmitting(false);
      }
    },
    [projectId, workingDatesValidation, supabase, profile?.id, newTaskDescription, newTaskTargetColumnId, newTaskStatusKey, newTaskAssignee, selectedAdditionalAssignees, newTaskWorkingDates, newTaskCheckpoints, initializeTaskReviewCycle, members, canMoveTask, pendingAttachments, projectColumns, showBoardNotice],
  );

  const handleAddMembers = useCallback(
    async () => {
      if (!projectId) {
        return;
      }

      if (!canManageProjectMembers) {
        showBoardNotice("Only the project owner, project lead, admin, or super admin can add members.");
        console.warn("Unauthorized: Non-manager attempted to add member");
        return;
      }

      const existingMemberIds = new Set(members.map((member) => member.user_id));
      const newUserIds = selectedMemberIds.filter((userId) => !existingMemberIds.has(userId));

      if (newUserIds.length === 0) {
        setSelectedMemberIds([]);
        showBoardNotice("Selected users are already members of this project.");
        return;
      }

      setIsSubmitting(true);

      try {
        console.log("Adding users to project:", { userIds: newUserIds, projectId });

        const { error: memberError } = await supabase.from("project_members").insert(
          newUserIds.map((userId) => ({
            project_id: projectId,
            user_id: userId,
            role: "member",
          })),
        );

        if (memberError) {
          console.error("Member insert error:", memberError);
          throw memberError;
        }

        console.log("Members added successfully");
        setNewMemberSearch("");
        setSelectedMemberIds([]);
        setShowAddMemberModal(false);

        // Reload members
        const { data: updatedMembers } = await supabase
          .from("project_members")
          .select(
            `
              user_id,
              role,
              user:users(id, name, email, job_role, system_role, avatar_url)
            `,
          )
          .eq("project_id", projectId);

        const hidden = await getHiddenIds();
        setMembers((((updatedMembers as unknown) as DbProjectMember[]) ?? []).filter((member) => !hidden.has(member.user_id)));
      } catch (error) {
        console.error("Failed to add member:", error);
        showBoardNotice(error instanceof Error ? error.message : "Failed to add member. Please try again.");
      } finally {
        setIsSubmitting(false);
      }
    },
    [projectId, supabase, canManageProjectMembers, members, selectedMemberIds],
  );

  const handleAddReviewer = useCallback(
    async () => {
      if (!projectId || !selectedReviewerId) {
        return;
      }

      if (!canManageProjectMembers) {
        showBoardNotice("Only project owners, leads, admins, or super admins can assign reviewers.");
        return;
      }

      setManagingReviewerId(selectedReviewerId);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (!accessToken) {
          showBoardNotice("Please sign in again to manage project reviewers.");
          return;
        }

        const response = await fetch(`/api/projects/${projectId}/reviewers`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ userId: selectedReviewerId }),
        });
        const result = (await response.json()) as { reviewer?: ProjectReviewer; error?: string };

        if (!response.ok) {
          throw new Error(result.error ?? "Failed to assign project reviewer.");
        }

        await loadProjectReviewers();

        if (!members.some((member) => member.user_id === selectedReviewerId)) {
          const { data: updatedMembers } = await supabase
            .from("project_members")
            .select(
              `
              user_id,
              role,
              user:users(id, name, email, job_role, system_role, avatar_url)
            `,
            )
            .eq("project_id", projectId);

          const hidden = await getHiddenIds();
        setMembers((((updatedMembers as unknown) as DbProjectMember[]) ?? []).filter((member) => !hidden.has(member.user_id)));
        }

        setReviewerSearch("");
        setSelectedReviewerId("");
      } catch (error) {
        console.error("Failed to assign reviewer", error);
        showBoardNotice(error instanceof Error ? error.message : "Failed to assign project reviewer.");
      } finally {
        setManagingReviewerId(null);
      }
    },
    [canManageProjectMembers, loadProjectReviewers, members, projectId, selectedReviewerId, supabase],
  );

  const handleRemoveReviewer = useCallback(
    async (userId: string) => {
      if (!projectId || !userId) {
        return;
      }

      if (!canManageProjectMembers) {
        showBoardNotice("Only project owners, leads, admins, or super admins can remove reviewers.");
        return;
      }

      setManagingReviewerId(userId);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (!accessToken) {
          showBoardNotice("Please sign in again to manage project reviewers.");
          return;
        }

        const response = await fetch(`/api/projects/${projectId}/reviewers/${userId}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const result = (await response.json()) as { error?: string };

        if (!response.ok) {
          throw new Error(result.error ?? "Failed to remove project reviewer.");
        }

        setReviewers((current) => current.filter((reviewer) => reviewer.user_id !== userId));
      } catch (error) {
        console.error("Failed to remove reviewer", error);
        showBoardNotice(error instanceof Error ? error.message : "Failed to remove project reviewer.");
      } finally {
        setManagingReviewerId(null);
      }
    },
    [canManageProjectMembers, projectId, supabase],
  );

  const handlePromoteMember = useCallback(
    async (userId: string) => {
      if (!userId || !projectId) {
        return;
      }

      if (!canManageProjectMembers) {
        showBoardNotice("Only project managers can promote project leads.");
        return;
      }

      setManagingMemberId(userId);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (!accessToken) {
          showBoardNotice("Please sign in again to manage project members.");
          return;
        }

        const response = await fetch(`/api/projects/${projectId}/members/promote-lead`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ userId }),
        });
        const result = (await response.json()) as { error?: string };

        if (!response.ok) {
          throw new Error(result.error ?? "Failed to promote member to project lead.");
        }

        setMembers((current) =>
          current.map((member) => (member.user_id === userId ? { ...member, role: "lead" } : member)),
        );
        setOpenTeamMemberMenuId(null);
      } catch (error) {
        console.error("Failed to promote member", error);
        showBoardNotice(error instanceof Error ? error.message : "Failed to promote member to project lead.");
      } finally {
        setManagingMemberId(null);
      }
    },
    [projectId, supabase, canManageProjectMembers],
  );

  const handleRemoveMember = useCallback(
    async (userId: string) => {
      if (!userId || !projectId) {
        return;
      }

      if (!canRemoveProjectMembers) {
        showBoardNotice("Only admins can remove project members.");
        return;
      }

      setManagingMemberId(userId);

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;

        if (!accessToken) {
          showBoardNotice("Please sign in again to manage project members.");
          return;
        }

        const response = await fetch(`/api/projects/${projectId}/members/${userId}`, {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
        const result = (await response.json()) as { error?: string };

        if (!response.ok) {
          throw new Error(result.error ?? "Failed to remove member from project.");
        }

        setMembers((current) => current.filter((member) => member.user_id !== userId));
        setSelectedAdditionalAssignees((current) => current.filter((user) => user.id !== userId));
        if (newTaskAssignee === userId) {
          setNewTaskAssignee("");
        }
        setBoardMemberFilter((current) => (current === userId ? "all" : current));
        setColumns((current) => {
          const next = initializeColumnTaskMap(projectColumns);
          projectColumns.forEach((column) => {
            next[column.id] = getColumnTasks(current, column.id).map((task) => {
              const updatedAssignees = task.assignees?.filter((assignee) => assignee.id !== userId);
              return {
                ...task,
                assigneeId: task.assigneeId === userId ? null : task.assigneeId,
                assigneeName: task.assigneeId === userId ? "Unassigned" : task.assigneeName,
                assigneeRole: task.assigneeId === userId ? null : task.assigneeRole,
                assignees: updatedAssignees,
              };
            });
          });
          return next;
        });
        setOpenTeamMemberMenuId(null);
      } catch (error) {
        console.error("Failed to remove member", error);
        showBoardNotice(error instanceof Error ? error.message : "Failed to remove member from project.");
      } finally {
        setManagingMemberId(null);
        setMemberPendingRemoval(null);
      }
    },
    [projectId, supabase, canRemoveProjectMembers, newTaskAssignee, projectColumns],
  );

  const requestRemoveMember = useCallback((member: DbProjectMember) => {
    setMemberPendingRemoval(member);
    setOpenTeamMemberMenuId(null);
  }, []);

  const confirmRemoveMember = useCallback(() => {
    if (!memberPendingRemoval) {
      return;
    }

    void handleRemoveMember(memberPendingRemoval.user_id);
  }, [handleRemoveMember, memberPendingRemoval]);

  useEffect(() => {
    if (!showAddMemberModal) {
      return;
    }

    let isMounted = true;

    const loadDirectoryUsers = async () => {
      const { data, error } = await supabase
        .from("users")
        .select("id, name, email, job_role, system_role, avatar_url")
        .order("name", { ascending: true });

      if (error) {
        console.error("Failed to load users for member search", error);
        return;
      }

      if (isMounted) {
        const hidden = await getHiddenIds();
        setDirectoryUsers(((data as DbUser[] | null | undefined) ?? []).filter((user) => !hidden.has(user.id)));
      }
    };

    void loadDirectoryUsers();

    return () => {
      isMounted = false;
    };
  }, [showAddMemberModal, supabase]);

  const loadBoard = useCallback(async () => {
    if (!projectId) {
      setColumns({});
      setErrorMessage("Missing project identifier");
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      // 1. Fetch project columns
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const boardActorId = sessionData.session?.user?.id ?? profile?.id ?? null;
      if (!token) throw new Error("Please sign in again to load this board.");
      const colsRes = await fetch(`/api/projects/${projectId}/columns`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const colsJson = await colsRes.json().catch(() => ({}));
      if (!colsRes.ok) throw new Error(colsJson.error ?? "Failed to load project columns.");
      if (!Array.isArray(colsJson.columns) || colsJson.columns.length === 0) {
        throw new Error("This project has no board columns.");
      }
      const fetchedColumns = colsJson.columns as BoardColumnDefinition[];
      setProjectColumns(fetchedColumns);

      // 2. Fetch tasks
      const { data: taskRows, error: taskError } = await supabase
        .from("tasks")
        .select("id, title, description, status, column_id, assigned_to, start_date, end_date, draft_review_started_at, draft_review_due_at, created_at, completed_at")
        .eq("project_id", projectId)
        .order("created_at", { ascending: false, nullsFirst: false });

      if (taskError) {
        throw taskError;
      }

      let updatesMap: Record<string, number> = {};
      try {
        const { data: updatesData, error: updatesError } = await supabase
          .from("task_updates")
          .select("task_id")
          .eq("project_id", projectId);

        if (!updatesError) {
          updatesMap = (((updatesData as Array<{ task_id: string | null }> | null | undefined) ?? []).filter(
            (row): row is { task_id: string } => Boolean(row.task_id),
          )).reduce<Record<string, number>>((acc, row) => {
            acc[row.task_id] = (acc[row.task_id] ?? 0) + 1;
            return acc;
          }, {});

          setTaskUpdateCounts(updatesMap);
        }
      } catch {
        updatesMap = {};
      }

      const assignedIds = Array.from(
        new Set(
          ((taskRows as DbTask[] | null | undefined) ?? [])
            .map((task) => task.assigned_to)
            .filter((id): id is string => Boolean(id)),
        ),
      );

      let usersById: Record<string, DbUser> = {};

      if (assignedIds.length > 0) {
        const { data: userRows, error: userError } = await supabase
          .from("users")
          .select("id, name, email, job_role, system_role, avatar_url")
          .in("id", assignedIds);

        if (userError) {
          throw userError;
        }

        usersById = ((userRows as DbUser[] | null | undefined) ?? []).reduce<Record<string, DbUser>>((acc, user) => {
          acc[user.id] = user;
          return acc;
        }, {});
      }

      const groupedColumns = initializeColumnTaskMap(fetchedColumns);

      // Fetch multi-assignees for all tasks
      const allTaskIds = ((taskRows as DbTask[] | null | undefined) ?? []).map(t => t.id);
      let checkpointCountsMap: Record<string, { checkpointCount: number; completedCheckpointCount: number }> = {};
      if (allTaskIds.length > 0) {
        try {
          const { data: checkpointCountRows, error: checkpointCountError } = await supabase.rpc("get_task_checkpoint_counts", {
            p_project_id: projectId,
            p_task_ids: allTaskIds,
            p_actor_id: boardActorId,
          });

          if (!checkpointCountError && checkpointCountRows) {
            checkpointCountsMap = ((checkpointCountRows as Array<{
              task_id: string;
              checkpoint_count: number;
              completed_checkpoint_count: number;
            }> | null) ?? []).reduce<Record<string, { checkpointCount: number; completedCheckpointCount: number }>>((acc, row) => {
              acc[row.task_id] = {
                checkpointCount: row.checkpoint_count ?? 0,
                completedCheckpointCount: row.completed_checkpoint_count ?? 0,
              };
              return acc;
            }, {});
          }
        } catch {
          checkpointCountsMap = {};
        }
      }
      let assigneesMap: Record<string, { id: string; name: string | null; email: string | null }[]> = {};
      if (allTaskIds.length > 0) {
        try {
          // In batches, so a large board does not make one over-long request.
          const { data: assigneesData } = await fetchByIds(allTaskIds, (ids) =>
            supabase
              .from("task_assignees")
              .select("task_id, user:users(id, name, email, avatar_url)")
              .in("task_id", ids),
          );

          if (assigneesData) {
            (assigneesData as any[]).forEach((row: any) => {
              if (!row.task_id || !row.user) return;
              if (!assigneesMap[row.task_id]) assigneesMap[row.task_id] = [];
              assigneesMap[row.task_id].push(row.user);
            });
          }
        } catch {
          // task_assignees table may not exist yet — fail silently
        }
      }

      const hidden = await getHiddenIds();
      ((taskRows as DbTask[] | null | undefined) ?? []).forEach((row) => {
        if (isHiddenTask(hidden, [row.assigned_to, ...(assigneesMap[row.id] ?? []).map((u) => u.id)])) return;
        const columnId = resolveTaskColumnId(row, fetchedColumns);
        const targetTasks = getColumnTasks(groupedColumns, columnId);
        const assignee = row.assigned_to && !hidden.has(row.assigned_to) ? usersById[row.assigned_to] : undefined;

        // Build multi-assignee list: primary + additional (deduplicated)
        const multiUsers = (assigneesMap[row.id] ?? []).filter((u) => !hidden.has(u.id));
        const primaryUser = assignee ? { id: assignee.id, name: assignee.name ?? null, email: assignee.email ?? null, avatar_url: assignee.avatar_url ?? null } : null;
        const assignees = [
          ...(primaryUser ? [primaryUser] : []),
          ...multiUsers.filter(u => u.id !== primaryUser?.id),
        ];

        groupedColumns[columnId] = [...targetTasks, {
          id: row.id,
          column_id: row.column_id ?? columnId,
          sourceColumnId: row.column_id ?? null,
          status: row.status ?? "todo",
          title: row.title?.trim() || "Untitled task",
          description: row.description,
          accent: getColumnAccent(columnId, fetchedColumns),
          initials: buildInitials(assignee?.name, assignee?.email),
          assigneeId: row.assigned_to,
          assigneeName: assignee?.name ?? null,
          assigneeEmail: assignee?.email ?? null,
          assigneeRole: assignee?.job_role ?? null,
          avatarUrl: assignee?.avatar_url ?? null,
          start_date: row.start_date,
          end_date: row.end_date,
          draft_review_started_at: row.draft_review_started_at,
          draft_review_due_at: row.draft_review_due_at,
          created_at: row.created_at,
          completed_at: row.completed_at,
          statusLabel: getColumnStatusLabel(columnId, fetchedColumns),
          canDrag: canMoveTask(row.assigned_to, assignees, row.start_date),
          updatesCount: updatesMap[row.id] ?? 0,
          checkpointCount: checkpointCountsMap[row.id]?.checkpointCount ?? 0,
          completedCheckpointCount: checkpointCountsMap[row.id]?.completedCheckpointCount ?? 0,
          assignees,
        }];
      });

      setColumns(groupedColumns);
      setErrorMessage(null);
    } catch (error) {
      console.error("Failed to load board", error);
      setColumns({});
      setErrorMessage("Failed to load board tasks.");
    } finally {
      setLoading(false);
    }
  }, [canMoveTask, profile?.id, projectId, supabase]);

  useEffect(() => {
    void loadBoard();

    const handleAiTaskCreated = (event: Event) => {
      const detail = (event as CustomEvent<{ projectId?: string }>).detail;
      if (detail?.projectId !== projectId) return;
      void loadBoard();
    };

    window.addEventListener("ai-task-created", handleAiTaskCreated);

    return () => {
      window.removeEventListener("ai-task-created", handleAiTaskCreated);
    };
  }, [loadBoard, projectId]);

  useEffect(() => {
    void loadTaskUpdateCounts();
  }, [loadTaskUpdateCounts]);

  useEffect(() => {
    if (!projectId) {
      return;
    }

    setColumns((current) => applyTaskUpdateCounts(current));
  }, [applyTaskUpdateCounts, projectId, taskUpdateCounts]);

  const onTaskDragStart = useCallback(
    (taskId: string, from: ColumnId) => {
      if (pendingStatusTaskIds.has(taskId)) {
        return;
      }

      const task = getColumnTasks(columns, from).find((item) => item.id === taskId);
      const canMove = canMoveTask(task?.assigneeId ?? null, task?.assignees, task?.start_date);

      if (!canMove) {
        console.warn("Unauthorized action");
        return;
      }

      setActiveDrag({ taskId, from });
    },
    [columns, canMoveTask, pendingStatusTaskIds],
  );

  const onTaskDragEnd = useCallback(() => {
    setActiveDrag(null);
    setDragOverColumn(null);
  }, []);

  const updateTaskStatus = useCallback(
    async (taskId: string, destination: ColumnId, source: ColumnId): Promise<StatusUpdateOutcome> => {
      const sourceTask = getColumnTasks(columns, source).find((task) => task.id === taskId);
      const canMove = canMoveTask(sourceTask?.assigneeId ?? null, sourceTask?.assignees, sourceTask?.start_date);

      if (!canMove) {
        console.warn("Unauthorized action");
        return { success: false, error: "You do not have permission to update this task status." };
      }

      const destCol = projectColumns.find((c) => c.id === destination);
      if (!destCol) return { success: false, error: "The destination column is unavailable." };
      const nextStatus = destCol.status_key;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const accessToken = sessionData.session?.access_token;
        if (!accessToken) {
          return { success: false, error: "Please sign in again to update task status." };
        }

        const currentStatus = sourceTask?.status
          ?? projectColumns.find((column) => column.id === source)?.status_key
          ?? "todo";
        const isSameStatus = currentStatus === nextStatus;
        const response = await fetch(`/api/tasks/${taskId}/${isSameStatus ? "column" : "status"}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(isSameStatus ? { columnId: destination } : { status: nextStatus, columnId: destination }),
        });
        const result = (await response.json()) as StatusUpdateResult;

        if (!response.ok) {
          return {
            success: false,
            error: result.error ?? "Failed to update task status.",
            pendingReviewers: result.pendingReviewers,
          };
        }

        return { success: true, task: result.task };
      } catch (error) {
        return {
          success: false,
          error: error instanceof Error ? error.message : "Failed to update task status.",
        };
      }
    },
    [supabase, columns, canMoveTask, projectColumns],
  );

  const onColumnDrop = useCallback(
    (destination: ColumnId, completing?: { taskId: string; from: ColumnId }) => {
      const move = completing ?? activeDrag;
      if (!move) {
        return;
      }

      const { taskId, from } = move;

      if (pendingStatusTaskIds.has(taskId)) {
        setActiveDrag(null);
        setDragOverColumn(null);
        return;
      }

      if (from === destination) {
        setActiveDrag(null);
        setDragOverColumn(null);
        return;
      }

      const sourceTask = getColumnTasks(columns, from).find((task) => task.id === taskId);
      const canMove = canMoveTask(sourceTask?.assigneeId ?? null, sourceTask?.assignees, sourceTask?.start_date);
      if (!sourceTask || !canMove) {
        console.warn("Unauthorized action");
        setActiveDrag(null);
        setDragOverColumn(null);
        return;
      }

      const destCol = projectColumns.find((c) => c.id === destination);
      if (!destCol) {
        setActiveDrag(null);
        setDragOverColumn(null);
        showBoardNotice("The destination column is unavailable. Refresh the board and try again.", "Unable to move task");
        return;
      }
      const nextStatus = destCol.status_key;
      const nextLabel = destCol.title;
      const nextAccent = getColumnAccent(destination, projectColumns);

      const originalIndex = getColumnTasks(columns, from).findIndex((task) => task.id === taskId);
      const optimisticTask: Task = {
        ...sourceTask,
        column_id: destination,
        status: nextStatus,
        statusLabel: nextLabel,
        accent: nextAccent,
      };

      setPendingStatusTaskIds((current) => {
        const next = new Set(current);
        next.add(taskId);
        return next;
      });

      // Optimistic move: update the board before waiting for the status API.
      setColumns((current) => ({
        ...current,
        [from]: getColumnTasks(current, from).filter((task) => task.id !== taskId),
        [destination]: [
          optimisticTask,
          ...getColumnTasks(current, destination).filter((task) => task.id !== taskId),
        ],
      }));

      void (async () => {
        try {
          const result = await updateTaskStatus(taskId, destination, from);

          if (!result.success) {
            // Roll back only this task so other concurrent task moves are preserved.
            setColumns((current) => {
              const withoutTask = { ...current };
              Object.keys(withoutTask).forEach((columnId) => {
                withoutTask[columnId] = getColumnTasks(withoutTask, columnId).filter((task) => task.id !== taskId);
              });
              const sourceTasks = getColumnTasks(withoutTask, from);
              const rollbackIndex = Math.max(0, Math.min(originalIndex, sourceTasks.length));

              return {
                ...withoutTask,
                [from]: [
                  ...sourceTasks.slice(0, rollbackIndex),
                  sourceTask,
                  ...sourceTasks.slice(rollbackIndex),
                ],
              };
            });

            const pendingNames = result.pendingReviewers?.filter(Boolean) ?? [];
            setBoardNotice({
              title: "Unable to move task",
              detail: pendingNames.length > 0
                ? `Pending reviews: ${pendingNames.join(", ")}`
                : result.error ?? "The task could not be moved.",
            });
            return;
          }

          setManHoursRefreshKey((current) => current + 1);

          if (result.task) {
            const updatedTask = result.task;
            setColumns((current) => ({
              ...current,
              [destination]: getColumnTasks(current, destination).map((task) =>
                task.id === taskId
                  ? {
                      ...task,
                      status: updatedTask.status,
                      ...(updatedTask.progress !== undefined ? { progress: updatedTask.progress } : {}),
                      completed_at: updatedTask.completed_at,
                      updated_at: updatedTask.updated_at,
                      draft_review_started_at: updatedTask.draft_review_started_at,
                      draft_review_due_at: updatedTask.draft_review_due_at,
                    }
                  : task,
              ),
            }));
          }

          const sourceColumn = projectColumns.find((column) => column.id === from);
          if (isReviewColumn(sourceColumn) || isReviewColumn(destCol)) {
            setReviewProgressRefreshVersion((current) => current + 1);
          }
        } finally {
          setPendingStatusTaskIds((current) => {
            const next = new Set(current);
            next.delete(taskId);
            return next;
          });
        }
      })();
      setActiveDrag(null);
      setDragOverColumn(null);
    },
    [activeDrag, canMoveTask, columns, pendingStatusTaskIds, projectColumns, updateTaskStatus],
  );

  // Finishing a task stops its timer. Custom columns stay "in progress", whatever
  // their name says, so this moves the task to the real Done column.
  const onCompleteTask = useCallback(
    (taskId: string, from: ColumnId) => {
      const doneColumn =
        projectColumns.find((column) => column.stage_type === "done") ??
        projectColumns.find((column) => column.status_key === "done");
      if (!doneColumn) {
        showBoardNotice("This board has no Done column.", "Unable to finish task");
        return;
      }
      onColumnDrop(doneColumn.id, { taskId, from });
    },
    [onColumnDrop, projectColumns],
  );

  // Back to the first "in progress" column, with the reason kept for Quality and rework.
  const onSendBack = useCallback(
    async (taskId: string, from: ColumnId, reason: string) => {
      const column =
        projectColumns.find((item) => item.status_key === "in_progress") ??
        projectColumns.find((item) => item.stage_type === "in_progress");
      if (!column) {
        showBoardNotice("This board has no In Progress column.", "Unable to send back");
        return;
      }
      onColumnDrop(column.id, { taskId, from });
      const { data } = await session.auth.getSession();
      const response = await fetch(`/api/tasks/${taskId}/rework-reason`, {
        method: "POST",
        headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      if (!response.ok) showBoardNotice("The reason could not be saved.", "Send back");
    },
    [onColumnDrop, projectColumns],
  );

  const onDeleteTask = useCallback(
    async (taskId: string, column: ColumnId) => {
      const sourceTasks = getColumnTasks(columns, column);
      const originalIndex = sourceTasks.findIndex((task) => task.id === taskId);
      const existingTask = originalIndex >= 0 ? sourceTasks[originalIndex] : undefined;
      if (!existingTask) {
        return;
      }

      // Permission: owner/admin OR assignee (primary or multi)
      const isAssignee = existingTask.assigneeId === profile?.id;
      const isMultiAssignee = existingTask.assignees?.some(u => u.id === profile?.id);
      const canDelete = canManageProject || isAssignee || isMultiAssignee;

      if (!canDelete) {
        showBoardNotice("You don't have permission to delete this task.");
        return;
      }

      setColumns((current) => ({
        ...current,
        [column]: getColumnTasks(current, column).filter((task) => task.id !== taskId),
      }));

      console.log("Deleting task:", { taskId, projectId });

      const { error } = await supabase.from("tasks").delete().eq("id", taskId).eq("project_id", projectId);

      if (error) {
        console.error("Task delete error:", error);
        setColumns((current) => {
          const withoutTask = getColumnTasks(current, column).filter((task) => task.id !== taskId);
          const rollbackIndex = Math.max(0, Math.min(originalIndex, withoutTask.length));
          return {
            ...current,
            [column]: [
              ...withoutTask.slice(0, rollbackIndex),
              existingTask,
              ...withoutTask.slice(rollbackIndex),
            ],
          };
        });
      } else {
        console.log("Task deleted successfully");
      }
    },
    [columns, projectId, supabase, canManageProject, profile?.id],
  );

  const handleMarkTaskReviewed = useCallback(
    async (taskId: string) => {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      if (!accessToken) {
        showBoardNotice("Please sign in again to mark your review complete.");
        return;
      }

      const response = await fetch(`/api/tasks/${taskId}/review-approvals/mark-reviewed`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        showBoardNotice(result.error ?? "Failed to mark review complete.");
        return;
      }

      setReviewProgressByTaskId((current) => {
        const progress = current[taskId];
        if (!progress || progress.currentUserStatus !== "pending") {
          return current;
        }

        return {
          ...current,
          [taskId]: {
            ...progress,
            reviewed: progress.reviewed + 1,
            pending: Math.max(0, progress.pending - 1),
            currentUserStatus: "reviewed",
          },
        };
      });
      setReviewProgressRefreshVersion((current) => current + 1);
    },
    [supabase],
  );

  const findTaskFromColumns = useCallback(
    (taskId: string): Task | null => {
      for (const taskList of Object.values(columns)) {
        const found = taskList?.find((t) => t.id === taskId);
        if (found) return found;
      }
      return null;
    },
    [columns],
  );

  const closeEditTask = useCallback(() => {
    setEditingTask(null);
    setEditPrimaryAssigneeId(null);
    setEditAssigneeIds([]);
    setEditWorkingDates([]);
    setEditOriginalWorkingDates([]);
    setEditScheduleState(null);
    setEditScheduleError(null);
    setEditScheduleReason("");
    setEditScheduleReasonRequired(false);
    setEditScheduleReasonError(null);
  }, []);

  const loadEditWorkingDates = useCallback(async (task: Task) => {
    setEditScheduleError(null);
    setEditScheduleState(null);
    setEditWorkingDates([]);
    try {
      const schedule = taskSchedules.getSchedule(task.id) ?? await taskSchedules.load(task.id);
      if (!schedule) return;
      const dates = schedule.scheduleState === "configured"
        ? schedule.dates
        : legacyWorkingDates(task, schedule.todayLocalDate || projectToday);
      setEditWorkingDates(dates);
      setEditOriginalWorkingDates(dates);
      setEditScheduleState(schedule.scheduleState);
    } catch (error) {
      setEditScheduleError(error instanceof Error ? error.message : "Unable to load working dates.");
    }
  }, [projectToday, taskSchedules.getSchedule, taskSchedules.load]);

  const handleEditTask = useCallback(
    async (taskId: string, target: "task" | "working-dates" = "task") => {
      const task = findTaskFromColumns(taskId);
      if (!task) return;

      if (!canEditTaskSchedule(task)) {
        showBoardNotice("You don't have permission to edit this task.");
        return;
      }

      setEditScheduleReason("");
      setEditScheduleReasonRequired(false);
      setEditScheduleReasonError(null);
      setEditingTask({ ...task, description: task.description ?? null });
      const assignedIds = [...new Set([
        ...(task.assigneeId ? [task.assigneeId] : []),
        ...(task.assignees ?? []).map((assignee) => assignee.id),
      ])];
      setEditPrimaryAssigneeId(task.assigneeId ?? null);
      setEditAssigneeIds(assignedIds);
      void loadEditWorkingDates(task);
      void supabase
          .from("tasks")
          .select("description")
          .eq("id", taskId)
          .eq("project_id", projectId)
          .single()
          .then(({ data }) => {
            setEditingTask((current) => current?.id === taskId
              ? { ...current, description: (data as { description?: string | null } | null)?.description ?? null }
              : current);
          });
    },
    [canEditTaskSchedule, findTaskFromColumns, loadEditWorkingDates, projectId, supabase],
  );
  editTaskRequestRef.current = handleEditTask;
  const editScheduleLoading = editingTask ? taskSchedules.getLoading(editingTask.id) : false;
  const resolvedEditScheduleError = editScheduleError
    ?? (editingTask ? taskSchedules.getError(editingTask.id) : null);

  const handleUpdateTask = useCallback(async () => {
    if (!editingTask) return;
    if (!editingTask.title.trim()) {
      setEditScheduleError("Task title is required.");
      return;
    }
    if (!editWorkingDates.length) {
      setEditScheduleError("Select at least one working date.");
      return;
    }
    if (editScheduleReasonRequired && !editScheduleReason.trim()) {
      setEditScheduleReasonError(HISTORICAL_REASON_MESSAGE);
      return;
    }

    setIsSavingEdit2(true);
    setEditScheduleError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Please sign in again to update this task.");
      const response = await fetch(`/api/tasks/${editingTask.id}/working-dates`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editingTask.title.trim(),
          description: editingTask.description ?? null,
          workingDates: editWorkingDates,
          reason: editScheduleReason.trim() || null,
        }),
      });
      const result = await response.json().catch(() => ({})) as { error?: string; message?: string; code?: string; requiresReason?: boolean; schedule?: TaskWorkingSchedule };
      if (isHistoricalReasonRequired(result)) {
        setEditScheduleReasonRequired(true);
        setEditScheduleReasonError(HISTORICAL_REASON_MESSAGE);
        return;
      }
      if (result.code === DUE_DATE_APPROVAL_REQUIRED) {
        setEditScheduleReasonRequired(true);
        setEditScheduleReasonError(result.error ?? "Write why you need the new dates.");
        return;
      }
      if (response.status === 202 && (result as { requested?: boolean }).requested) {
        showBoardNotice((result as { message?: string }).message ?? "Sent to the CEO.");
        closeEditTask();
        return;
      }
      if (!response.ok) throw new Error(result.error ?? "Failed to update task.");
      const currentSchedule = taskSchedules.getSchedule(editingTask.id);
      if (result.schedule) {
        handleScheduleChanged(editingTask.id, {
          ...result.schedule,
          extensions: result.schedule.extensions ?? currentSchedule?.extensions ?? [],
          dateDetails: result.schedule.dateDetails ?? currentSchedule?.dateDetails ?? {},
        });
      } else {
        await handleExtensionChanged(editingTask.id);
      }
      setColumns((prev) => {
        const updated = { ...prev };
        Object.keys(updated).forEach((colId) => {
          updated[colId] = getColumnTasks(updated, colId).map((task) => task.id === editingTask.id
            ? { ...task, title: editingTask.title.trim(), description: editingTask.description }
            : task);
        });
        return updated;
      });
      if (canEditTaskAssignments) {
        const additionalAssigneeIds = editAssigneeIds.filter((userId) => userId !== editPrimaryAssigneeId);
        const assignmentResponse = await fetch(`/api/tasks/${editingTask.id}/assignees`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            primaryAssigneeId: editPrimaryAssigneeId,
            additionalAssigneeIds,
          }),
        });
        const assignmentResult = await assignmentResponse.json().catch(() => ({})) as {
          error?: string;
          primaryAssigneeId?: string | null;
          assignees?: Array<{ id: string; name: string | null; email: string | null; avatar_url?: string | null }>;
        };
        if (!assignmentResponse.ok) {
          const { data: taskRow } = await supabase
            .from("tasks")
            .select("assigned_to")
            .eq("id", editingTask.id)
            .eq("project_id", projectId)
            .single();
          const { data: additionalRows } = await supabase
            .from("task_assignees")
            .select("user_id")
            .eq("task_id", editingTask.id);
          const authoritativePrimaryId = (taskRow as { assigned_to?: string | null } | null)?.assigned_to ?? null;
          setEditPrimaryAssigneeId(authoritativePrimaryId);
          setEditAssigneeIds([...new Set([
            ...(authoritativePrimaryId ? [authoritativePrimaryId] : []),
            ...((additionalRows as Array<{ user_id: string }> | null) ?? []).map((row) => row.user_id),
          ])]);
          throw new Error(`Task fields were saved, but assignments were not: ${assignmentResult.error ?? "Failed to update task assignments."}`);
        }

        const primaryAssigneeId = assignmentResult.primaryAssigneeId ?? null;
        const assignees = assignmentResult.assignees ?? editAssigneeIds.flatMap((userId) => {
          const user = members.find((member) => member.user_id === userId)?.user;
          return user ? [{
            id: user.id,
            name: user.name,
            email: user.email,
            avatar_url: user.avatar_url,
          }] : [];
        });
        const primaryAssignee = assignees.find((assignee) => assignee.id === primaryAssigneeId) ?? null;
        setColumns((current) => {
          const next = { ...current };
          Object.keys(next).forEach((columnId) => {
            next[columnId] = getColumnTasks(next, columnId).map((task) => task.id === editingTask.id
              ? {
                  ...task,
                  assigneeId: primaryAssigneeId,
                  assigneeName: primaryAssignee?.name ?? null,
                  assigneeEmail: primaryAssignee?.email ?? null,
                  assigneeRole: members.find((member) => member.user_id === primaryAssigneeId)?.user?.job_role ?? null,
                  avatarUrl: primaryAssignee?.avatar_url ?? null,
                  initials: buildInitials(primaryAssignee?.name, primaryAssignee?.email),
                  assignees,
                  canDrag: canMoveTask(primaryAssigneeId, assignees, task.start_date),
                }
              : task);
          });
          return next;
        });
        updateTaskDetailsAssignees(
          editingTask.id,
          primaryAssignee?.name ?? primaryAssignee?.email ?? "Unassigned",
          assignees,
        );
      }
      closeEditTask();
    } catch (err) {
      console.error("Failed to update task", err);
      setEditScheduleError(err instanceof Error ? err.message : "Failed to update task.");
    } finally {
      setIsSavingEdit2(false);
    }
  }, [canEditTaskAssignments, canMoveTask, closeEditTask, editAssigneeIds, editPrimaryAssigneeId, editScheduleReason, editScheduleReasonRequired, editWorkingDates, editingTask, handleExtensionChanged, handleScheduleChanged, members, projectId, supabase, taskSchedules.getSchedule, updateTaskDetailsAssignees]);

  const claimTask = useCallback(
    async (taskId: string) => {
      if (!profile?.id) {
        return;
      }

      let previousAssignee: string | null = null;
      for (const taskList of Object.values(columns)) {
        const foundTask = taskList?.find((task) => task.id === taskId);
        if (foundTask) {
          previousAssignee = foundTask.assigneeId ?? null;
          break;
        }
      }

      const sourceTask = findTaskFromColumns(taskId);
      const additionalAssigneeIds = (sourceTask?.assignees ?? [])
        .map((assignee) => assignee.id)
        .filter((userId) => userId !== profile.id && userId !== previousAssignee);
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;
      if (!accessToken) {
        showBoardNotice("Please sign in again to claim this task.");
        return;
      }

      const response = await fetch(`/api/tasks/${taskId}/assignees`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          primaryAssigneeId: profile.id,
          additionalAssigneeIds,
        }),
      });
      const result = (await response.json()) as { error?: string };

      if (!response.ok) {
        console.error("Failed to claim task", result.error);
        showBoardNotice(result.error ?? "Failed to claim task.");
        return;
      }

      setManHoursRefreshKey((current) => current + 1);

      if (previousAssignee !== profile.id) {
        const { data: authData } = await supabase.auth.getUser();
        const currentUserId = authData.user?.id;
        if (!currentUserId) {
          console.error("Task log insert skipped: missing authenticated user");
          return;
        }

        await insertTaskLog({
          taskId,
          action: "assigned",
          fromStatus: null,
          toStatus: null,
          userId: currentUserId,
        });
      }

      await loadBoard();
    },
    [profile?.id, supabase, projectId, insertTaskLog, loadBoard],
  );

  // Deep linking for task ID
  useEffect(() => {
    if (!loading && deepLinkTaskId && !hasOpenedDeepLinkRef.current) {
      let foundColumn: ColumnId | null = null;
      for (const col of projectColumns) {
        if (getColumnTasks(columns, col.id).some(t => t.id === deepLinkTaskId)) {
          foundColumn = col.id;
          break;
        }
      }

      if (foundColumn) {
        hasOpenedDeepLinkRef.current = true;
        void handleOpenTaskDetails(deepLinkTaskId, foundColumn);

        // Remove the parameter from URL to prevent reopening on subsequent closes
        try {
          const url = new URL(window.location.href);
          url.searchParams.delete("taskId");
          window.history.replaceState({}, "", url.toString());
        } catch { /* silent */ }
      } else {
        // If it wasn't found but we finished loading, mark as checked so we don't keep trying
        hasOpenedDeepLinkRef.current = true;
      }
    }
  }, [loading, deepLinkTaskId, columns, handleOpenTaskDetails]);

// Column management handlers
  const handleColumnDragStart = (columnId: string, event: React.DragEvent<HTMLDivElement>) => {
    if (!canManageProjectColumns) {
      event.preventDefault();
      return;
    }
    const colIndex = projectColumns.findIndex((c) => c.id === columnId);
    const col = projectColumns[colIndex];
    if (colIndex === 0 || col?.is_locked || col?.stage_type === "todo") {
      event.preventDefault();
      return;
    }
    event.dataTransfer.setData("text/plain", columnId);
    event.dataTransfer.effectAllowed = "move";
    setActiveColumnDrag(columnId);
  };

  const handleColumnDragOver = (columnId: string, event: React.DragEvent<HTMLDivElement>) => {
    if (!activeColumnDrag || activeColumnDrag === columnId) return;
    const targetIndex = projectColumns.findIndex((c) => c.id === columnId);
    if (targetIndex === 0) return;
    const targetCol = projectColumns[targetIndex];
    if (targetCol?.is_locked || targetCol?.stage_type === "todo") return;

    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    if (columnDragOverId !== columnId) {
      setColumnDragOverId(columnId);
    }
  };

  const handleColumnDragEnd = () => {
    setActiveColumnDrag(null);
    setColumnDragOverId(null);
  };

  const handleColumnDrop = async (targetColumnId: string, event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!activeColumnDrag || activeColumnDrag === targetColumnId) {
      setActiveColumnDrag(null);
      setColumnDragOverId(null);
      return;
    }

    const sourceColId = activeColumnDrag;
    setActiveColumnDrag(null);
    setColumnDragOverId(null);

    const fromIndex = projectColumns.findIndex((c) => c.id === sourceColId);
    const toIndex = projectColumns.findIndex((c) => c.id === targetColumnId);

    if (fromIndex === -1 || toIndex === -1) return;
    if (fromIndex === 0 || toIndex === 0) return;

    const reordered = [...projectColumns];
    const [movedCol] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, movedCol);

    if (reordered[0]?.stage_type !== "todo" || !reordered[0]?.is_locked) {
      return;
    }

    const updatedWithOrder = reordered.map((col, idx) => ({ ...col, sort_order: idx }));
    setProjectColumns(updatedWithOrder);

    try {
      const token = await getAccessToken();
      if (!token) return;

      const response = await fetch(`/api/projects/${projectId}/columns/reorder`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ columnIds: updatedWithOrder.map((c) => c.id) }),
      });

      if (!response.ok) {
        console.error("Failed to persist column reorder");
        void loadBoard();
      }
    } catch (err) {
      console.error("Failed to reorder columns", err);
      void loadBoard();
    }
  };

  const handleAddColumnSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const title = addColumnTitle.trim();
    if (!title) {
      setAddColumnError("Column title is required.");
      return;
    }
    if (title.length > 50) {
      setAddColumnError("Column title cannot exceed 50 characters.");
      return;
    }

    setIsAddingColumn(true);
    setAddColumnError(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in again.");

      const response = await fetch(`/api/projects/${projectId}/columns`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          colorKey: addColumnColor,
          trackManHours: addColumnTracksHours,
          finalDone: addColumnFinalDone,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Failed to create column.");
      }

      const newCol: BoardColumnDefinition = result.column;
      setProjectColumns((current) => [...current, newCol]);
      setColumns((current) => ({ ...current, [newCol.id]: [] }));
      setShowAddColumnModal(false);
      setAddColumnTitle("");
      setAddColumnColor("indigo");
      setAddColumnTracksHours(true);
      setAddColumnFinalDone(false);
    } catch (err) {
      setAddColumnError(err instanceof Error ? err.message : "Failed to create column.");
    } finally {
      setIsAddingColumn(false);
    }
  };

  const handleEditColumnSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingColumn || isEditingColumn) return;
    const title = editColumnTitle.trim();
    if (!title) {
      setEditColumnError("Column name is required.");
      return;
    }
    if (title.length > 50) {
      setEditColumnError("Column name cannot exceed 50 characters.");
      return;
    }

    setIsEditingColumn(true);
    setEditColumnError(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in again.");

      const response = await fetch(`/api/projects/${projectId}/columns/${editingColumn.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title,
          colorKey: editColumnColor,
          trackManHours: editColumnTracksHours,
          finalDone: editColumnFinalDone,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Failed to edit column.");
      }

      const updated = result.column as BoardColumnDefinition;
      setProjectColumns((current) => current.map((col) => (col.id === editingColumn.id ? updated : col)));
      setEditingColumn(null);
      setEditColumnTitle("");
      setManHoursRefreshKey((current) => current + 1);
    } catch (err) {
      setEditColumnError(err instanceof Error ? err.message : "Failed to edit column.");
    } finally {
      setIsEditingColumn(false);
    }
  };

  const handleDeleteColumnSubmit = async () => {
    if (!deletingColumn) return;
    const colId = deletingColumn.column.id;

    if (deletingColumn.taskCount > 0 && !moveTasksTargetId) {
      setDeleteError("Please select a destination column to move tasks to.");
      return;
    }

    setIsDeletingColumn(true);
    setDeleteError(null);

    try {
      const token = await getAccessToken();
      if (!token) throw new Error("Please sign in again.");

      const response = await fetch(`/api/projects/${projectId}/columns/${colId}`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          moveTasksToColumnId: deletingColumn.taskCount > 0 ? moveTasksTargetId : undefined,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error ?? "Failed to delete column.");
      }

      // Optimistically update columns and projectColumns
      setColumns((current) => {
        const next = { ...current };
        const movingTasks = getColumnTasks(next, colId);
        delete next[colId];
        if (movingTasks.length > 0 && moveTasksTargetId) {
          const targetColDef = projectColumns.find((c) => c.id === moveTasksTargetId);
          const targetStatus = targetColDef?.status_key || "in_progress";
          const targetAccent = getColumnAccent(moveTasksTargetId, projectColumns);
          const targetLabel = getColumnStatusLabel(moveTasksTargetId, projectColumns);
          const reassigned = movingTasks.map((t) => ({
            ...t,
            column_id: moveTasksTargetId,
            status: targetStatus,
            accent: targetAccent,
            statusLabel: targetLabel,
          }));
          next[moveTasksTargetId] = [...getColumnTasks(next, moveTasksTargetId), ...reassigned];
        }
        return next;
      });

      setProjectColumns((current) => current.filter((col) => col.id !== colId));
      setDeletingColumn(null);
      setMoveTasksTargetId("");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete column.");
    } finally {
      setIsDeletingColumn(false);
    }
  };

  if (!projectId) {
    return <div className="p-6 text-sm text-red-600">Missing project identifier</div>;
  }

  return (
    <div className="space-y-5">
      {boardNotice ? (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed right-6 top-6 z-[10000] w-[min(420px,calc(100vw-3rem))] rounded-xl border border-red-200 bg-white p-4 shadow-xl shadow-slate-900/10"
        >
          <div className="flex items-start gap-3">
            <div className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-red-500" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-900">{boardNotice.title}</p>
              <p className="mt-1 text-sm leading-5 text-slate-600">{boardNotice.detail}</p>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setBoardNotice(null)}
              className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus:outline-none focus:ring-2 focus:ring-slate-900"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      ) : null}
      {/* PROJECT HEADER + TEAM CONTAINER */}
      {projectLoading ? (
        <div className="text-xs text-slate-500">Loading project...</div>
      ) : project ? (
        <div className="rounded-xl border border-slate-200 p-6">
          <div className="space-y-4">
            {/* HEADER: Title + Description + Buttons */}
            <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
              <button
                type="button"
                title="View project details"
                onClick={() => setShowProjectOverviewModal(true)}
                className="-m-2 flex-1 cursor-pointer rounded-lg p-2 text-left transition hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                <h1 className="text-2xl font-semibold text-slate-900">{project.name || "Untitled Project"}</h1>
                {project.description ? (
                  <p className="mt-1 text-sm text-slate-600 hover:underline">{project.description}</p>
                ) : null}
                {(project.start_date || project.end_date) && (
                  <p className="text-sm text-slate-500 mt-1">
                    {project.start_date && `Start: ${new Date(project.start_date).toLocaleDateString()}`}
                    {" "}
                    {project.end_date && `• Due: ${formatProjectDate(project.end_date, projectTimeZone)}`}
                  </p>
                )}
              </button>
              <div className="flex flex-col gap-2 xl:items-end">
                {timerStart && timerNow !== null && timerNow >= timerStart ? (
                  <p className="text-sm tabular-nums text-slate-500">
                    Running for {Math.floor((timerNow - timerStart) / 86_400_000)} days
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    onClick={() => router.push("/dashboard/projects")}
                    variant="outline"
                    className="h-10 gap-2"
                  >
                    <ArrowLeft size={16} />
                    All projects
                  </Button>
                  {canManageProjectMembers && (
                    <Button
                      onClick={() => {
                        setProjectTeamTab("add");
                        setShowAddMemberModal(true);
                      }}
                      variant="outline"
                    className="h-10 gap-2"
                    >
                      <Users size={16} />
                      Manage team
                    </Button>
                  )}
                  <Button
                    onClick={() => void handleExportTasks()}
                    disabled={isExporting}
                    variant="outline"
                    className="h-10 gap-2 disabled:opacity-50"
                  >
                    <FileDown size={16} />
                    {isExporting ? "Exporting…" : "Export tasks"}
                  </Button>
                  <Button
                    onClick={() => {
                      const todoColumn = findColumnByStatus(projectColumns, "todo");
                      if (!todoColumn) {
                        showBoardNotice("The To Do column is unavailable. Refresh the board and try again.");
                        return;
                      }
                      openCreateTaskForColumn(todoColumn);
                    }}
                    className="h-10 gap-2"
                  >
                    <Plus size={16} />
                    New task
                  </Button>
                  {canManageProject && (
                    <div className="relative">
                      <Button
                        type="button"
                        variant="outline"
                        aria-label="More project actions"
                        aria-haspopup="menu"
                        aria-expanded={projectMenuOpen}
                        onClick={() => setProjectMenuOpen((open) => !open)}
                        className="h-10 px-3"
                      >
                        <MoreHorizontal size={16} />
                      </Button>
                      {projectMenuOpen && (
                        <div role="menu" className="absolute right-0 top-full z-30 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
                          <button
                            type="button"
                            role="menuitem"
                            disabled={completingProject}
                            onClick={() => void completeThisProject()}
                            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-800 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 size={16} />
                            Mark project complete
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* TEAM SECTION - Collapsible: header-only when collapsed */}
            {!projectLoading && members.length > 0 && (
              <div className="border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setTeamExpanded((p) => !p)}
                  className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-700 transition"
                >
                  Team ({members.length})
                  {teamExpanded
                    ? <ChevronUp size={14} className="text-slate-400" />
                    : <ChevronDown size={14} className="text-slate-400" />
                  }
                </button>
                {teamExpanded && (
                  <div className="mt-3 space-y-5 animate-in fade-in slide-in-from-top-1 duration-200">
                    <div className="flex flex-wrap gap-4">
                    {members.map((member) => {
                      const user = member.user;
                      if (!user) return null;
                      const isOwnerMember = member.user_id === project.owner_id;
                      const isLeadMember = normalizeRole(member.role) === "lead";
                      return (
                        <div key={member.user_id} className="flex items-center gap-2">
                          <Avatar
                            userId={user.id}
                            name={user.name}
                            email={user.email}
                            avatarUrl={user.avatar_url}
                            size="xs"
                          />
                          <span className="text-sm text-slate-700">
                            {user.name ?? user.email ?? "Unknown user"}
                            {isOwnerMember ? (
                              <span className="ml-2 text-[10px] bg-blue-50 text-blue-600 px-1.5 py-0.5 rounded-md font-semibold">
                                Owner
                              </span>
                            ) : isLeadMember ? (
                              <span className="ml-2 text-[10px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-md font-semibold">
                                Lead
                              </span>
                            ) : user.job_role ? (
                              <span className="ml-2 text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-md">
                                {user.job_role}
                              </span>
                            ) : (
                              <span className="ml-2 text-[10px] bg-slate-100 text-slate-500 px-1.5 py-0.5 rounded-md">
                                Member
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                    </div>
                    <div className="max-w-2xl rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="mr-auto">
                          <p className="text-xs font-semibold text-slate-500">Project working hours</p>
                          <p className="mt-1 text-xs text-slate-500">Working window in {projectTimeZone}. New schedule calculations use these hours; recorded sessions are unchanged.</p>
                        </div>
                        <label className="text-xs font-semibold text-slate-600">
                          Start time
                          <input type="time" value={workingHoursStart} onChange={(event) => { setWorkingHoursStart(event.target.value); setWorkingHoursSaved(false); }} disabled={!canManageProjectMembers || isSavingWorkingHours} className="mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-100" />
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          End time
                          <input type="time" value={workingHoursEnd} onChange={(event) => { setWorkingHoursEnd(event.target.value); setWorkingHoursSaved(false); }} disabled={!canManageProjectMembers || isSavingWorkingHours} className="mt-1 block rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-400 disabled:bg-slate-100" />
                        </label>
                        <div className="min-w-28">
                          <p className="text-xs font-semibold text-slate-600">Daily working time</p>
                          <p className="mt-2 text-sm font-semibold text-slate-900">{dailyWorkingMinutes ? `${Math.floor(dailyWorkingMinutes / 60)}h ${String(dailyWorkingMinutes % 60).padStart(2, "0")}m` : "—"}</p>
                        </div>
                        {canManageProjectMembers && (
                          <Button type="button" onClick={() => void saveProjectWorkingHours()} disabled={!dailyWorkingMinutes || isSavingWorkingHours} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50">
                            {isSavingWorkingHours ? "Saving…" : "Save Working Hours"}
                          </Button>
                        )}
                      </div>
                      {workingHoursError ? <p role="alert" className="mt-3 text-sm font-medium text-red-600">{workingHoursError}</p> : null}
                      {workingHoursSaved ? <p role="status" className="mt-3 text-sm font-medium text-emerald-700">Working hours saved.</p> : null}
                    </div>
                  </div>
                )}
                {reviewerNames.length > 0 && (
                  <p className="mt-3 text-xs text-slate-500">
                    <span className="font-semibold text-slate-400">Reviewers:</span>{" "}
                    <span className="font-medium text-slate-700">{reviewerNames.join(", ")}</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* PIPELINE CONTROLS — Search + Sort + Filters */}
      <div className="space-y-3">
        {/* Search bar + filter toggle */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 max-w-md">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={boardSearch}
              onChange={(e) => setBoardSearch(e.target.value)}
              placeholder="Search tasks by title or assignee..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2.5 text-sm text-slate-700 placeholder:text-slate-400 focus:border-slate-300 focus:outline-none transition"
            />
            {boardSearch && (
              <button type="button" onClick={() => setBoardSearch("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((p) => !p)}
            className={`flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition ${showFilters ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            <SlidersHorizontal size={14} />
            Filters
            {(boardSort !== "default" || boardTimeFilter !== "all" || boardMemberFilter !== "all") && (
              <span className="ml-1 h-2 w-2 rounded-full bg-blue-500" />
            )}
          </button>
        </div>

        {/* Filter/sort dropdowns — collapsible */}
        {showFilters && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
            <div>
              <label className="block text-xs font-semiboldr text-slate-400 mb-1">Sort by</label>
              <select value={boardSort} onChange={(e) => setBoardSort(e.target.value as BoardSortBy)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none">
                <option value="default">Default</option>
                <option value="ascending">Ascending</option>
                <option value="descending">Descending</option>
                <option value="alphabetical">Alphabetical</option>
                <option value="due_date">Due date</option>
                <option value="start_date">Start date</option>
                <option value="near_due">Near due first</option>
                <option value="overdue">Overdue first</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semiboldr text-slate-400 mb-1">Time</label>
              <select value={boardTimeFilter} onChange={(e) => setBoardTimeFilter(e.target.value as BoardTimeFilter)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none">
                <option value="all">All time</option>
                <option value="today">Due today</option>
                <option value="week">Due this week</option>
                <option value="month">Due this month</option>
                <option value="overdue">Overdue</option>
                <option value="near_due">Near Due (&lt;3d)</option>
                <option value="completed">Completed recently</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semiboldr text-slate-400 mb-1">Member</label>
              <select value={boardMemberFilter} onChange={(e) => setBoardMemberFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none">
                <option value="all">All members</option>
                {members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>{m.user?.name ?? m.user?.email ?? "Unknown"}</option>
                ))}
              </select>
            </div>
            {(boardSort !== "default" || boardTimeFilter !== "all" || boardMemberFilter !== "all") && (
              <button type="button" onClick={() => { setBoardSort("default"); setBoardTimeFilter("all"); setBoardMemberFilter("all"); }} className="ml-auto text-xs text-blue-600 hover:text-blue-700 font-medium">
                Clear filters
              </button>
            )}
          </div>
        )}
      </div>

      {/* KANBAN BOARD */}
      <div className="overflow-x-auto">
        <div className="flex min-h-[500px] gap-6">
          {projectColumns.map((column) => {
            const now = boardNow;

            // 1) Apply search filter
            let filtered = getColumnTasks(columns, column.id).filter((t) => {
              if (!boardSearch.trim()) return true;
              const q = boardSearch.trim().toLowerCase();
              const titleMatch = t.title?.toLowerCase().includes(q);
              const nameMatch = t.assigneeName?.toLowerCase().includes(q) || t.assigneeEmail?.toLowerCase().includes(q);
              const multiMatch = t.assignees?.some((a) => a.name?.toLowerCase().includes(q) || a.email?.toLowerCase().includes(q));
              return titleMatch || nameMatch || multiMatch;
            });

            // 2) Apply member filter
            if (boardMemberFilter !== "all") {
              filtered = filtered.filter((t) =>
                t.assigneeId === boardMemberFilter ||
                t.assignees?.some((a) => a.id === boardMemberFilter)
              );
            }

            // 3) Apply existing global time filter
            if (boardTimeFilter !== "all") {
              filtered = filtered.filter((t) => {
                const due = getEffectiveTaskDueAt({ dueDate: t.end_date, timeZone: projectTimeZone, workdayEnd: projectWorkdayEnd });
                const daysRemaining = getSignedDaysRemaining({ dueDate: t.end_date, now, timeZone: projectTimeZone, workdayEnd: projectWorkdayEnd });
                const dueState = getTaskDueState({ dueDate: t.end_date, completedAt: t.completed_at, now, timeZone: projectTimeZone, workdayEnd: projectWorkdayEnd });
                switch (boardTimeFilter) {
                  case "today": return dueState.state === "due_today";
                  case "week": return daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 7;
                  case "month": return daysRemaining !== null && daysRemaining >= 0 && daysRemaining <= 30;
                  case "overdue": return dueState.state === "overdue" && !isDoneColumn(column);
                  case "near_due": {
                    if (!due || dueState.state === "overdue" || isDoneColumn(column)) return false;
                    const diff = (due.getTime() - now.getTime()) / 86400000;
                    return diff >= 0 && diff <= 3;
                  }
                  case "completed": return isDoneColumn(column);
                  default: return true;
                }
              });
            }

            const viewState = columnViewState[column.id];

            // 4) Apply column-specific date filter. This is a view transform only;
            // columns[column.id] remains the raw source of truth for drag/drop and persistence.
            if (viewState?.dateFilter && viewState.dateFilter !== "all") {
              filtered = filtered.filter((task) => applyColumnDateFilter({
                task,
                filter: viewState.dateFilter,
                now,
                timeZone: projectTimeZone,
                workdayEnd: projectWorkdayEnd,
              }));
            }

            const effectiveSort = viewState?.sortBy ?? (boardSort === "default" ? undefined : boardSort);

            // 5) Apply sort. A per-column sort deliberately overrides the project-level
            // board sort for this column; reset returns the column to the current board sort.
            const sorted = effectiveSort
              ? sortTasksForColumnView({
                  tasks: filtered,
                  sortBy: effectiveSort,
                  now,
                  timeZone: projectTimeZone,
                  workdayEnd: projectWorkdayEnd,
                })
              : [...filtered].sort((a, b) => {
                  // Default: future start dates pushed to bottom.
                  const aFuture = Boolean(a.start_date && a.start_date > projectToday);
                  const bFuture = Boolean(b.start_date && b.start_date > projectToday);
                  if (aFuture && !bFuture) return 1;
                  if (!aFuture && bFuture) return -1;
                  return 0;
                });

            return (
              <BoardColumn
                key={column.id}
                columnId={column.id}
                title={column.title}
                tasks={sorted.map((task) => ({
                  ...task,
                  reviewProgress: reviewProgressByTaskId[task.id],
                  canDrag: Boolean(task.canDrag && !pendingStatusTaskIds.has(task.id)),
                }))}
                isDragOver={dragOverColumn === column.id}
                onColumnDragOver={setDragOverColumn}
                onColumnDrop={onColumnDrop}
                onTaskDragStart={onTaskDragStart}
                onTaskDragEnd={onTaskDragEnd}
                onSendBack={onSendBack}
                onDeleteTask={onDeleteTask}
                onEditTask={handleEditTask}
                onOpenTaskDetails={handleOpenTaskDetails}
                onQuickAddTask={(columnId) => {
                  const targetColumn = projectColumns.find((item) => item.id === columnId);
                  if (!targetColumn) {
                    showBoardNotice("The selected column is unavailable. Refresh the board and try again.");
                    return;
                  }
                  openCreateTaskForColumn(targetColumn);
                }}
                onExportTasks={(columnId) => {
                  const colDef = projectColumns.find((c) => c.id === columnId);
                  return handleExportTasks({
                    columnIdFilter: columnId,
                    statusLabel: colDef?.title || getColumnExportLabel(columnId, projectColumns),
                  });
                }}
                onClaimTask={claimTask}
                onMarkReviewed={handleMarkTaskReviewed}
                onExtendWorkday={(taskId) => {
                  const task = sorted.find((item) => item.id === taskId);
                  const summary = manHours.taskSummaryById.get(taskId);
                  if (task && summary) void requestWorkdayExtension(task, summary);
                }}
                canExtendWorkday={canExtendTaskWorkday}
                onCompleteTask={onCompleteTask}
                canClaim={!canManageProject}
                canDelete={true}
                canEdit={canEditTaskSchedule}
                resetKey={projectId}
                taskSummaryById={manHours.taskSummaryById}
                projectTimeZone={projectTimeZone}
                normalWorkdayEnd={projectWorkdayEnd}
                isLocked={Boolean(column.is_locked || column.stage_type === "todo")}
                stageType={column.stage_type}
                statusKey={column.status_key}
                colorKey={column.color_key}
                trackManHours={column.track_man_hours}
                canManageColumns={canManageProjectColumns}
                columnViewState={viewState}
                onColumnViewStateChange={handleColumnViewStateChange}
                onColumnViewStateReset={handleColumnViewStateReset}
                onEditColumn={(colId) => {
                  const colDef = projectColumns.find((c) => c.id === colId);
                  if (colDef) {
                    setEditingColumn(colDef);
                    setEditColumnTitle(colDef.title);
                    setEditColumnColor(colDef.color_key);
                    setEditColumnTracksHours(colDef.track_man_hours);
                    setEditColumnFinalDone(colDef.status_key === "done");
                    setEditColumnError(null);
                  }
                }}
                onDeleteColumn={(colId, currentTitle, taskCount) => {
                  const colDef = projectColumns.find((c) => c.id === colId);
                  if (colDef) {
                    setDeletingColumn({ column: colDef, taskCount });
                    const defaultTarget = projectColumns.find((c) => c.id !== colId)?.id ?? "";
                    setMoveTasksTargetId(defaultTarget);
                    setDeleteError(null);
                  }
                }}
                onColumnHeaderDragStart={(colId, e) => handleColumnDragStart(colId, e)}
                onColumnHeaderDragOver={(colId, e) => handleColumnDragOver(colId, e)}
                onColumnHeaderDrop={(colId, e) => handleColumnDrop(colId, e)}
                onColumnHeaderDragEnd={handleColumnDragEnd}
                isColumnDragging={activeColumnDrag === column.id}
                isColumnDragOver={columnDragOverId === column.id}
              />
            );
          })}
          {canManageProjectColumns && (
            <div className="flex w-[320px] flex-shrink-0 flex-col items-center justify-start pt-2">
              <button
                type="button"
                onClick={() => {
                  setAddColumnTitle("");
                  setAddColumnColor("indigo");
                  setAddColumnTracksHours(true);
                  setAddColumnError(null);
                  setShowAddColumnModal(true);
                }}
                className="group flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-200 bg-slate-50/50 p-4 text-sm font-semibold text-slate-500 transition hover:border-slate-300 hover:bg-slate-100/70 hover:text-slate-700"
              >
                <Plus size={18} className="text-slate-400 transition group-hover:text-slate-600" />
                <span>Add column</span>
              </button>
            </div>
          )}
        </div>
      </div>

      <ProjectManHours
        asOf={manHours.data?.asOf}
        taskSummaries={manHours.taskSummaries}
        projectTotals={manHours.projectTotals}
        loading={manHours.loading}
        error={manHours.error}
        retry={manHours.retry}
        taskStagesById={manHoursTaskStagesById}
      />

      {loading ? <div className="text-xs text-slate-500">Loading board tasks...</div> : null}
      {errorMessage ? <div className="text-xs text-red-600">{errorMessage}</div> : null}

      {renderTaskDetails()}

      <Modal
        title="Add today’s working date"
        isOpen={Boolean(offDayExtensionTask)}
        onClose={() => {
          if (addingToday) return;
          setOffDayExtensionTask(null);
          setAddTodayError(null);
        }}
      >
        <p className="text-sm leading-relaxed text-slate-600">
          Today is currently an off day. Add today as a working date and extend its hours?
        </p>
        {addTodayError ? <p role="alert" className="mt-3 text-sm font-medium text-red-600">{addTodayError}</p> : null}
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="ghost"
            onClick={() => {
              setOffDayExtensionTask(null);
              setAddTodayError(null);
            }}
            disabled={addingToday}
          >
            Cancel
          </Button>
          <Button onClick={() => void addTodayAndContinue()} disabled={addingToday}>
            {addingToday ? "Adding..." : "Add Today and Continue"}
          </Button>
        </div>
      </Modal>

      {extensionTask ? (
        <WorkdayExtensionModal
          isOpen
          taskTitle={extensionTask.task.title}
          schedule={taskSchedules.getSchedule(extensionTask.task.id) ?? {
            taskId: extensionTask.task.id,
            projectId,
            scheduleState: extensionTask.summary.scheduleState,
            timeZone: projectTimeZone,
            normalWorkdayStart: projectTimeSettings.normalWorkdayStart,
            normalWorkdayEnd: projectTimeSettings.normalWorkdayEnd,
            effectiveFrom: null,
            dates: [],
            selectedDateCount: 0,
            todayLocalDate: projectToday,
            todayIsSelected: extensionTask.summary.todayIsSelected,
            nextSelectedDate: null,
            currentExtension: null,
            extensions: [],
            dateDetails: {},
            canManage: canExtendTaskWorkday(extensionTask.task),
            canCorrectHistory: false,
          } satisfies TaskWorkingSchedule}
          getAccessToken={getAccessToken}
          onClose={() => setExtensionTask(null)}
          onChanged={() => handleExtensionChanged(extensionTask.task.id)}
        />
      ) : null}


      {/* PROJECT OVERVIEW MODAL */}
      <Modal
        title="Project overview"
        isOpen={showProjectOverviewModal}
        onClose={() => setShowProjectOverviewModal(false)}
        maxWidth="max-w-3xl"
      >
        {project ? (
          <div className="space-y-5 pb-4">
            <div>
              <h3 className="text-3xl font-bold tracking-[-0.02em] text-slate-900">{project.name || "Untitled Project"}</h3>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-500">Description</p>
              <div className="mt-2 max-h-[360px] overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
                {project.description?.trim() || "No description provided."}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-xs font-semibold text-slate-500">Start date</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{formatProjectOverviewDate(project.start_date)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                <p className="text-xs font-semibold text-slate-500">Due date</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">{formatProjectOverviewDate(project.end_date)}</p>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* CREATE TASK MODAL */}
      <Modal title="Create task" isOpen={showCreateTaskModal} bodyRef={createTaskModalBodyRef} resetScrollOnOpen onClose={() => { setShowCreateTaskModal(false); setNewTaskTargetColumnId(null); setNewTaskStatusKey("todo"); setNewTaskCheckpoints([]); setPendingAttachments([]); setWorkingDatesDirty(false); setCreateTaskError(null); }}>
        <div className="space-y-4">
          <div className="border-b border-slate-200 pb-3">
            <p className="text-xs font-semibold text-slate-500">Column</p>
            <p className="mt-1 text-sm font-semibold text-slate-900">{newTaskTargetColumn?.title ?? "To Do"}</p>
          </div>
          <div>
            <label htmlFor="task-title" className="text-xs font-semibold text-slate-600">
              Task title
            </label>
            <input
              id="task-title"
              ref={createTaskTitleRef}
              type="text"
              placeholder="e.g., Implement user authentication"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-600">Checkpoints</p>
              {newTaskCheckpoints.length > 0 ? (
                <span className="text-xs font-semibold text-slate-400">{newTaskCheckpoints.filter((checkpoint) => checkpoint.title.trim()).length}</span>
              ) : null}
            </div>
            <div className="space-y-2">
              {newTaskCheckpoints.map((checkpoint, index) => (
                <div key={checkpoint.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={checkpoint.title}
                    onChange={(event) => {
                      const value = event.target.value;
                      setNewTaskCheckpoints((current) => current.map((item) => item.id === checkpoint.id ? { ...item, title: value } : item));
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        setNewTaskCheckpoints((current) => [...current, { id: `${Date.now()}-${current.length}`, title: "" }]);
                      }
                    }}
                    placeholder={index === 0 ? "Draft procedures" : "Add checkpoint"}
                    disabled={isSubmitting}
                    maxLength={240}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setNewTaskCheckpoints((current) => current.filter((item) => item.id !== checkpoint.id))}
                    disabled={isSubmitting}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-500 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setNewTaskCheckpoints((current) => [...current, { id: `${Date.now()}-${current.length}`, title: "" }])}
                disabled={isSubmitting}
                className="text-sm font-semibold text-slate-700 hover:text-slate-950 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 disabled:opacity-50"
              >
                + Add checkpoint
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="task-description" className="text-xs font-semibold text-slate-600">
              Description (optional)
            </label>
            <textarea
              id="task-description"
              placeholder="Add a description..."
              className="mt-1 w-full min-h-[96px] max-h-[280px] resize-y overflow-y-auto rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              rows={4}
              value={newTaskDescription}
              onChange={(e) => setNewTaskDescription(e.target.value)}
              disabled={isSubmitting}
            />
          </div>

          <AssignedMembersSelect
            members={members}
            selectedIds={createAssignedMemberIds}
            onChange={handleCreateAssignedMembersChange}
            disabled={isSubmitting}
          />

          <div className="mt-4">
            <div className="mb-2">
              <p className="text-xs font-semibold text-slate-600">Working dates</p>
              <p className="mt-1 text-xs text-slate-500">
                Times use {projectTimeZone}. Normal working window is 9:00 AM–7:00 PM.
              </p>
            </div>
            <TaskWorkingDatesCalendar
              selectedDates={newTaskWorkingDates}
              onChange={(dates) => {
                setWorkingDatesDirty(true);
                setNewTaskWorkingDates(dates);
                setCreateTaskError(null);
              }}
              timeZone={projectTimeZone}
              disabled={isSubmitting}
              resetDates={[projectToday]}
              resetLabel="Reset selection"
            />
            <div className="mt-3 grid gap-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
              <p><span className="font-semibold">Selected working days:</span> {newTaskWorkingDates.length}</p>
              <p><span className="font-semibold">Planned start:</span> {formatWorkingDate(newTaskBounds.start, projectTimeZone)}</p>
              <p><span className="font-semibold">Planned end:</span> {formatWorkingDate(newTaskBounds.end, projectTimeZone)}</p>
              <p><span className="font-semibold">Working hours:</span> {formatWorkdayTime(projectTimeSettings.normalWorkdayStart)}–{formatWorkdayTime(projectTimeSettings.normalWorkdayEnd)}</p>
              <p className="sm:col-span-2"><span className="font-semibold">Timezone:</span> {projectTimeZone}</p>
            </div>
          </div>

          {/* Attachments */}
          <div className="mt-4">
            <CreateTaskAttachments
              pendingFiles={pendingAttachments}
              onFilesChange={setPendingAttachments}
              disabled={isSubmitting}
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="ghost"
            onClick={() => {
              setShowCreateTaskModal(false);
              setNewTaskTargetColumnId(null);
              setNewTaskStatusKey("todo");
              setNewTaskCheckpoints([]);
              setPendingAttachments([]);
              setWorkingDatesDirty(false);
              setCreateTaskError(null);
            }}
            disabled={isSubmitting}
            className="rounded-lg px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </Button>
          <Button
            onClick={() => handleCreateTask(newTaskTitle)}
            disabled={isSubmitting || !newTaskTitle.trim() || Boolean(workingDatesValidation)}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {isSubmitting ? "Creating..." : "Create Task"}
          </Button>
        </div>
        {createTaskError || workingDatesValidation ? (
          <p role="alert" className="mt-3 text-sm font-medium text-red-600">{createTaskError ?? workingDatesValidation}</p>
        ) : null}
      </Modal>

      {/* PROJECT TEAM MODAL */}
      <Modal
        title="Project team"
        isOpen={showAddMemberModal}
        onClose={() => {
          setSelectedMemberIds([]);
          setReviewerSearch("");
          setSelectedReviewerId("");
          setShowAddMemberModal(false);
        }}
        maxWidth="max-w-4xl"
      >
        <div className="space-y-5">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setProjectTeamTab("add")}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                projectTeamTab === "add" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Add members
            </button>
            <button
              type="button"
              onClick={() => setProjectTeamTab("manage")}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                projectTeamTab === "manage" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Manage team
            </button>
            <button
              type="button"
              onClick={() => setProjectTeamTab("reviewer")}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                projectTeamTab === "reviewer" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
              }`}
            >
              Add reviewer
            </button>
          </div>

          {projectTeamTab === "add" ? (
            <>
              <div>
                <label htmlFor="member-select" className="text-xs font-semibold text-slate-600">
                  Search member by name
                </label>
                <input
                  id="member-select"
                  type="text"
                  placeholder="Type member name"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  value={newMemberSearch}
                  onChange={(e) => {
                    setNewMemberSearch(e.target.value);
                  }}
                  disabled={isSubmitting}
                  autoFocus
                />
                {filteredUsers.length > 0 ? (
                  <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                    {filteredUsers.map((user) => {
                      const isSelected = selectedMemberIds.includes(user.id);

                      return (
                        <label
                          key={user.id}
                          className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-gray-100"
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {
                              setSelectedMemberIds((current) =>
                                current.includes(user.id)
                                  ? current.filter((id) => id !== user.id)
                                  : [...current, user.id],
                              );
                            }}
                            disabled={isSubmitting}
                            className="h-4 w-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{user.name ?? user.email ?? "Unknown"}</span>
                          </span>
                          <span className="text-xs italic text-gray-400">{user.job_role ?? user.system_role ?? "user"}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : null}
                {selectedMemberIds.length > 0 ? (
                  <p className="mt-2 text-xs text-emerald-700">
                    {selectedMemberIds.length} selected
                  </p>
                ) : null}
              </div>
              <div className="flex justify-end gap-3">
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSelectedMemberIds([]);
                    setShowAddMemberModal(false);
                  }}
                  disabled={isSubmitting}
                  className="rounded-lg px-4 py-2 text-sm font-semibold"
                >
                  Cancel
                </Button>
                <Button
                  onClick={() => void handleAddMembers()}
                  disabled={isSubmitting || selectedMemberIds.length === 0}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSubmitting ? "Adding..." : "Add selected"}
                </Button>
              </div>
            </>
          ) : projectTeamTab === "manage" ? (
            <div className="space-y-3">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={teamMemberSearch}
                  onChange={(e) => setTeamMemberSearch(e.target.value)}
                  placeholder="Search team members..."
                  className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                />
              </div>
              <div className="relative min-h-[280px] overflow-visible rounded-xl border border-slate-200 bg-white">
                {filteredTeamMembers.length === 0 ? (
                  <div className="px-4 py-8 text-center text-sm text-slate-500">No team members found.</div>
                ) : (
                  filteredTeamMembers.map((member, memberIndex) => {
                    const user = member.user;
                    if (!user) return null;
                    const shouldOpenTeamMenuUpward = filteredTeamMembers.length <= 2 || memberIndex >= filteredTeamMembers.length - 2;
                    const isOwnerMember = member.user_id === project?.owner_id;
                    const isLeadMember = normalizeRole(member.role) === "lead";
                    const canPromoteMember = canManageProjectMembers && !isOwnerMember && !isLeadMember;
                    const canRemoveMember = canRemoveProjectMembers && !isOwnerMember;
                    const hasMemberActions = canPromoteMember || canRemoveMember;
                    const isMemberBusy = managingMemberId === member.user_id;
                    const badgeLabel = isOwnerMember ? "Owner" : isLeadMember ? "Lead" : user.job_role ?? "Member";
                    const badgeClass = isOwnerMember
                      ? "bg-blue-50 text-blue-600"
                      : isLeadMember
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-slate-100 text-slate-500";

                    return (
                      <div key={member.user_id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0">
                        <Avatar
                          userId={user.id}
                          name={user.name}
                          email={user.email}
                          avatarUrl={user.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900">{user.name ?? user.email ?? "Unknown user"}</p>
                            <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                              {badgeLabel}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">{user.email ?? user.job_role ?? user.system_role ?? "No details"}</p>
                        </div>
                        {hasMemberActions && (
                          <div className="relative" onClick={(event) => event.stopPropagation()}>
                            <button
                              type="button"
                              aria-label={`Manage ${user.name ?? user.email ?? "team member"}`}
                              title={`Manage ${user.name ?? user.email ?? "team member"}`}
                              disabled={Boolean(managingMemberId)}
                              onClick={(event) => {
                                event.stopPropagation();
                                setOpenTeamMemberMenuId((current) => (current === member.user_id ? null : member.user_id));
                              }}
                              className="rounded-md p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
                            >
                              <MoreHorizontal size={16} />
                            </button>
                            {openTeamMemberMenuId === member.user_id && (
                              <div
                                className={`absolute right-0 z-50 w-52 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg ${
                                  shouldOpenTeamMenuUpward ? "bottom-full mb-2" : "top-full mt-2"
                                }`}
                                onClick={(event) => event.stopPropagation()}
                              >
                                {canPromoteMember && (
                                  <button
                                    type="button"
                                    disabled={isMemberBusy}
                                    onClick={() => void handlePromoteMember(member.user_id)}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                                  >
                                    <Crown size={14} />
                                    Promote to lead
                                  </button>
                                )}
                                {canRemoveMember && (
                                  <button
                                    type="button"
                                    disabled={isMemberBusy}
                                    onClick={() => requestRemoveMember(member)}
                                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                                  >
                                    <UserMinus size={14} />
                                    Remove from project
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <label htmlFor="reviewer-select" className="text-xs font-semibold text-slate-600">
                  Search reviewer by name
                </label>
                <input
                  id="reviewer-select"
                  type="text"
                  placeholder="Type reviewer name"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                  value={reviewerSearch}
                  onChange={(event) => {
                    setReviewerSearch(event.target.value);
                    setSelectedReviewerId("");
                  }}
                  disabled={Boolean(managingReviewerId)}
                />
                <p className="mt-1 text-xs text-slate-500">Assign reviewers without changing their project member role.</p>
                {filteredReviewerMembers.length > 0 ? (
                  <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                    {filteredReviewerMembers.map((member) => {
                      const user = member.user;
                      if (!user) return null;
                      const isSelected = selectedReviewerId === user.id;

                      return (
                        <label
                          key={user.id}
                          className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 hover:bg-gray-100"
                        >
                          <input
                            type="radio"
                            name="project-reviewer"
                            checked={isSelected}
                            onChange={() => setSelectedReviewerId(user.id)}
                            disabled={Boolean(managingReviewerId)}
                            className="h-4 w-4 border-slate-300 text-slate-900 focus:ring-slate-900"
                          />
                          <Avatar
                            userId={user.id}
                            name={user.name}
                            email={user.email}
                            avatarUrl={user.avatar_url}
                            size="xs"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{user.name ?? user.email ?? "Unknown"}</span>
                            <span className="block truncate text-xs text-slate-400">{user.email ?? user.job_role ?? "No details"}</span>
                          </span>
                          <span className="text-xs italic text-gray-400">
                            {member.role ?? "member"}{user.job_role ? ` - ${user.job_role}` : ""}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                ) : reviewerSearch.trim() ? (
                  <p className="mt-2 text-xs text-slate-400">No matching users available to add as reviewer.</p>
                ) : members.length > 0 && reviewers.length >= members.filter((member) => member.user).length ? (
                  <p className="mt-2 text-xs text-slate-400">All project members are already reviewers.</p>
                ) : null}
                <div className="mt-3 flex justify-end">
                  <Button
                    onClick={() => void handleAddReviewer()}
                    disabled={Boolean(managingReviewerId) || !selectedReviewerId}
                    className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {managingReviewerId === selectedReviewerId ? "Adding..." : "Add Reviewer"}
                  </Button>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-slate-600">Current reviewers</p>
                <div className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {reviewers.length === 0 ? (
                    <div className="px-4 py-8 text-center text-sm text-slate-500">No reviewers assigned.</div>
                  ) : (
                    reviewers.map((reviewer) => {
                      const user = reviewer.user;
                      const isBusy = managingReviewerId === reviewer.user_id;

                      return (
                        <div key={reviewer.user_id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0">
                          <Avatar
                            userId={user?.id}
                            name={user?.name}
                            email={user?.email}
                            avatarUrl={user?.avatar_url}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-semibold text-slate-900">{user?.name ?? user?.email ?? "Unknown user"}</p>
                              <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700">
                                Reviewer
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-slate-500">{user?.email ?? user?.job_role ?? "No details"}</p>
                          </div>
                          {canManageProjectMembers && (
                            <button
                              type="button"
                              aria-label={`Remove ${user?.name ?? user?.email ?? "reviewer"}`}
                              title="Remove reviewer"
                              disabled={Boolean(managingReviewerId)}
                              onClick={() => void handleRemoveReviewer(reviewer.user_id)}
                              className="rounded-md p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                            >
                              {isBusy ? <Loader2 size={16} className="animate-spin" /> : <X size={16} />}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Modal title="Remove project member" isOpen={Boolean(memberPendingRemoval)} onClose={() => setMemberPendingRemoval(null)}>
        <p className="text-sm leading-relaxed text-slate-600">
          Remove this member from the project? They will be unassigned from tasks in this project.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="ghost"
            onClick={() => setMemberPendingRemoval(null)}
            disabled={Boolean(managingMemberId)}
            className="rounded-lg px-4 py-2 text-sm font-semibold"
          >
            Cancel
          </Button>
          <Button
            onClick={confirmRemoveMember}
            disabled={Boolean(managingMemberId)}
            className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
          >
            {managingMemberId ? "Removing..." : "Remove Member"}
          </Button>
        </div>
      </Modal>

      {/* EDIT TASK MODAL */}
      <Modal title="Edit task" isOpen={Boolean(editingTask)} bodyRef={editTaskModalBodyRef} resetScrollOnOpen onClose={closeEditTask}>
        {editingTask && (
          <div className="space-y-4">
            <div>
              <label htmlFor="edit-task-title" className="text-xs font-semibold text-slate-600">
                Title
              </label>
              <input
                id="edit-task-title"
                ref={editTaskTitleRef}
                type="text"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                value={editingTask.title}
                onChange={(e) => setEditingTask({ ...editingTask, title: e.target.value })}
                disabled={isSavingEdit2}
              />
            </div>
            <TaskCheckpoints
              taskId={editingTask.id}
              getAccessToken={getAccessToken}
              canManage={canEditTaskSchedule(editingTask)}
              onSummaryChange={updateCheckpointSummary}
            />
            <div>
              <label htmlFor="edit-task-description" className="text-xs font-semibold text-slate-600">
                Description
              </label>
              <textarea
                id="edit-task-description"
                className="mt-1 w-full min-h-[96px] max-h-[280px] resize-y overflow-y-auto rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
                rows={4}
                placeholder="Add a description..."
                value={editingTask.description ?? ""}
                onChange={(e) => setEditingTask({ ...editingTask, description: e.target.value || null })}
                disabled={isSavingEdit2}
              />
            </div>
            {canEditTaskAssignments ? (
              <AssignedMembersSelect
                members={members}
                selectedIds={editAssigneeIds}
                onChange={handleEditAssignedMembersChange}
                disabled={isSavingEdit2}
              />
            ) : null}
            <div className="min-w-0 rounded-lg">
              <p className="text-xs font-semibold text-slate-600">Working dates</p>
              {editScheduleLoading ? (
                <p className="mt-2 text-sm text-slate-500">Loading working dates…</p>
              ) : editScheduleState ? (
                <>
                  {editScheduleState === "legacy" ? (
                    <div className="my-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
                      <p className="font-semibold">Schedule not configured</p>
                      <p>Saving will configure this task’s working dates.</p>
                    </div>
                  ) : null}
                  <div className="mt-2 max-w-full overflow-x-hidden">
                    <TaskWorkingDatesCalendar
                      selectedDates={editWorkingDates}
                      onChange={(dates) => {
                        setEditWorkingDates(dates);
                        setEditScheduleError(null);
                      }}
                      timeZone={projectTimeZone}
                      disabled={isSavingEdit2}
                      resetDates={editOriginalWorkingDates}
                      resetLabel="Restore original dates"
                    />
                  </div>
                  <div className="mt-3 grid gap-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
                    <p><span className="font-semibold">Selected working days:</span> {editWorkingDates.length}</p>
                    <p><span className="font-semibold">Planned start:</span> {formatWorkingDate(editTaskBounds.start, projectTimeZone)}</p>
                    <p><span className="font-semibold">Planned end:</span> {formatWorkingDate(editTaskBounds.end, projectTimeZone)}</p>
                    <p><span className="font-semibold">Working hours:</span> {formatWorkdayTime(projectTimeSettings.normalWorkdayStart)}–{formatWorkdayTime(projectTimeSettings.normalWorkdayEnd)}</p>
                    <p className="sm:col-span-2"><span className="font-semibold">Timezone:</span> {projectTimeZone}</p>
                  </div>
                  <div className="mt-3">
                    <ScheduleChangeReasonField
                      value={editScheduleReason}
                      onChange={(value) => {
                        setEditScheduleReason(value);
                        if (value.trim()) setEditScheduleReasonError(null);
                      }}
                      required={editScheduleReasonRequired}
                      disabled={isSavingEdit2}
                      error={editScheduleReasonError}
                    />
                  </div>
                </>
              ) : null}
              {resolvedEditScheduleError ? (
                <div className="mt-2 flex items-center justify-between gap-3 rounded-lg bg-red-50 p-3">
                  <p role="alert" className="text-sm font-medium text-red-700">{resolvedEditScheduleError}</p>
                  {!editScheduleState ? (
                    <button type="button" onClick={() => void loadEditWorkingDates(editingTask)} className="text-xs font-semibold text-red-700 underline">Retry</button>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <Button
                variant="ghost"
                onClick={closeEditTask}
                disabled={isSavingEdit2}
                className="rounded-lg px-4 py-2 text-sm font-semibold"
              >
                Cancel
              </Button>
              <Button
                onClick={() => void handleUpdateTask()}
                disabled={isSavingEdit2 || editScheduleLoading || !editScheduleState || !editingTask.title.trim() || editWorkingDates.length === 0}
                className="rounded-lg px-4 py-2 text-sm font-semibold"
              >
                {isSavingEdit2 ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
      {/* ADD COLUMN MODAL */}
      <Modal
        isOpen={showAddColumnModal}
        onClose={() => {
          if (!isAddingColumn) {
            setShowAddColumnModal(false);
            setAddColumnTitle("");
            setAddColumnError(null);
          }
        }}
        title="Add column"
      >
        <form onSubmit={(e) => void handleAddColumnSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="add-column-title" className="block text-xs font-semibold text-slate-600">
              Column name
            </label>
            <input
              id="add-column-title"
              type="text"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none"
              placeholder="e.g., QA Testing, Blocked..."
              value={addColumnTitle}
              onChange={(e) => {
                setAddColumnTitle(e.target.value);
                if (addColumnError) setAddColumnError(null);
              }}
              disabled={isAddingColumn}
              maxLength={50}
              autoFocus
            />
            <p className="mt-1 text-[11px] text-slate-400">Custom columns are placed at the end of the board and can be reordered.</p>
          </div>

          <ColumnAppearanceFields
            color={addColumnColor}
            onColorChange={setAddColumnColor}
            trackManHours={addColumnTracksHours}
            onTrackManHoursChange={setAddColumnTracksHours}
            trackingLockedReason={addColumnFinalDone ? "Off. Completed tasks do not track time." : undefined}
            finalDone={addColumnFinalDone}
            onFinalDoneChange={setAddColumnFinalDone}
            disabled={isAddingColumn}
          />

          {addColumnError && (
            <div className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
              {addColumnError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setShowAddColumnModal(false);
                setAddColumnTitle("");
                setAddColumnColor("indigo");
                setAddColumnTracksHours(true);
                setAddColumnFinalDone(false);
                setAddColumnError(null);
              }}
              disabled={isAddingColumn}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isAddingColumn || !addColumnTitle.trim()}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
            >
              {isAddingColumn ? "Adding..." : "Add Column"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* EDIT COLUMN MODAL */}
      <Modal
        isOpen={editingColumn !== null}
        onClose={() => {
          if (!isEditingColumn) {
            setEditingColumn(null);
            setEditColumnTitle("");
            setEditColumnError(null);
          }
        }}
        title="Edit column"
      >
        <form onSubmit={(e) => void handleEditColumnSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="edit-column-title" className="block text-xs font-semibold text-slate-600">
              Column name
            </label>
            <input
              id="edit-column-title"
              type="text"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-900 focus:outline-none disabled:bg-slate-100 disabled:text-slate-500"
              value={editColumnTitle}
              onChange={(e) => {
                setEditColumnTitle(e.target.value);
                if (editColumnError) setEditColumnError(null);
              }}
              disabled={isEditingColumn || Boolean(editingColumn?.is_locked)}
              maxLength={50}
              autoFocus
            />
            {editingColumn?.is_locked ? <p className="mt-1 text-[11px] text-slate-500">Name locked for this system column.</p> : null}
          </div>

          <ColumnAppearanceFields
            color={editColumnColor}
            onColorChange={setEditColumnColor}
            trackManHours={editColumnTracksHours}
            onTrackManHoursChange={setEditColumnTracksHours}
            trackingLockedReason={editingColumn?.status_key === "todo"
              ? "Off. This is a system column."
              : editColumnFinalDone
                ? "Off. Completed tasks do not track time."
                : undefined}
            finalDone={editColumnFinalDone}
            onFinalDoneChange={setEditColumnFinalDone}
            finalDoneLockedReason={editingColumn?.status_key === "todo"
              ? "Off. This is a system column."
              : editingColumn?.stage_type === "done"
                ? "On. This is the default Done column."
                : undefined}
            disabled={isEditingColumn}
          />

          {editColumnError && (
            <div role="alert" className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
              {editColumnError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setEditingColumn(null);
                setEditColumnTitle("");
                setEditColumnError(null);
              }}
              disabled={isEditingColumn}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isEditingColumn || !editColumnTitle.trim()}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
            >
              {isEditingColumn ? "Saving..." : "Save"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* DELETE COLUMN MODAL */}
      <Modal
        isOpen={deletingColumn !== null}
        onClose={() => {
          if (!isDeletingColumn) {
            setDeletingColumn(null);
            setMoveTasksTargetId("");
            setDeleteError(null);
          }
        }}
        title="Delete column"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Are you sure you want to delete the column{" "}
            <span className="font-semibold text-slate-900">{deletingColumn?.column.title}</span>?
          </p>

          {deletingColumn && deletingColumn.taskCount > 0 && (
            <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-xs font-semibold text-amber-800">
                This column contains {deletingColumn.taskCount} task{deletingColumn.taskCount === 1 ? "" : "s"}.
              </p>
              <p className="text-xs text-amber-700">
                Choose a destination column to move these tasks to before deleting:
              </p>
              <select
                className="mt-2 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
                value={moveTasksTargetId}
                onChange={(e) => {
                  setMoveTasksTargetId(e.target.value);
                  if (deleteError) setDeleteError(null);
                }}
                disabled={isDeletingColumn}
              >
                {projectColumns
                  .filter((c) => c.id !== deletingColumn.column.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
              </select>
            </div>
          )}

          {deleteError && (
            <div className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700">
              {deleteError}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDeletingColumn(null);
                setMoveTasksTargetId("");
                setDeleteError(null);
              }}
              disabled={isDeletingColumn}
              className="rounded-lg px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => void handleDeleteColumnSubmit()}
              disabled={isDeletingColumn || (Boolean(deletingColumn && deletingColumn.taskCount > 0) && !moveTasksTargetId)}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
            >
              {isDeletingColumn ? "Deleting..." : "Delete Column"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
