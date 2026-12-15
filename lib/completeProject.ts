import type { SupabaseClient } from "@supabase/supabase-js";

/** Completes a project (all its tasks become done) or reopens it. Returns an error message, or null when it worked. */
export async function setProjectCompleted(supabase: SupabaseClient, projectId: string, completed: boolean): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const response = await fetch(`/api/projects/${projectId}/complete`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}`, "Content-Type": "application/json" },
    body: JSON.stringify({ reopen: !completed }),
  });
  if (response.ok) return null;
  return (await response.json().catch(() => ({}))).error ?? "Couldn't update the project.";
}
