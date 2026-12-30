import { answerRequest, RequestError } from "@/lib/dueDateRequests";
import { getAuthenticatedUser, jsonNoStore } from "../../tasks/reviewWorkflow";

type RouteContext = { params: Promise<{ requestId: string }> };
type Body = { decision?: string; note?: string; review?: string };

/** The CEO approves or rejects (approving moves the dates at once), and can leave a review for the person who asked. */
export async function PATCH(req: Request, { params }: RouteContext) {
  try {
    const { requestId } = await params;
    const body = (await req.json().catch(() => ({}))) as Body;
    if (body.decision !== undefined && body.decision !== "approve" && body.decision !== "reject") return jsonNoStore({ error: "Choose approve or reject." }, 400);

    const { user, adminClient } = await getAuthenticatedUser(req);
    if (!user) return jsonNoStore({ error: "You must be signed in." }, 401);
    const result = await answerRequest(adminClient, user.id, requestId, { decision: body.decision, note: body.note, review: body.review });
    return jsonNoStore({ ok: true, ...result });
  } catch (error) {
    if (error instanceof RequestError) return jsonNoStore({ error: error.message }, error.status);
    return jsonNoStore({ error: error instanceof Error ? error.message : "Could not save the answer." }, 500);
  }
}
