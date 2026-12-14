import type { SupabaseClient } from "@supabase/supabase-js";
import { getAdminContext, json, type AdminContext } from "@/lib/adminAuth";

/** Server only. The super admin list lives in `super_admins`; until that table exists, the job title plus admin access decides. */
export async function requireSuperAdmin(req: Request): Promise<AdminContext | Response> {
  const context = await getAdminContext(req);
  if (context instanceof Response) return context;
  try {
    return (await isSuperAdmin(context.adminClient, context.user.id)) ? context : json({ error: "Super admin access is required." }, 403);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not check access." }, 500);
  }
}

/** `admin` must use the service key: nobody else can read the list. */
export async function isSuperAdmin(admin: SupabaseClient, userId: string) {
  const listed = await admin.from("super_admins").select("user_id").eq("user_id", userId).maybeSingle();
  if (!listed.error) return Boolean(listed.data);
  if (!["42P01", "PGRST205"].includes(listed.error.code)) throw new Error(listed.error.message);

  const { data } = await admin.from("users").select("job_role, system_role").eq("id", userId).maybeSingle();
  const titled = String(data?.job_role ?? "").trim().toLowerCase() === "super admin";
  return titled && ["admin", "super_admin"].includes(String(data?.system_role ?? "").toLowerCase());
}
