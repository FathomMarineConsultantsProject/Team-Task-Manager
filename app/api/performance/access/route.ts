import { json } from "@/lib/adminAuth";
import { requireSuperAdmin } from "@/lib/superAdmin";

export async function GET(req: Request) {
  const context = await requireSuperAdmin(req);
  return context instanceof Response ? context : json({ allowed: true });
}
