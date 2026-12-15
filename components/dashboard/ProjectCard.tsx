"use client";

import { KeyboardEvent, MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { YARD_COLORS } from "@/components/overview/yardModel";
import { CheckCircle2, FileDown, Loader2, Trash2, Users, Pencil } from "lucide-react";

interface ProjectCardProps {
  projectId: string;
  projectName: string;
  ownerName: string | null;
  ownerId: string;
  memberCount: number;
  currentUserId: string | null;
  isSuperAdmin: boolean;
  onDelete?: (projectId: string) => Promise<void> | void;
  onEdit?: (projectId: string) => void;
  onComplete?: (projectId: string) => Promise<void> | void;
  onExport?: (projectId: string) => Promise<void> | void;
  isExporting?: boolean;
  counts?: { done: number; open: number; overdue: number };
}

export default function ProjectCard({
  projectId,
  projectName,
  ownerName,
  ownerId,
  memberCount,
  currentUserId,
  isSuperAdmin,
  onDelete,
  onEdit,
  onComplete,
  onExport,
  isExporting = false,
  counts,
}: ProjectCardProps) {
  const router = useRouter();
  const canDelete = Boolean(onDelete && currentUserId && (ownerId === currentUserId || isSuperAdmin));
  const canEdit = Boolean(onEdit && currentUserId && (ownerId === currentUserId || isSuperAdmin));
  const canComplete = Boolean(onComplete && currentUserId && (ownerId === currentUserId || isSuperAdmin));
  const canExport = Boolean(onExport);

  const total = counts ? counts.done + counts.open + counts.overdue : 0;

  const handleNavigate = () => {
    router.push(`/dashboard/projects/${projectId}`);
  };

  const handleCardKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      handleNavigate();
    }
  };

  const handleDeleteClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!canDelete || !onDelete) {
      return;
    }

    try {
      await onDelete(projectId);
    } catch (error) {
      console.error("Failed to delete project", error);
      alert("Unable to delete project. Please try again.");
    }
  };

  const handleEditClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!canEdit || !onEdit) {
      return;
    }
    onEdit(projectId);
  };

  const handleCompleteClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!canComplete || !onComplete) {
      return;
    }
    await onComplete(projectId);
  };

  const handleExportClick = async (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (!canExport || !onExport || isExporting) {
      return;
    }

    try {
      await onExport(projectId);
    } catch (error) {
      console.error("Failed to export project tasks", error);
      alert("Unable to export tasks. Please try again.");
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleNavigate}
      onKeyDown={handleCardKeyDown}
      className="group flex w-full cursor-pointer flex-col rounded-xl border border-slate-200 bg-white p-5 text-left transition duration-200 hover:-translate-y-1 hover:border-blue-300 hover:shadow-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 motion-reduce:transform-none"
    >
      <h3 className="min-w-0 text-lg font-bold leading-snug text-slate-900">{projectName}</h3>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
        <span>{ownerName ?? "Unknown"}</span>
        <span className="flex items-center gap-1.5">
          <Users size={14} aria-hidden="true" />
          {memberCount} {memberCount === 1 ? "member" : "members"}
        </span>
      </p>

      <div className="mt-5">
        <div aria-hidden="true" className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-slate-100">
          {counts && total > 0 && (
            <>
              <span style={{ width: `${(counts.done / total) * 100}%`, background: YARD_COLORS.done }} />
              <span style={{ width: `${(counts.open / total) * 100}%`, background: YARD_COLORS.open }} />
              <span style={{ width: `${(counts.overdue / total) * 100}%`, background: YARD_COLORS.overdue }} />
            </>
          )}
        </div>
        <p className="mt-2 flex justify-between gap-3 text-xs tabular-nums text-slate-600">
          <span>{!counts ? "\u00a0" : total ? `${counts.done} of ${total} done` : "No tasks yet"}</span>
          {counts && counts.overdue > 0 && <span className="font-semibold text-red-600">{counts.overdue} late</span>}
        </p>
      </div>

      <div className="mt-4 flex justify-end gap-1 border-t border-slate-100 pt-3">
        {canExport ? (
          <button type="button" aria-label="Export tasks" title="Export tasks" onClick={handleExportClick} disabled={isExporting} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-60">
            {isExporting ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
          </button>
        ) : null}
        {canEdit ? (
          <button type="button" aria-label="Edit project" title="Edit project" onClick={handleEditClick} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900">
            <Pencil size={16} />
          </button>
        ) : null}
        {canComplete ? (
          <button type="button" aria-label="Mark project complete" title="Mark project complete" onClick={handleCompleteClick} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-700">
            <CheckCircle2 size={16} />
          </button>
        ) : null}
        {canDelete ? (
          <button type="button" aria-label="Delete project" title="Delete project" onClick={handleDeleteClick} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600">
            <Trash2 size={16} />
          </button>
        ) : null}
      </div>
    </div>
  );
}
