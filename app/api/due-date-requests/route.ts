import { listRequests } from "@/lib/dueDateRequests";
import { getAuthenticatedUser, jsonNoStore } from "../tasks/reviewWorkflow";

/** The CEO (and super admins) see every request. Everyone else sees only their own. */
export async function GET(req: Request) {
  try {
    const { user, adminClient } = await getAuthenticatedUser(req);
    if (!user) return jsonNoStore({ error: "You must be signed in." }, 401);
    return jsonNoStore(await listRequests(adminClient, user.id));
  } catch (error) {
    return jsonNoStore({ error: error instanceof Error ? error.message : "Could not load the requests." }, 500);
  }
}
