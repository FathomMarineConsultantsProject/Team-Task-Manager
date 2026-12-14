type UserRow = {
  id: string;
  name: string | null;
  email: string | null;
};

type TaskWithUser = {
  id: string;
  title: string;
  status: string | null;
  assigned_to: string | null;
  created_at: string | null;
  updated_at: string | null;
  assignedUser: UserRow | null;
};

const statusStyles: Record<string, { badge: string; dot: string }> = {
  todo: { badge: "bg-gray-100 text-gray-600", dot: "bg-gray-500" },
  in_progress: { badge: "bg-blue-100 text-blue-600", dot: "bg-blue-500" },
  draft_review: { badge: "bg-cyan-100 text-cyan-700", dot: "bg-cyan-500" },
  in_review: { badge: "bg-orange-100 text-orange-600", dot: "bg-orange-500" },
  done: { badge: "bg-green-100 text-green-600", dot: "bg-green-500" },
};

function formatDate(dateValue: string | null) {
  if (!dateValue) {
    return "N/A";
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    return "N/A";
  }

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function formatStatus(status: string | null) {
  return (status ?? "todo").replace(/_/g, " ");
}

function getCompletedInDays(createdAt: string | null, updatedAt: string | null) {
  if (!createdAt || !updatedAt) {
    return null;
  }

  const days = Math.max(
    1,
    Math.floor((new Date(updatedAt).getTime() - new Date(createdAt).getTime()) / (1000 * 60 * 60 * 24)),
  );

  return Number.isFinite(days) ? days : null;
}

export default function BacklogTaskRow({ task, onDelete, canDelete }: { task: TaskWithUser; onDelete: () => void; canDelete?: boolean }) {
  const styles = statusStyles[task.status ?? "todo"] ?? { badge: "bg-gray-100 text-gray-600", dot: "bg-gray-500" };
  const completedDays = task.status === "done" ? getCompletedInDays(task.created_at, task.updated_at) : null;
  const assigneeText = task.assignedUser?.name ?? task.assignedUser?.email ?? "Unassigned";

  return (
    <div className="relative flex flex-col gap-2 px-3 py-3 pr-11 sm:pr-3 sm:flex-row sm:items-center sm:justify-between sm:gap-0 hover:bg-gray-50 cursor-pointer transition-all duration-150">
      <div className="flex min-w-0 items-center gap-3">
        <div className={["w-2 h-2 shrink-0 rounded-full", styles.dot].join(" ")} />
        <p className="min-w-0 break-words text-base font-medium text-slate-900 sm:truncate">{task.title}</p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 pl-5 text-sm text-slate-600 sm:ml-4 sm:flex-nowrap sm:pl-0">
        <span
          className={[
            "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
            styles.badge,
          ].join(" ")}
        >
          {formatStatus(task.status)}
        </span>
        <span className="max-w-[180px] truncate text-slate-600">{assigneeText}</span>
        <span className="text-slate-500">{formatDate(task.created_at)}</span>
        {completedDays !== null && <span className="text-green-700">Completed in {completedDays}d</span>}
        {canDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="absolute right-2 top-2.5 rounded px-2 py-1 text-slate-400 sm:static hover:text-red-600 transition-colors"
            aria-label="Delete task"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  );
}
