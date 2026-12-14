import { hiddenUserIds } from "@/lib/hiddenUsers";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { accessibleProjects, must, reply, requireProject, requireTask, type Context } from "./server";

/**
 * Everything the web app can do with projects and tasks, beyond the everyday
 * tools in server.ts. Each tool applies the same rule the screen applies, because
 * these tables have no database policies that would do it for us.
 *
 * Deliberately not offered: user accounts and passwords (/api/admin) and
 * permanently deleting a project.
 */

const ID = "[0-9a-fA-F-]{36}";

/** Server routes the app already protects; the person's own token is passed on. */
const ROUTES: [method: string, path: string][] = [
  ["GET", "projects/:id/columns"],
  ["POST", "projects/:id/columns"],
  ["PUT", "projects/:id/columns/reorder"],
  ["PATCH", "projects/:id/columns/:id"],
  ["DELETE", "projects/:id/columns/:id"],
  ["GET", "projects/:id/man-hours"],
  ["DELETE", "projects/:id/members/:id"],
  ["POST", "projects/:id/members/promote-lead"],
  ["GET", "projects/:id/reviewers"],
  ["POST", "projects/:id/reviewers"],
  ["DELETE", "projects/:id/reviewers/:id"],
  ["POST", "projects/:id/tasks"],
  ["PATCH", "projects/:id/working-hours"],
  ["PUT", "tasks/:id/assignees"],
  ["GET", "tasks/:id/checkpoints"],
  ["POST", "tasks/:id/checkpoints"],
  ["PATCH", "tasks/:id/checkpoints/:id"],
  ["DELETE", "tasks/:id/checkpoints/:id"],
  ["PATCH", "tasks/:id/column"],
  ["GET", "tasks/:id/review-approvals"],
  ["POST", "tasks/:id/review-approvals/mark-reviewed"],
  ["GET", "tasks/:id/workday-extensions"],
  ["PUT", "tasks/:id/workday-extensions"],
  ["DELETE", "tasks/:id/workday-extensions"],
  ["GET", "tasks/:id/working-dates"],
  ["PUT", "tasks/:id/working-dates"],
  ["PATCH", "tasks/:id/working-dates"],
];

const READ_HELP = `Read parts of a project or task. Paths (ids are UUIDs):
/api/projects/{projectId}/columns (board columns and their ids)
/api/projects/{projectId}/reviewers
/api/projects/{projectId}/man-hours (query: rangeStart, rangeEndExclusive, optional)
/api/tasks/{taskId}/checkpoints
/api/tasks/{taskId}/working-dates
/api/tasks/{taskId}/review-approvals
/api/tasks/{taskId}/workday-extensions (query: workDate)`;

const CHANGE_HELP = `Change a project's board, people or a task's schedule. Read first to get ids. Paths and JSON bodies:
POST /api/projects/{projectId}/columns {title, colorKey, trackManHours} colorKey: slate, blue, indigo, purple, pink, red, orange, amber, cyan, green
PATCH /api/projects/{projectId}/columns/{columnId} {title, colorKey, trackManHours}
DELETE /api/projects/{projectId}/columns/{columnId} {moveTasksToColumnId}
PUT /api/projects/{projectId}/columns/reorder {columnIds}
PATCH /api/projects/{projectId}/working-hours {startTime, endTime}
DELETE /api/projects/{projectId}/members/{userId}
POST /api/projects/{projectId}/members/promote-lead {userId}
POST /api/projects/{projectId}/reviewers {userId}
DELETE /api/projects/{projectId}/reviewers/{userId}
POST /api/projects/{projectId}/tasks {title, workingDates, description?, priority?, status?, columnId?, primaryAssigneeId?, additionalAssigneeIds?, checkpoints?: [{title}]} (full version of create_task)
PUT /api/tasks/{taskId}/assignees {primaryAssigneeId, additionalAssigneeIds}
PATCH /api/tasks/{taskId}/working-dates {title, description, workingDates, reason} (rename or reschedule; send all four, keeping values that should not change)
PATCH /api/tasks/{taskId}/column {columnId}
POST /api/tasks/{taskId}/checkpoints {title}
PATCH /api/tasks/{taskId}/checkpoints/{checkpointId} {title?, isCompleted?}
DELETE /api/tasks/{taskId}/checkpoints/{checkpointId}
POST /api/tasks/{taskId}/review-approvals/mark-reviewed {}
PUT /api/tasks/{taskId}/workday-extensions {workDate, extendedUntilLocalTime, reason}
DELETE /api/tasks/{taskId}/workday-extensions {workDate, reason}`;

async function rights(context: Context, projectId: string) {
  const project = await requireProject(context, projectId);
  const profile = must(await context.db.from("users").select("system_role").eq("id", context.user.id).single());
  const role = String(profile?.system_role ?? "").toLowerCase();
  const membership = must(
    await context.db.from("project_members").select("role").eq("project_id", projectId).eq("user_id", context.user.id).maybeSingle(),
  ) as { role: string | null } | null;

  const isOwner = project.owner_id === context.user.id;
  const isAdmin = role === "admin" || role === "super_admin";
  const isLead = String(membership?.role ?? "").toLowerCase() === "lead";
  return { isOwner, isAdmin, isSuperAdmin: role === "super_admin", isLead };
}

function allow(allowed: boolean, who: string) {
  if (!allowed) throw new Error(`Only ${who} can do this.`);
}

/** The task, plus what this person may do with it. */
async function taskRights(context: Context, taskId: string) {
  const task = await requireTask(context, taskId);
  const project = await rights(context, task.project_id);
  const extra = must(
    await context.db.from("task_assignees").select("user_id").eq("task_id", taskId).eq("user_id", context.user.id),
  ) as unknown[];
  const creator = must(await context.db.from("tasks").select("created_by").eq("id", taskId).single()) as { created_by: string | null };

  const isAssignee = task.assigned_to === context.user.id || extra.length > 0;
  const canDelete = project.isOwner || project.isAdmin || isAssignee;
  const canAttach = project.isOwner || project.isAdmin || project.isLead || isAssignee || creator.created_by === context.user.id;
  return { task, canDelete, canAttach };
}

/** Writes that match no row would otherwise look like they worked. */
function changed(result: { data: unknown[] | null; error: { message: string } | null }) {
  if (result.error) throw new Error(result.error.message);
  if (!result.data?.length) throw new Error("Nothing was changed. Check the id, and that you are allowed to change it.");
}

async function callApp(context: Context, method: string, path: string, body?: unknown, query?: Record<string, string>) {
  const route = ROUTES.find(([verb, pattern]) => verb === method && new RegExp(`^/api/${pattern.replaceAll(":id", ID)}$`).test(path));
  if (!route) throw new Error("That path and method are not available. See the tool description for the list.");

  const [, kind, id] = path.split("/").slice(1);
  if (kind === "projects") await requireProject(context, id);
  else await requireTask(context, id);

  const url = new URL(path, context.origin);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${context.token}`, "Content-Type": "application/json" },
    body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok) throw new Error(data?.error ?? `The app refused this (${response.status}).`);
  return reply(data ?? { ok: true });
}

export function registerManageTools(server: McpServer, context: Context) {
  const read = { readOnlyHint: true };
  const write = { readOnlyHint: false, destructiveHint: false };
  // AI clients ask the person before running these.
  const destroy = { readOnlyHint: false, destructiveHint: true };

  server.registerTool(
    "list_people",
    { description: "List people in the company, with their user ids. Use this to find someone to add to a project.", inputSchema: {}, annotations: read },
    async () => {
      const hidden = await hiddenUserIds(context.db).catch(() => new Set<string>());
      const people = must(await context.db.from("users").select("id, name, job_role").order("name")) as { id: string }[];
      return reply(people.filter((person) => !hidden.has(person.id)));
    },
  );

  server.registerTool(
    "create_project",
    {
      description: "Create a new project owned by you. Check list_projects first so you don't make a duplicate.",
      inputSchema: {
        name: z.string().trim().min(1).max(200),
        description: z.string().trim().max(4000).optional(),
        start_date: z.iso.date().optional(),
        end_date: z.iso.date().optional(),
      },
      annotations: write,
    },
    async ({ name, description, start_date, end_date }) => {
      if (start_date && end_date && end_date < start_date) throw new Error("End date cannot be earlier than start date.");
      const project = must(
        await context.db
          .from("projects")
          .insert({ name, description: description || null, owner_id: context.user.id, start_date: start_date ?? null, end_date: end_date ?? null })
          .select("id")
          .single(),
      ) as { id: string };
      must(await context.db.from("project_members").insert({ project_id: project.id, user_id: context.user.id, role: "creator" }));
      return reply({ created: true, id: project.id, name });
    },
  );

  server.registerTool(
    "update_project",
    {
      description: "Rename a project, change its description or dates, or mark it completed (completed projects move to the backlog).",
      inputSchema: {
        project_id: z.uuid(),
        name: z.string().trim().min(1).max(200).optional(),
        description: z.string().trim().max(4000).optional(),
        start_date: z.iso.date().optional(),
        end_date: z.iso.date().optional(),
        completed: z.boolean().optional(),
      },
      annotations: write,
    },
    async ({ project_id, completed, ...fields }) => {
      const me = await rights(context, project_id);
      allow(me.isOwner || me.isAdmin, "the project owner or an admin");
      const updates = { ...fields, ...(completed === undefined ? {} : { is_completed: completed }) };
      if (Object.keys(updates).length === 0) throw new Error("Nothing to change.");
      changed(await context.db.from("projects").update(updates).eq("id", project_id).select("id"));
      return reply({ updated: true });
    },
  );

  server.registerTool(
    "archive_project",
    {
      description: "Archive a project so it disappears from the lists. Its tasks are kept. Only use when the person asks for it.",
      inputSchema: { project_id: z.uuid() },
      annotations: destroy,
    },
    async ({ project_id }) => {
      const me = await rights(context, project_id);
      allow(me.isOwner || me.isSuperAdmin, "the project owner or a super admin");
      changed(await context.db.from("projects").update({ is_active: false }).eq("id", project_id).select("id"));
      return reply({ archived: true });
    },
  );

  server.registerTool(
    "add_project_members",
    {
      description: "Add people to a project. Get their ids from list_people.",
      inputSchema: { project_id: z.uuid(), user_ids: z.array(z.uuid()).min(1).max(50) },
      annotations: write,
    },
    async ({ project_id, user_ids }) => {
      const me = await rights(context, project_id);
      allow(me.isOwner || me.isLead || me.isAdmin, "the project owner, a project lead or an admin");
      const existing = must(await context.db.from("project_members").select("user_id").eq("project_id", project_id)) as { user_id: string }[];
      const already = new Set(existing.map((row) => row.user_id));
      const added = [...new Set(user_ids)].filter((id) => !already.has(id));
      if (added.length) {
        must(await context.db.from("project_members").insert(added.map((user_id) => ({ project_id, user_id, role: "member" }))));
      }
      return reply({ added: added.length, alreadyMembers: user_ids.length - added.length });
    },
  );

  server.registerTool(
    "delete_task",
    {
      description: "Permanently delete a task. It cannot be undone, so only use when the person names the task and asks to delete it.",
      inputSchema: { task_id: z.uuid() },
      annotations: destroy,
    },
    async ({ task_id }) => {
      const { task, canDelete } = await taskRights(context, task_id);
      allow(canDelete, "the project owner, an admin or someone assigned to the task");
      changed(await context.db.from("tasks").delete().eq("id", task_id).eq("project_id", task.project_id).select("id"));
      return reply({ deleted: true, task: task.title });
    },
  );

  server.registerTool(
    "edit_my_update",
    {
      description: "Edit or delete a progress update you posted. Leave content out to delete it.",
      inputSchema: { update_id: z.uuid(), content: z.string().trim().min(1).max(4000).optional() },
      annotations: destroy,
    },
    async ({ update_id, content }) => {
      const table = context.db.from("task_updates");
      const query = content ? table.update({ content }) : table.delete();
      changed(await query.eq("id", update_id).eq("user_id", context.user.id).select("id"));
      return reply(content ? { edited: true } : { deleted: true });
    },
  );

  server.registerTool(
    "save_task_link",
    {
      description: "Add a link to a task, or change one by passing link_id (ids come from get_task).",
      inputSchema: { task_id: z.uuid(), link_id: z.uuid().optional(), url: z.url({ protocol: /^https?$/ }), label: z.string().trim().max(200).optional() },
      annotations: write,
    },
    async ({ task_id, link_id, url, label }) => {
      const { task, canAttach } = await taskRights(context, task_id);
      allow(canAttach, "the project owner or lead, an admin, the task's creator or someone assigned to it");
      const table = context.db.from("task_links");
      if (link_id) {
        changed(await table.update({ url, label: label || null }).eq("id", link_id).eq("task_id", task_id).select("id"));
      } else {
        const last = must(
          await context.db.from("task_links").select("sort_order").eq("task_id", task_id).order("sort_order", { ascending: false }).limit(1),
        ) as { sort_order: number }[];
        must(
          await table.insert({
            task_id,
            project_id: task.project_id,
            url,
            label: label || null,
            sort_order: (last[0]?.sort_order ?? -1) + 1,
            created_by: context.user.id,
          }),
        );
      }
      return reply({ saved: true });
    },
  );

  server.registerTool(
    "save_pending_input",
    {
      description: "Add something a task is waiting on, or change one by passing input_id (ids come from get_task). Set resolved when it arrives.",
      inputSchema: {
        task_id: z.uuid(),
        input_id: z.uuid().optional(),
        title: z.string().trim().min(1).max(240).optional(),
        details: z.string().trim().max(4000).optional(),
        due_at: z.iso.date().optional(),
        resolved: z.boolean().optional(),
      },
      annotations: write,
    },
    async ({ task_id, input_id, resolved, ...fields }) => {
      const { task, canAttach } = await taskRights(context, task_id);
      allow(canAttach, "the project owner or lead, an admin, the task's creator or someone assigned to it");
      const state =
        resolved === undefined
          ? {}
          : {
              status: resolved ? "resolved" : "pending",
              resolved_by: resolved ? context.user.id : null,
              resolved_at: resolved ? new Date().toISOString() : null,
            };
      if (input_id) {
        changed(await context.db.from("task_dependencies").update({ ...fields, ...state }).eq("id", input_id).eq("task_id", task_id).select("id"));
      } else {
        if (!fields.title) throw new Error("A title is required.");
        must(
          await context.db
            .from("task_dependencies")
            .insert({ ...fields, task_id, project_id: task.project_id, status: "pending", created_by: context.user.id, ...state }),
        );
      }
      return reply({ saved: true });
    },
  );

  server.registerTool(
    "remove_from_task",
    {
      description: "Delete a link or a pending input from a task.",
      inputSchema: { task_id: z.uuid(), kind: z.enum(["link", "pending_input"]), id: z.uuid() },
      annotations: destroy,
    },
    async ({ task_id, kind, id }) => {
      const { canAttach } = await taskRights(context, task_id);
      allow(canAttach, "the project owner or lead, an admin, the task's creator or someone assigned to it");
      const table = kind === "link" ? "task_links" : "task_dependencies";
      changed(await context.db.from(table).delete().eq("id", id).eq("task_id", task_id).select("id"));
      return reply({ deleted: true });
    },
  );

  server.registerTool(
    "app_read",
    {
      description: READ_HELP,
      inputSchema: { path: z.string().max(200), query: z.record(z.string(), z.string().max(100)).optional() },
      annotations: read,
    },
    async ({ path, query }) => callApp(context, "GET", path, undefined, query),
  );

  server.registerTool(
    "app_change",
    {
      description: CHANGE_HELP,
      inputSchema: {
        method: z.enum(["POST", "PUT", "PATCH", "DELETE"]),
        path: z.string().max(200),
        body: z.record(z.string(), z.unknown()).optional(),
      },
      annotations: destroy,
    },
    async ({ method, path, body }) => callApp(context, method, path, body),
  );

  server.registerTool(
    "list_archived_or_completed_projects",
    {
      description: "List your completed projects (the backlog) so you can reopen one with update_project.",
      inputSchema: {},
      annotations: read,
    },
    async () => {
      const mine = new Set((await accessibleProjects(context)).map((project) => project.id));
      const done = must(await context.db.from("projects").select("id, name").eq("is_completed", true).order("name")) as {
        id: string;
        name: string;
      }[];
      return reply(done.filter((project) => mine.has(project.id)));
    },
  );
}
