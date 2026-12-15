import { getAuthenticatedUser, json } from "../../../tasks/reviewWorkflow";

type RouteContext = { params: Promise<{ projectId: string }> };

/** Marks a project complete (every task done, project archived), or reopens it. Owner or admin only. */
export async function POST(req: Request, { params }: RouteContext) {
  try {
    const { projectId } = await params;
    const body = (await req.json().catch(() => ({}))) as { reopen?: boolean };
    const { user, adminClient } = await getAuthenticatedUser(req);
    if (!user) return json({ error: "You must be signed in." }, 401);

    if (body.reopen) {
      const [{ data: project }, { data: profile }] = await Promise.all([
        adminClient.from("projects").select("owner_id").eq("id", projectId).maybeSingle(),
        adminClient.from("users").select("system_role").eq("id", user.id).maybeSingle(),
      ]);
      if (!project) return json({ error: "Project not found." }, 404);
      const admin = ["admin", "super_admin"].includes(String(profile?.system_role ?? "").toLowerCase());
      if (project.owner_id !== user.id && !admin) return json({ error: "Only the project owner or an admin can reopen a project." }, 403);
      const { error } = await adminClient.from("projects").update({ is_completed: false }).eq("id", projectId);
      return error ? json({ error: error.message }, 500) : json({ ok: true });
    }

    const { data, error } = await adminClient.rpc("complete_project", { p_project_id: projectId, p_actor_id: user.id });
    if (error) return json({ error: error.message }, error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 500);
    return json(data);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Couldn't update the project." }, 500);
  }
}
