// Server only. Once a task has its dates, only the CEO (or a super admin) can change them.
// Everyone else sends a request with a reason, and the CEO approves or rejects it.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isSuperAdmin } from "@/lib/superAdmin";
import { isFmcCeo } from "@/lib/team";

export { DUE_DATE_APPROVAL_REQUIRED } from "@/lib/scheduleChangeReason";
export const MIN_REASON_LENGTH = 5;

export type CeoRow = { id: string; name: string | null };

export async function fmcCeos(admin: SupabaseClient): Promise<CeoRow[]> {
  const { data } = await admin.from("users").select("id, name, email, job_role").ilike("job_role", "%c%e%o%");
  return ((data ?? []) as { id: string; name: string | null; email: string | null; job_role: string | null }[])
    .filter(isFmcCeo)
    .map(({ id, name }) => ({ id, name }));
}

/** The CEO and super admins change dates directly. Nobody else does. */
export async function mayChangeDueDates(admin: SupabaseClient, userId: string) {
  const { data } = await admin.from("users").select("job_role, email").eq("id", userId).maybeSingle();
  if (data && isFmcCeo(data as { job_role: string | null; email: string | null })) return true;
  return isSuperAdmin(admin, userId);
}

export async function currentWorkingDates(admin: SupabaseClient, taskId: string) {
  const { data, error } = await admin.from("task_working_dates").select("work_date").eq("task_id", taskId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { work_date: string }[]).map((row) => row.work_date).sort();
}

export const sameDates = (a: string[], b: string[]) => {
  const left = [...new Set(a)].sort();
  const right = [...new Set(b)].sort();
  return left.length === right.length && left.every((day, i) => day === right[i]);
};

type Note = { user_id: string; type: string; title: string; body: string; project_id: string | null; task_id: string | null; actor_id: string | null };

/** A notification that fails to save must never block the change itself. */
export async function notify(admin: SupabaseClient, rows: Note[]) {
  if (!rows.length) return;
  const { error } = await admin.from("notifications").insert(rows);
  if (error) console.error("Could not save notification", error.message);
}

const shortDate = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "no date");

type Gate =
  | { kind: "allowed" }
  | { kind: "unchanged" }
  | { kind: "forbidden"; message: string }
  | { kind: "needs_reason"; message: string }
  | { kind: "already_pending"; message: string }
  | { kind: "requested"; message: string };

/**
 * Decide what happens when someone submits new dates for a task.
 * A person who may not change dates gets a request created in place of the change, once they give a reason.
 */
export async function gateDueDateChange(admin: SupabaseClient, userId: string, taskId: string, proposed: string[], reason: string | null): Promise<Gate> {
  if (await mayChangeDueDates(admin, userId)) return { kind: "allowed" };

  const current = await currentWorkingDates(admin, taskId);
  // A task that was never given dates can still be given its first ones.
  if (!current.length) return { kind: "allowed" };
  if (sameDates(current, proposed)) return { kind: "unchanged" };

  const allowed = await admin.rpc("can_manage_task_schedule", { p_task_id: taskId, p_actor_id: userId });
  if (allowed.error || allowed.data !== true) return { kind: "forbidden", message: "You don't have permission to ask for a date change on this task." };

  const text = (reason ?? "").trim();
  if (text.length < MIN_REASON_LENGTH) {
    return { kind: "needs_reason", message: "Due dates can only be changed by the CEO. Write why you need the new dates and save again to send the request." };
  }

  const { data: task } = await admin.from("tasks").select("title, project_id, end_date").eq("id", taskId).maybeSingle();
  if (!task) return { kind: "forbidden", message: "Task not found." };
  const sorted = [...new Set(proposed)].sort();

  const inserted = await admin.from("task_due_date_requests").insert({
    task_id: taskId,
    project_id: task.project_id,
    requested_by: userId,
    current_dates: current,
    proposed_dates: sorted,
    current_end: current[current.length - 1],
    proposed_end: sorted[sorted.length - 1],
    reason: text,
  });
  if (inserted.error) {
    if (inserted.error.code === "23505") return { kind: "already_pending", message: "A date request for this task is already waiting for the CEO." };
    throw new Error(inserted.error.message);
  }

  const { data: who } = await admin.from("users").select("name").eq("id", userId).maybeSingle();
  const name = (who as { name: string | null } | null)?.name?.trim() || "Someone";
  const ceos = await fmcCeos(admin);
  await notify(admin, ceos.map((ceo) => ({
    user_id: ceo.id,
    type: "date_request",
    title: `${name} asked to change a due date`,
    body: `${task.title ?? "A task"}: ${shortDate(current[current.length - 1])} to ${shortDate(sorted[sorted.length - 1])}. Reason: ${text}`,
    project_id: task.project_id,
    task_id: taskId,
    actor_id: userId,
  })));
  return { kind: "requested", message: "Sent to the CEO. The due date stays the same until they approve it." };
}

/** Tell the CEO when someone else, such as a super admin, changed a task's dates directly. */
export async function announceDateChange(admin: SupabaseClient, actorId: string, taskId: string, before: string[], after: string[]) {
  if (sameDates(before, after) || !before.length) return;
  const ceos = (await fmcCeos(admin)).filter((ceo) => ceo.id !== actorId);
  if (!ceos.length) return;
  const [{ data: task }, { data: who }] = await Promise.all([
    admin.from("tasks").select("title, project_id").eq("id", taskId).maybeSingle(),
    admin.from("users").select("name").eq("id", actorId).maybeSingle(),
  ]);
  const name = (who as { name: string | null } | null)?.name?.trim() || "Someone";
  const last = (days: string[]) => [...days].sort().at(-1) ?? null;
  await notify(admin, ceos.map((ceo) => ({
    user_id: ceo.id,
    type: "date_changed",
    title: `${name} changed a due date`,
    body: `${(task as { title?: string } | null)?.title ?? "A task"}: ${shortDate(last(before))} to ${shortDate(last(after))}`,
    project_id: (task as { project_id?: string } | null)?.project_id ?? null,
    task_id: taskId,
    actor_id: actorId,
  })));
}

// ---- Listing and answering requests. The pages and the MCP server both use these. ----

export class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

type RequestRow = {
  id: string; task_id: string; project_id: string; requested_by: string; proposed_dates: string[]; current_end: string | null; proposed_end: string;
  reason: string; status: "pending" | "approved" | "rejected"; decided_by: string | null; decided_at: string | null; decision_note: string | null;
  review: string | null; reviewed_by: string | null; reviewed_at: string | null; created_at: string;
};

export async function listRequests(admin: SupabaseClient, userId: string, status: "pending" | "approved" | "rejected" | "all" = "all") {
  const canDecide = await mayChangeDueDates(admin, userId);
  let query = admin
    .from("task_due_date_requests")
    .select("id, task_id, project_id, requested_by, proposed_dates, current_end, proposed_end, reason, status, decided_by, decided_at, decision_note, review, reviewed_by, reviewed_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (!canDecide) query = query.eq("requested_by", userId);
  if (status !== "all") query = query.eq("status", status);
  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as RequestRow[];
  const userIds = [...new Set(rows.flatMap((r) => [r.requested_by, r.decided_by, r.reviewed_by]).filter((id): id is string => Boolean(id)))];
  const taskIds = [...new Set(rows.map((r) => r.task_id))];
  const projectIds = [...new Set(rows.map((r) => r.project_id))];
  const [users, tasks, projects] = await Promise.all([
    userIds.length ? admin.from("users").select("id, name").in("id", userIds) : { data: [] },
    taskIds.length ? admin.from("tasks").select("id, title").in("id", taskIds) : { data: [] },
    projectIds.length ? admin.from("projects").select("id, name").in("id", projectIds) : { data: [] },
  ]);
  const name = new Map(((users.data ?? []) as { id: string; name: string | null }[]).map((u) => [u.id, u.name?.trim() || "Unnamed"]));
  const title = new Map(((tasks.data ?? []) as { id: string; title: string | null }[]).map((t) => [t.id, t.title ?? "Untitled"]));
  const project = new Map(((projects.data ?? []) as { id: string; name: string }[]).map((p) => [p.id, p.name]));

  return {
    canDecide,
    requests: rows.map((r) => ({
      id: r.id, taskId: r.task_id, projectId: r.project_id, task: title.get(r.task_id) ?? "Untitled", project: project.get(r.project_id) ?? "",
      requestedBy: name.get(r.requested_by) ?? "Unnamed", currentEnd: r.current_end, proposedEnd: r.proposed_end, reason: r.reason,
      status: r.status, decidedBy: r.decided_by ? name.get(r.decided_by) ?? null : null, decidedAt: r.decided_at, note: r.decision_note,
      review: r.review, reviewedBy: r.reviewed_by ? name.get(r.reviewed_by) ?? null : null, reviewedAt: r.reviewed_at, createdAt: r.created_at,
    })),
  };
}

/**
 * The CEO (or a super admin) approves or rejects a request, and can leave a review for the person who asked.
 * A review can be added on its own, including after the request was answered.
 */
export async function answerRequest(
  admin: SupabaseClient,
  userId: string,
  requestId: string,
  input: { decision?: "approve" | "reject"; note?: string; review?: string },
) {
  if (!(await mayChangeDueDates(admin, userId))) throw new RequestError("Only the CEO can answer a date request.", 403);
  const review = typeof input.review === "string" ? input.review.trim().slice(0, 1000) : "";
  const note = typeof input.note === "string" ? input.note.trim().slice(0, 500) : "";
  if (!input.decision && !review) throw new RequestError("Choose approve or reject, or write a review.", 400);

  const { data: request } = await admin.from("task_due_date_requests").select("*").eq("id", requestId).maybeSingle();
  if (!request) throw new RequestError("Request not found.", 404);
  if (input.decision && request.status !== "pending") throw new RequestError(`This request was already ${request.status}.`, 409);

  const [{ data: who }, { data: task }] = await Promise.all([
    admin.from("users").select("name").eq("id", userId).maybeSingle(),
    admin.from("tasks").select("title").eq("id", request.task_id).maybeSingle(),
  ]);
  const decider = (who as { name: string | null } | null)?.name?.trim() || "The CEO";
  const taskTitle = (task as { title: string | null } | null)?.title ?? "your task";
  const base = { user_id: request.requested_by, project_id: request.project_id as string, task_id: request.task_id as string, actor_id: userId };

  if (input.decision) {
    if (input.decision === "approve") {
      const applied = await admin.rpc("replace_task_working_dates_and_boundaries", {
        p_task_id: request.task_id,
        p_dates: request.proposed_dates,
        p_actor_id: userId,
        p_reason: `Approved date request: ${request.reason}`,
      });
      if (applied.error) throw new RequestError(`The dates could not be changed: ${applied.error.message}`, 409);
    }
    const status = input.decision === "approve" ? "approved" : "rejected";
    // The pending guard keeps two answers from landing at once.
    const saved = await admin
      .from("task_due_date_requests")
      .update({
        status, decided_by: userId, decided_at: new Date().toISOString(), decision_note: note || null,
        ...(review ? { review, reviewed_by: userId, reviewed_at: new Date().toISOString() } : {}),
      })
      .eq("id", requestId)
      .eq("status", "pending")
      .select("id");
    if (saved.error) throw new Error(saved.error.message);
    if (!saved.data?.length) throw new RequestError("This request was already answered.", 409);

    const extra = [note, review ? `Review: ${review}` : ""].filter(Boolean).join(" ");
    await notify(admin, [{
      ...base,
      type: input.decision === "approve" ? "date_approved" : "date_rejected",
      title: input.decision === "approve" ? `${decider} approved your date change` : `${decider} rejected your date change`,
      body: `${input.decision === "approve" ? `${taskTitle} is now due ${shortDate(request.proposed_end)}.` : `${taskTitle} stays due ${shortDate(request.current_end)}.`}${extra ? ` ${extra}` : ""}`,
    }]);
    return { status, reviewed: Boolean(review) };
  }

  const saved = await admin
    .from("task_due_date_requests")
    .update({ review, reviewed_by: userId, reviewed_at: new Date().toISOString() })
    .eq("id", requestId)
    .select("id");
  if (saved.error) throw new Error(saved.error.message);
  await notify(admin, [{ ...base, type: "date_review", title: `${decider} left you a review`, body: `${taskTitle}: ${review}` }]);
  return { status: request.status as string, reviewed: true };
}
