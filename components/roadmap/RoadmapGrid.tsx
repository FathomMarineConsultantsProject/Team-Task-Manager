"use client";

import { AssigneeNames } from "@/components/ui/AssigneeNames";
import { fetchAllRows } from "@/lib/fetchAll";
import { getHiddenIds, isHiddenTask } from "@/lib/hiddenPeople";
import { Fragment, useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { BarChart3, ChevronLeft, ChevronRight, LayoutGrid, Layers, Share2, Calendar, ZoomIn } from "lucide-react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useTaskDetailsWorkflow } from "@/components/tasks/useTaskDetailsWorkflow";
import { STATUS_CONFIG, normalizeStatus } from "@/lib/statusConfig";
import {
  buildColumnLookup,
  computeProjectStageDistribution,
  resolveTaskReportingStage,
  type ReportingColumn,
} from "@/lib/taskReportingStage";
import {
  formatWeekLabel,
  getAvailableWeeks,
  getTaskDate,
  getWeekDays,
  getWeekDayIndex,
  isSameWeek,
  startOfWeek,
  getMonthRange,
  getTaskBarSpan,
  type RoadmapProject,
  type RoadmapTask,
  type RoadmapWeek,
  type RoadmapMonth,
} from "@/lib/roadmap";
import { getTaskDueState } from "@/lib/projectDateTime";

type ProjectRow = {
  id: string;
  name: string | null;
  owner_id: string | null;
  start_date: string | null;
  end_date: string | null;
  is_completed: boolean | null;
  is_deleted: boolean | null;
  created_at: string | null;
  time_zone: string | null;
  normal_workday_end: string | null;
};

type TaskRow = {
  id: string;
  title: string | null;
  status: string | null;
  column_id: string | null;
  assigned_to: string | null;
  project_id: string | null;
  start_date: string | null;
  end_date: string | null;
  updated_at: string | null;
  created_at: string | null;
  completed_at: string | null;
  assigned_user:
  | {
    id: string;
    name: string | null;
  }
  | {
    id: string;
    name: string | null;
  }[]
  | null;
  task_assignees?: { user: { id: string; name: string | null } | null }[] | null;
};

type RoadmapProjectRecord = RoadmapProject & {
  owner_id: string | null;
  start_date: string | null;
  end_date: string | null;
  is_completed: boolean;
  created_at: string | null;
  time_zone: string | null;
  normal_workday_end: string | null;
  tasksInWeek: RoadmapTask[];
};


const statusStyles: Record<string, { badge: string; label: string }> = {
  todo: { badge: "bg-gray-100 text-gray-600", label: "TODO" },
  in_progress: { badge: "bg-blue-100 text-blue-600", label: "IN PROGRESS" },
  draft_review: { badge: "border border-cyan-300 bg-cyan-100 text-cyan-700", label: "DRAFT REVIEW" },
  in_review: {
    badge: "border border-purple-300 bg-purple-100 text-purple-700",
    label: "IN REVIEW",
  },
  done: { badge: "bg-green-100 text-green-700", label: "DONE" },
};

const STATUS_UI = {
  todo: {
    label: "TODO",
    header: "bg-slate-100 text-slate-700",
    border: "border-l-slate-400",
  },
  in_progress: {
    label: "IN PROGRESS",
    header: "bg-blue-100 text-blue-700",
    border: "border-l-blue-500",
  },
  draft_review: {
    label: "DRAFT REVIEW",
    header: "bg-cyan-100 text-cyan-700",
    border: "border-l-cyan-500",
  },
  in_review: {
    label: "IN REVIEW",
    header: "bg-purple-100 text-purple-700",
    border: "border-l-purple-500",
  },
  done: {
    label: "DONE",
    header: "bg-green-100 text-green-700",
    border: "border-l-green-500",
  },
} as const;

const navigationButtonClass =
  "inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-300";

function layoutTabClass(active: boolean) {
  return active
    ? "inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-900 bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-sm transition"
    : navigationButtonClass;
}

const taskCardClass =
  "rounded-[10px] border border-slate-200 bg-white px-2.5 py-2 shadow-sm transition duration-150 hover:border-slate-300 hover:shadow-md";

function toDateInputValue(date: Date) {
  return date.toISOString().slice(0, 10);
}

function parseDateInputValue(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function parseDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function getStartOfWeek(date: Date) {
  return startOfWeek(date);
}

function addDays(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function subDays(date: Date, days: number) {
  return addDays(date, -days);
}

function getAdjacentWeek(weeks: RoadmapWeek[], currentWeek: RoadmapWeek, direction: -1 | 1) {
  const currentIndex = weeks.findIndex((week) => week.start.getTime() === currentWeek.start.getTime());
  if (currentIndex === -1) {
    return null;
  }

  const nextIndex = currentIndex + direction;
  if (nextIndex < 0 || nextIndex >= weeks.length) {
    return null;
  }

  return weeks[nextIndex] ?? null;
}

function getProjectRange(project: RoadmapProjectRecord, fallbackWeek: RoadmapWeek) {
  const start = startOfWeek(parseDate(project.start_date) ?? fallbackWeek.start);
  const end = project.end_date ? parseDate(project.end_date) ?? fallbackWeek.end : fallbackWeek.end;
  return { start, end };
}

function isDateWithinRange(date: Date, start: Date, end: Date) {
  return date >= start && date <= end;
}

export default function RoadmapGrid() {
  const { supabase, profile, isAuthLoading } = useAppData();
  const searchParams = useSearchParams();
  const [projects, setProjects] = useState<RoadmapProjectRecord[]>([]);
  const [projectColumns, setProjectColumns] = useState<ReportingColumn[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [currentWeekStart, setCurrentWeekStart] = useState<Date | null>(() => getStartOfWeek(new Date()));
  const [layout, setLayout] = useState<"gantt" | "kanban" | "epic">("gantt");
  const [zoom, setZoom] = useState<"week" | "month">("week");
  const [monthOffset, setMonthOffset] = useState(0);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const didApplyQueryParams = useRef(false);
  const { openTaskDetails, renderTaskDetails } = useTaskDetailsWorkflow({
    supabase,
    profileId: profile?.id ?? null,
    members: [],
  });

  useEffect(() => {
    let isMounted = true;

    const loadRoadmap = async () => {
      if (isAuthLoading) {
        return;
      }

      if (!profile?.id) {
        if (isMounted) {
          setProjects([]);
          setIsLoading(false);
          setLoadError(searchParams.get("projectId") || searchParams.get("week") ? "Please log in to view shared roadmap" : null);
        }
        return;
      }

      if (isMounted) {
        setIsLoading(true);
        setLoadError(null);
      }

      try {
        const { data: membershipRows, error: membershipError } = await supabase
          .from("project_members")
          .select("project_id")
          .eq("user_id", profile.id);

        if (membershipError) {
          throw membershipError;
        }

        const memberProjectIds = Array.from(
          new Set(
            ((membershipRows ?? []) as Array<{ project_id: string | null }>)
              .map((row) => row.project_id)
              .filter((projectId): projectId is string => Boolean(projectId)),
          ),
        );

        const fetchProjects = async (includeDeletedColumn: boolean) => {
          const isAdmin = (profile.system_role ?? profile.role ?? "").toLowerCase() === "admin";
          let projectQuery = supabase
            .from("projects")
            .select(
              includeDeletedColumn
                ? "id, name, start_date, end_date, is_completed, is_deleted, created_at, owner_id, time_zone, normal_workday_end"
                : "id, name, start_date, end_date, is_completed, created_at, owner_id, time_zone, normal_workday_end",
            )
            .order("is_completed", { ascending: true })
            .order("created_at", { ascending: false });

          if (!isAdmin) {
            if (memberProjectIds.length > 0) {
              const membershipFilter = `id.in.(${memberProjectIds.join(",")})`;
              projectQuery = projectQuery.or([`owner_id.eq.${profile.id}`, membershipFilter].join(","));
            } else {
              projectQuery = projectQuery.eq("owner_id", profile.id);
            }
          }

          if (includeDeletedColumn) {
            projectQuery = projectQuery.neq("is_deleted", true);
          }

          return projectQuery;
        };

        let projectResult = await fetchProjects(true);
        if (projectResult.error) {
          projectResult = await fetchProjects(false);
        }

        if (projectResult.error) {
          throw projectResult.error;
        }

        const projectRows = ((projectResult.data ?? []) as unknown as ProjectRow[]).filter((project) => project.is_deleted !== true);
        const accessibleProjectIds = projectRows.map((project) => project.id).filter((projectId): projectId is string => Boolean(projectId));

        if (accessibleProjectIds.length === 0) {
          if (isMounted) {
            setProjects([]);
            setProjectColumns([]);
            setIsLoading(false);
          }
          return;
        }

        const [taskResult, columnResult] = await Promise.all([
          fetchAllRows(() => supabase
          .from("tasks")
          .select(
            `
              id,
              title,
              status,
              column_id,
              assigned_to,
              project_id,
              updated_at,
              created_at,
              start_date,
              end_date,
              completed_at,
              assigned_user:users(id, name),
              task_assignees(
                user:users(id, name)
              )
            `,
          )
          .in("project_id", accessibleProjectIds)
          .order("created_at", { ascending: false, nullsFirst: false })
          .order("id")),
          supabase
            .from("project_board_columns")
            .select("id, project_id, title, sort_order, color_key, stage_type, status_key")
            .in("project_id", accessibleProjectIds)
            .order("sort_order", { ascending: true }),
        ]);
        const { data: taskRows, error: taskError } = taskResult;

        if (taskError) {
          throw taskError;
        }
        if (columnResult.error) {
          console.warn("Roadmap project stages unavailable", columnResult.error);
        }
        if (isMounted) {
          setProjectColumns((columnResult.data ?? []) as ReportingColumn[]);
        }

        const tasksByProjectId = new Map<string, RoadmapTask[]>();
        const projectsById = new Map(projectRows.map((project) => [project.id, project]));

        const hidden = await getHiddenIds();
        ((taskRows ?? []) as unknown as TaskRow[]).forEach((task) => {
          const ids = [task.assigned_to, ...(task.task_assignees ?? []).map((a: any) => a.user?.id)];
          if (!task.project_id || isHiddenTask(hidden, ids)) {
            return;
          }

          const firstUser = Array.isArray(task.assigned_user)
            ? task.assigned_user[0] ?? null
            : task.assigned_user;
          const normalizedAssignedUser = firstUser && hidden.has(firstUser.id) ? null : firstUser;

          // Build multi-assignee list: primary user + additional assignees (deduplicated)
          const multiUsers = (task.task_assignees ?? [])
            .map((a: any) => a.user)
            .filter((u: any) => u && !hidden.has(u.id)) as { id: string; name: string | null }[];
          const primaryUser = normalizedAssignedUser ?? null;
          const assignees = [
            ...(primaryUser ? [primaryUser] : []),
            ...multiUsers.filter(u => u.id !== primaryUser?.id),
          ];

          const existingTasks = tasksByProjectId.get(task.project_id) ?? [];
          const taskProject = projectsById.get(task.project_id);
          existingTasks.push({
            id: task.id,
            title: task.title,
            status: task.status,
            column_id: task.column_id,
            assigned_to: task.assigned_to,
            assigned_user: normalizedAssignedUser,
            project_id: task.project_id,
            start_date: task.start_date,
            end_date: task.end_date,
            updated_at: task.updated_at,
            created_at: task.created_at,
            completed_at: task.completed_at,
            assignees,
            timeZone: taskProject?.time_zone,
            normalWorkdayEnd: taskProject?.normal_workday_end,
          });
          tasksByProjectId.set(task.project_id, existingTasks);
        });

        const normalizedProjects = projectRows
          .map<RoadmapProjectRecord>((project) => ({
            id: project.id,
            name: project.name,
            owner_id: project.owner_id ?? null,
            start_date: project.start_date ?? null,
            end_date: project.end_date ?? null,
            is_completed: project.is_completed === true,
            created_at: project.created_at ?? null,
            time_zone: project.time_zone ?? null,
            normal_workday_end: project.normal_workday_end ?? null,
            tasks: tasksByProjectId.get(project.id) ?? [],
            tasksInWeek: [],
          }))
          .filter((project) => project.tasks.length > 0 || project.start_date || project.end_date)
          .sort((left, right) => {
            if (left.is_completed !== right.is_completed) {
              return Number(left.is_completed) - Number(right.is_completed);
            }

            const leftTime = left.created_at ? new Date(left.created_at).getTime() : 0;
            const rightTime = right.created_at ? new Date(right.created_at).getTime() : 0;
            return rightTime - leftTime;
          });

        if (isMounted) {
          setProjects(normalizedProjects);
        }
      } catch (error) {
        console.error("Failed to load roadmap", error);
        if (isMounted) {
          setProjects([]);
          setLoadError("Failed to load roadmap data.");
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    void loadRoadmap();

    return () => {
      isMounted = false;
    };
  }, [isAuthLoading, profile?.id, profile?.role, searchParams, supabase]);

  const allProjects = useMemo(() => projects, [projects]);

  const selectedProjects = useMemo(() => {
    if (selectedProjectId === "all") {
      return allProjects;
    }

    return allProjects.filter((project) => project.id === selectedProjectId);
  }, [allProjects, selectedProjectId]);

  const availableWeeks = useMemo(() => getAvailableWeeks(selectedProjects), [selectedProjects]);

  useEffect(() => {
    if (didApplyQueryParams.current || isAuthLoading || isLoading) {
      return;
    }

    const projectParam = searchParams.get("projectId");
    const weekParam = searchParams.get("week");

    if (projectParam) {
      setSelectedProjectId(projectParam);
    }

    const parsedWeek = parseDateInputValue(weekParam);
    if (parsedWeek) {
      setCurrentWeekStart(startOfWeek(parsedWeek));
    }

    didApplyQueryParams.current = true;
  }, [isAuthLoading, isLoading, searchParams]);

  useEffect(() => {
    if (availableWeeks.length === 0) {
      return;
    }

    if (!currentWeekStart) {
      setCurrentWeekStart(getStartOfWeek(new Date()));
      return;
    }

    const exactMatch = availableWeeks.find((week) => week.start.getTime() === currentWeekStart.getTime());
    if (exactMatch) {
      return;
    }

    const targetWeekStart = getStartOfWeek(currentWeekStart);
    const nearestWeek =
      [...availableWeeks].reverse().find((week) => week.start.getTime() <= targetWeekStart.getTime()) ??
      availableWeeks[availableWeeks.length - 1] ??
      null;

    if (targetWeekStart.getTime() > (availableWeeks[availableWeeks.length - 1]?.start.getTime() ?? 0)) {
      return;
    }

    setCurrentWeekStart(nearestWeek?.start ?? targetWeekStart);
  }, [availableWeeks, currentWeekStart]);

  const currentWeek = useMemo(() => {
    if (!currentWeekStart) {
      return null;
    }

    const exactWeek = availableWeeks.find((week) => week.start.getTime() === currentWeekStart.getTime());
    if (exactWeek) {
      return exactWeek;
    }

    const start = getStartOfWeek(currentWeekStart);
    const end = addDays(start, 6);

    return {
      start,
      end,
      label: formatWeekLabel(start, end),
    };
  }, [availableWeeks, currentWeekStart]);

  const currentWeekDays = useMemo(() => (currentWeek ? getWeekDays(currentWeek) : []), [currentWeek]);
  const todayStartTime = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return today.getTime();
  }, []);

  const visibleProjects = useMemo<RoadmapProjectRecord[]>(() => {
    if (!currentWeek) {
      return [];
    }

    return selectedProjects
      .map((project) => {
        const hasTaskInWeek = project.tasks.some((task) => {
          const taskDate = getTaskDate(task);
          return taskDate !== null && isSameWeek(taskDate, currentWeek);
        });

        if (!hasTaskInWeek) {
          return null;
        }

        return {
          ...project,
          tasksInWeek: project.tasks,
        };
      })
      .filter((project): project is RoadmapProjectRecord => project !== null);
  }, [currentWeek, selectedProjects]);

  const roadmapColumnsById = useMemo(() => buildColumnLookup(projectColumns), [projectColumns]);

  const kanbanGroups = useMemo(() => {
    if (!currentWeek) {
      return [] as Array<{ key: string; title: string; color: string; tasks: RoadmapTask[] }>;
    }

    const visibleTasks: RoadmapTask[] = [];
    visibleProjects.forEach((project) => {
      project.tasksInWeek.forEach((task) => {
        const taskDate = getTaskDate(task);
        if (!taskDate || !isSameWeek(taskDate, currentWeek)) {
          return;
        }

        visibleTasks.push(task);
      });
    });

    const visibleProjectIds = new Set(visibleProjects.map((project) => project.id));
    const relevantColumns = projectColumns.filter((column) => !column.project_id || visibleProjectIds.has(column.project_id));
    const stageRows = computeProjectStageDistribution(visibleTasks, relevantColumns);

    return stageRows.map((stage) => ({
      key: stage.columnId ?? stage.label,
      title: stage.label,
      color: stage.color,
      tasks: visibleTasks.filter((task) => {
        const resolved = resolveTaskReportingStage(task, roadmapColumnsById);
        return (resolved.columnId ?? resolved.stageTitle) === (stage.columnId ?? stage.label);
      }),
    }));
  }, [visibleProjects, currentWeek, projectColumns, roadmapColumnsById]);

  const epicGroups = useMemo(() => {
    if (!currentWeek) {
      return [];
    }

    return visibleProjects.map((project) => ({
      epicName: project.name,
      tasks: project.tasksInWeek.filter((task) => {
        const taskDate = getTaskDate(task);
        return taskDate !== null && isSameWeek(taskDate, currentWeek);
      }),
    }));
  }, [visibleProjects, currentWeek]);

  const epicGroupsWithProgress = useMemo(
    () =>
      epicGroups.map((epic) => {
        const total = epic.tasks.length;
        const completed = epic.tasks.filter((t) => t.status?.toLowerCase() === "done").length;
        const progress = total === 0 ? 0 : Math.round((completed / total) * 100);

        return {
          ...epic,
          total,
          completed,
          progress,
        };
      }),
    [epicGroups],
  );

  const selectedProjectLabel =
    selectedProjectId === "all"
      ? "All Projects"
      : allProjects.find((project) => project.id === selectedProjectId)?.name ?? "All projects";

  const handleWeekShift = (direction: -1 | 1) => {
    if (!currentWeek) {
      return;
    }

    const fallbackTarget = direction === 1 ? addDays(currentWeek.start, 7) : subDays(currentWeek.start, 7);

    const desiredStart = getStartOfWeek(fallbackTarget);
    const adjacentWeek = getAdjacentWeek(availableWeeks, currentWeek, direction);

    if (adjacentWeek) {
      setCurrentWeekStart(adjacentWeek.start);
      return;
    }

    setCurrentWeekStart(desiredStart);
  };

  const openRoadmapTaskDetails = (task: RoadmapTask, project: RoadmapProjectRecord) => {
    let statusKey = (task.status ?? "todo").toLowerCase();

    if (statusKey === "review") {
      statusKey = "in_review";
    }

    const styles = statusStyles[statusKey] ?? statusStyles.todo;
    const assigneeName = (() => {
      const assignees = task.assignees ?? [];
      if (assignees.length === 0) return task.assigned_user?.name ?? "Unassigned";
      if (assignees.length === 1) return assignees[0].name ?? "Unknown";
      return assignees.map((u) => u.name ?? "Unknown").join(", ");
    })();

    openTaskDetails({
      id: task.id,
      projectId: project.id,
      title: task.title ?? "Untitled task",
      status: styles.label,
      assignee: assigneeName,
      assignees:
        task.assignees ??
        (task.assigned_user
          ? [
              {
                id:
                  typeof task.assigned_user === "object" && !Array.isArray(task.assigned_user)
                    ? (task.assigned_user as any).id
                    : "",
                name:
                  typeof task.assigned_user === "object" && !Array.isArray(task.assigned_user)
                    ? (task.assigned_user as any).name
                    : null,
              },
            ]
          : []),
      createdAt: task.created_at ?? null,
      createdByName: "Unknown",
      projectName: project.name ?? "Untitled project",
      projectOwnerId: project.owner_id ?? null,
      startDate: task.start_date ?? null,
      endDate: task.end_date ?? null,
      creator: null,
      projectTimeZone: project.time_zone,
      normalWorkdayEnd: project.normal_workday_end,
    });
  };

  const handleShare = async () => {
    if (!currentWeek) {
      return;
    }

    const params = new URLSearchParams();

    if (selectedProjectId !== "all") {
      params.set("projectId", selectedProjectId);
    }

    params.set("week", toDateInputValue(currentWeek.start));

    const link = `${window.location.origin}/roadmap?${params.toString()}`;
    await navigator.clipboard.writeText(link);
    setToastMessage("Link copied to clipboard");
  };

  useEffect(() => {
    if (!toastMessage) {
      return;
    }

    const timeout = window.setTimeout(() => setToastMessage(null), 2200);
    return () => window.clearTimeout(timeout);
  }, [toastMessage]);

  if (isLoading || isAuthLoading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 animate-pulse rounded-full bg-slate-100" />
        <div className="rounded-lg border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div className="h-6 w-64 animate-pulse rounded-full bg-slate-100" />
          <div className="mt-6 grid grid-cols-7 gap-3">
            {Array.from({ length: 7 }, (_, index) => (
              <div key={index} className="h-24 animate-pulse rounded-lg bg-slate-50" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold text-slate-900">Roadmap unavailable</p>
        <p className="mt-2 text-sm text-slate-500">{loadError}</p>
      </div>
    );
  }

  if (availableWeeks.length === 0 || !currentWeek) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <h1 className="text-2xl font-semibold text-slate-900">Roadmap</h1>
          <label className="flex items-center gap-3 text-sm font-medium text-slate-600">
            <span>Project</span>
            <select
              className="min-w-[220px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-300"
              value={selectedProjectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
            >
              <option value="all">All projects</option>
              {allProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name ?? "Untitled project"}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-8 text-center">
          <p className="text-sm font-semibold text-slate-900">No roadmap data yet</p>
          <p className="mt-2 text-sm text-slate-500">Add dated tasks to populate the roadmap timeline.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <h1 className="text-2xl font-semibold text-slate-900">Roadmap</h1>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex items-center gap-3 text-sm font-medium text-slate-600">
            <span>Project</span>
            <select
              className="min-w-[220px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-slate-300"
              value={selectedProjectId}
              onChange={(event) => setSelectedProjectId(event.target.value)}
            >
              <option value="all">All projects</option>
              {allProjects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name ?? "Untitled project"}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <button
              type="button"
              className="inline-flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              onClick={() => void handleShare()}
            >
              <Share2 className="h-4 w-4" />
              Share
            </button>
          </div>
        </div>
      </div>

      {toastMessage && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {toastMessage}
        </div>
      )}

      {!profile?.id && searchParams.get("projectId") && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-800">
          Please log in to view shared roadmap
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-4">
            {/* Prev/Next navigation */}
            {zoom === "week" && (
              <>
                <button type="button" className={navigationButtonClass} onClick={() => handleWeekShift(-1)} aria-label="Previous week"><ChevronLeft className="h-4 w-4" /></button>
                <div className="text-center">
                  <p className="text-xs font-semibold text-slate-400">Current week</p>
                  <p className="mt-1 text-xl font-bold text-slate-900">{formatWeekLabel(currentWeek.start, currentWeek.end)}</p>
                </div>
                <button type="button" className={navigationButtonClass} onClick={() => handleWeekShift(1)} aria-label="Next week"><ChevronRight className="h-4 w-4" /></button>
              </>
            )}
            {zoom === "month" && (() => {
              const now = new Date();
              const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
              const monthLabel = targetDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
              return (
                <>
                  <button type="button" className={navigationButtonClass} onClick={() => setMonthOffset(o => o - 1)} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></button>
                  <div className="text-center">
                    <p className="text-xs font-semibold text-slate-400">Monthly view</p>
                    <p className="mt-1 text-xl font-bold text-slate-900">{monthLabel}</p>
                  </div>
                  <button type="button" className={navigationButtonClass} onClick={() => setMonthOffset(o => o + 1)} aria-label="Next month"><ChevronRight className="h-4 w-4" /></button>
                </>
              );
            })()}
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {(["week", "month"] as const).map((z) => (
                <button key={z} type="button" onClick={() => setZoom(z)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${zoom === z ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}
                >{z === "week" ? "Week" : "Month"}</button>
              ))}
            </div>
            <div className="rounded-full bg-slate-50 px-4 py-2 text-sm font-medium text-slate-600">{selectedProjectLabel}</div>
          </div>
        </div>

        {/* Layout tabs — always visible */}
        {zoom === "week" && (
        <div className="mb-4 mt-4 flex flex-wrap gap-2">
          <button type="button" className={layoutTabClass(layout === "gantt")} onClick={() => setLayout("gantt")}>
            <BarChart3 className="h-4 w-4 shrink-0" /><span>Gantt chart</span>
          </button>
          <button type="button" className={layoutTabClass(layout === "kanban")} onClick={() => setLayout("kanban")}>
            <LayoutGrid className="h-4 w-4 shrink-0" /><span>Kanban swimlanes</span>
          </button>
          <button type="button" className={layoutTabClass(layout === "epic")} onClick={() => setLayout("epic")}>
            <Layers className="h-4 w-4 shrink-0" /><span>By epic</span>
          </button>
        </div>
        )}


        {zoom === "week" && layout === "gantt" && (
        <div className="mt-5 grid min-w-[1180px] grid-cols-[190px_repeat(7,minmax(145px,1fr))] gap-2 text-xs text-slate-500">
          <div className="font-semibold text-slate-900">Project / task</div>
          {currentWeekDays.map((day) => {
            const dayStart = new Date(day.date);
            dayStart.setHours(0, 0, 0, 0);
            const isToday = dayStart.getTime() === todayStartTime;
            return (
              <div key={day.key} className={["rounded-lg px-2 py-2 text-center", isToday ? "bg-blue-50" : ""].join(" ")}>
                <div className="text-[11px] font-semibold text-slate-400">{day.label}</div>
                <div className={["mt-1 text-sm font-semibold", isToday ? "text-blue-700" : "text-slate-900"].join(" ")}>{day.dayNumber}</div>
              </div>
            );
          })}
          {visibleProjects.length === 0 ? (
            <>
              <div className="pt-2 text-sm font-semibold text-slate-900">No project activity</div>
              <div className="col-span-7 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">No activity for this week</div>
            </>
          ) : null}
          {visibleProjects.map((project) => {
            const projectRange = getProjectRange(project, currentWeek);
            return (
              <Fragment key={project.id}>
                <div className="pt-2 text-sm font-semibold text-slate-900">{project.name ?? "Untitled project"}</div>
                {currentWeekDays.map((day, index) => {
                  const dayTasks = project.tasksInWeek.filter((task) => {
                    const taskDate = getTaskDate(task);
                    if (!taskDate || !isSameWeek(taskDate, currentWeek)) return false;
                    return getWeekDayIndex(taskDate) === index;
                  });
                  const isInsideProjectRange = isDateWithinRange(day.date, projectRange.start, projectRange.end);
                  return (
                    <div key={project.id + "-" + day.key} className={["rounded-xl border border-dashed bg-transparent p-2", isInsideProjectRange ? "border-slate-200" : "border-slate-100 opacity-60"].join(" ")}>
                      <div className="space-y-2">
                        {dayTasks.map((task) => {
                          let statusKey = (task.status ?? "todo").toLowerCase();
                          if (statusKey === "review") statusKey = "in_review";
                          const styles = statusStyles[statusKey] ?? statusStyles.todo;
                          const ganttAssigneeName = (() => {
                            const assignees = task.assignees ?? [];
                            if (assignees.length === 0) return task.assigned_user?.name ?? "Unassigned";
                            if (assignees.length === 1) return assignees[0].name ?? "Unknown";
                            return <AssigneeNames names={assignees.map((u) => u.name ?? "Unknown")} />;
                          })();
                          return (
                            <button key={task.id} type="button" className={[taskCardClass, "min-w-[140px] w-full text-left cursor-pointer"].join(" ")} onClick={() => openRoadmapTaskDetails(task, project)}>
                              <div className="flex items-start justify-between gap-1">
                                <div className="min-w-0">
                                  <p className="line-clamp-2 text-sm font-medium leading-tight text-slate-900">{task.title ?? "Untitled task"}</p>
                                  <p className="mt-1 text-[11px] font-normal leading-[1.3] text-slate-600">{ganttAssigneeName}</p>
                                </div>
                                <span className={"inline-flex max-w-fit whitespace-nowrap items-center rounded-full px-2 py-[2px] text-xs font-semibold leading-none " + styles.badge}>{styles.label}</span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </Fragment>
            );
          })}
        </div>
        )}

        {zoom === "week" && layout === "kanban" && (
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {kanbanGroups.map((column) => {
              const tasks = column.tasks;
              return (
                <div key={column.key}>
                  <div className="mb-3 flex items-center justify-between gap-3 rounded-md px-3 py-2 text-xs font-semibold" style={{ backgroundColor: `${column.color}15`, color: column.color }}>
                    <span className="break-words">{column.title}</span>
                    <span className="shrink-0">{tasks.length}</span>
                  </div>
                  {tasks.map((task) => (
                    <div key={task.id} onClick={() => { const project = visibleProjects.find((p) => p.id === task.project_id || p.tasksInWeek.some((t) => t.id === task.id)); if (project) openRoadmapTaskDetails(task, project); }} className="mb-3 cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md" style={{ borderLeftWidth: 4, borderLeftColor: column.color }}>
                      <p className="text-sm font-medium text-slate-900 break-words line-clamp-2">{task.title ?? "Untitled task"}</p>
                      <div className="mt-2 flex items-center justify-between text-xs text-gray-500">
                        <span>{(() => { const assignees = task.assignees ?? []; if (assignees.length === 0) return task.assigned_user?.name || "Unassigned"; if (assignees.length === 1) return assignees[0].name ?? "Unknown"; return <AssigneeNames names={assignees.map((u) => u.name ?? "Unknown")} />; })()}</span>
                        <span className="text-[10px] opacity-70">{task.start_date ?? ""}</span>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        )}

        {zoom === "week" && layout === "epic" && (
          <div className="mt-5 space-y-4">
            {epicGroupsWithProgress.map((epic, epicIndex) => {
              const epicProject = visibleProjects[epicIndex];
              return (
                <div key={`${epic.epicName ?? "epic"}-${epicIndex}`} className="rounded-xl border border-slate-200 p-4">
                  <h3 className="mb-3 font-semibold text-slate-900">{epic.epicName ?? "Untitled project"}</h3>
                  <div className="mb-3">
                    <div className="mb-1 flex justify-between text-xs text-gray-500">
                      <span>{epic.completed}/{epic.total} done</span>
                      <span>{epic.progress}%</span>
                    </div>
                    <div className="h-2 w-full rounded bg-slate-200">
                      <div className="h-2 rounded bg-blue-500" style={{ width: `${epic.progress}%` }} />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {epic.tasks.map((task) => {
                      const raw = task.status?.toLowerCase();
                      const statusChipKey = raw === "review" ? "in_review" : raw;
                      return (
                        <div key={task.id} onClick={() => { if (epicProject) openRoadmapTaskDetails(task, epicProject); }} className={`cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition hover:bg-slate-50 border-l-4 ${STATUS_UI[statusChipKey as keyof typeof STATUS_UI]?.border ?? "border-l-slate-400"}`}>
                          <span className="break-words line-clamp-2">{task.title ?? "Untitled task"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ═══ MONTH VIEW — Calendar Grid ═══ */}
        {zoom === "month" && (() => {
          // Build the single current month based on offset
          const now = new Date();
          const targetDate = new Date(now.getFullYear(), now.getMonth() + monthOffset, 1);
          const year = targetDate.getFullYear();
          const month = targetDate.getMonth();
          const firstDay = new Date(year, month, 1);
          const lastDay = new Date(year, month + 1, 0);
          const daysInMonth = lastDay.getDate();
          const startDow = firstDay.getDay(); // 0=Sun

          const today = new Date();
          today.setHours(0, 0, 0, 0);

          const allTasks = selectedProjects.flatMap((p) => p.tasks.map((t) => ({ ...t, projectName: p.name, projectId: p.id })));

          // Group tasks by date (use end_date first, then start_date, then created_at)
          const tasksByDay = new Map<number, typeof allTasks>();
          allTasks.forEach((task) => {
            const dateStr = task.end_date ?? task.start_date ?? task.created_at;
            if (!dateStr) return;
            const d = new Date(dateStr);
            if (d.getFullYear() === year && d.getMonth() === month) {
              const day = d.getDate();
              const existing = tasksByDay.get(day) ?? [];
              existing.push(task);
              tasksByDay.set(day, existing);
            }
          });

          const totalTasks = allTasks.filter((t) => {
            const dateStr = t.end_date ?? t.start_date ?? t.created_at;
            if (!dateStr) return false;
            const d = new Date(dateStr);
            return d.getFullYear() === year && d.getMonth() === month;
          }).length;

          // Build calendar grid cells
          const calendarCells: (number | null)[] = [];
          for (let i = 0; i < startDow; i++) calendarCells.push(null);
          for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);
          while (calendarCells.length % 7 !== 0) calendarCells.push(null);

          const dayNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
          const monthLabel = targetDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });

          return (
            <div className="mt-5">
              {/* Month header with task count */}
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-slate-500">Tasks shown by due date</p>
                <span className="text-xs text-slate-400">{totalTasks} tasks</span>
              </div>

              {/* Day-of-week header */}
              <div className="grid grid-cols-7 border-b border-slate-200">
                {dayNames.map((dn, i) => (
                  <div key={dn} className={`px-2 py-2 text-center text-[11px] font-semiboldr ${i === 0 || i === 6 ? "text-orange-400" : "text-slate-400"}`}>
                    {dn}
                  </div>
                ))}
              </div>

              {/* Calendar grid */}
              <div className="grid grid-cols-7">
                {calendarCells.map((day, idx) => {
                  if (day === null) {
                    return <div key={`empty-${idx}`} className="min-h-[100px] border-b border-r border-slate-100 bg-slate-50/50" />;
                  }

                  const cellDate = new Date(year, month, day);
                  cellDate.setHours(0, 0, 0, 0);
                  const isToday = cellDate.getTime() === today.getTime();
                  const isWeekend = cellDate.getDay() === 0 || cellDate.getDay() === 6;
                  const dayTasks = tasksByDay.get(day) ?? [];

                  return (
                    <div
                      key={`day-${day}`}
                      className={[
                        "min-h-[100px] border-b border-r border-slate-100 p-1.5 transition",
                        isToday ? "bg-blue-50/60" : isWeekend ? "bg-slate-50/30" : "bg-white",
                      ].join(" ")}
                    >
                      {/* Date number */}
                      <div className={`mb-1 text-right ${isToday ? "font-bold text-blue-600" : isWeekend ? "text-orange-400 font-medium" : "text-slate-700 font-medium"}`}>
                        <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${isToday ? "bg-blue-600 text-white" : ""}`}>
                          {day}
                        </span>
                      </div>

                      {/* Tasks */}
                      <div className="space-y-0.5">
                        {dayTasks.slice(0, 4).map((task) => {
                          const sKey = normalizeStatus(task.status);
                          const cfg = STATUS_CONFIG[sKey];
                          const stage = resolveTaskReportingStage(task, roadmapColumnsById);
                          const isOverdue = sKey !== "done" && getTaskDueState({
                            dueDate: task.end_date,
                            now,
                            timeZone: task.timeZone,
                            workdayEnd: task.normalWorkdayEnd,
                          }).state === "overdue";
                          return (
                            <div
                              key={task.id}
                              title={`${task.title ?? "Untitled"} • Stage: ${stage.stageTitle} • Workflow: ${cfg.label}`}
                              className={`cursor-pointer truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight transition hover:brightness-90 ${isOverdue ? "ring-1 ring-red-400" : ""}`}
                              style={{ backgroundColor: cfg.barColor + "20", color: cfg.barColor, borderLeft: `2px solid ${cfg.barColor}` }}
                              onClick={() => {
                                const proj = selectedProjects.find((p) => p.id === (task as any).projectId);
                                if (proj) openRoadmapTaskDetails(task, proj as RoadmapProjectRecord);
                              }}
                            >
                              {task.title ?? "Untitled"}{isOverdue ? " ⚠" : ""}
                            </div>
                          );
                        })}
                        {dayTasks.length > 4 && (
                          <p className="text-[9px] font-semibold text-slate-400 pl-1">+{dayTasks.length - 4} more</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}


      </div>

      {renderTaskDetails()}
    </div>
  );
}
