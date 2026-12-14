import { getAdminContext, json } from "@/lib/adminAuth";
import { hiddenUserIds } from "@/lib/hiddenUsers";

export const dynamic = "force-dynamic";

/** Any signed-in person needs this so their screens can leave hidden people out. */
export async function GET(req: Request) {
  const context = await getAdminContext(req);
  if (context instanceof Response) return context;
  try {
    return json({ ids: [...(await hiddenUserIds(context.adminClient))] });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not load hidden people." }, 500);
  }
}
