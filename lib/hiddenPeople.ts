// Browser side of hidden people: screens drop them, and tasks only they worked on.
import { supabase } from "@/lib/supabaseClient";

let kept: { at: number; ids: Promise<Set<string>> } | null = null;

export function getHiddenIds(): Promise<Set<string>> {
  if (kept && Date.now() - kept.at < 60_000) return kept.ids;
  const ids = (async () => {
    const { data } = await supabase.auth.getSession();
    const response = await fetch("/api/users/hidden", {
      headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` },
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`hidden people: ${response.status}`);
    return new Set(((await response.json()) as { ids: string[] }).ids);
  })().catch((error) => {
    // A screen should still load if this one request fails.
    console.error(error);
    kept = null;
    return new Set<string>();
  });
  kept = { at: Date.now(), ids };
  return ids;
}

export const clearHiddenIds = () => {
  kept = null;
};

/** A task is hidden when it has assignees and every one of them is hidden. */
export function isHiddenTask(hidden: Set<string>, assigneeIds: (string | null | undefined)[]) {
  const ids = assigneeIds.filter((id): id is string => Boolean(id));
  return ids.length > 0 && ids.every((id) => hidden.has(id));
}
