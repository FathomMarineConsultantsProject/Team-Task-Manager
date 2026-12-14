// Server only. People who have left are marked `hidden` on their sign-in record.
// Nothing is deleted, so unhiding brings everything back.
import type { SupabaseClient } from "@supabase/supabase-js";

/** `admin` must use the service key. */
export async function hiddenUserIds(admin: SupabaseClient) {
  const ids = new Set<string>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    for (const user of data.users) if (user.app_metadata?.hidden === true) ids.add(user.id);
    if (data.users.length < 1000) return ids;
  }
}
