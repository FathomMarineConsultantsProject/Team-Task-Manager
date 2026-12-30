import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { answerRequest, listRequests, mayChangeDueDates } from "@/lib/dueDateRequests";
import { reply, type Context } from "./server";

/** Due date requests. The CEO and super admins see and answer all of them. Everyone else sees only their own. */
export function registerDateRequestTools(server: McpServer, context: Context) {
  server.registerTool(
    "list_date_requests",
    {
      description:
        "Due date change requests. After a task has its dates, only the CEO can change them, so everyone else sends a request with a reason. The CEO and super admins see every request (waiting by default), with who asked, the task, the old and new due date, the reason, and any review. Anyone else sees only their own requests. Use it for questions like are there any date requests, who wants more time, or did the CEO answer my request.",
      inputSchema: {
        status: z.enum(["pending", "approved", "rejected", "all"]).default("pending"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ status }) => {
      const { canDecide, requests } = await listRequests(context.admin, context.user.id, status);
      return reply({
        canAnswer: canDecide,
        count: requests.length,
        requests: requests.map((r) => ({
          id: r.id, task: r.task, project: r.project, askedBy: r.requestedBy, from: r.currentEnd, to: r.proposedEnd, reason: r.reason,
          status: r.status, answeredBy: r.decidedBy, note: r.note, review: r.review, reviewedBy: r.reviewedBy, asked: r.createdAt,
        })),
      });
    },
  );

  server.registerTool(
    "answer_date_request",
    {
      description:
        "CEO and super admins only. Approve or reject a due date request. Approving changes the task's dates straight away, and the person is notified either way. Add a note and, if wanted, a review of their request. Ask the person which request and whether to approve or reject before calling this, and do not guess.",
      inputSchema: {
        request_id: z.string().uuid().describe("The id from list_date_requests."),
        decision: z.enum(["approve", "reject"]),
        note: z.string().max(500).optional().describe("A short note the person sees with the answer."),
        review: z.string().max(1000).optional().describe("A review of the request, shown to the person."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ request_id, decision, note, review }) => {
      const result = await answerRequest(context.admin, context.user.id, request_id, { decision, note, review });
      return reply({ answered: true, ...result });
    },
  );

  server.registerTool(
    "review_date_request",
    {
      description:
        "CEO and super admins only. Leave a review for the person who sent a due date request, without approving or rejecting it. It works on waiting and answered requests, and the person is notified. Writing again replaces the earlier review.",
      inputSchema: {
        request_id: z.string().uuid().describe("The id from list_date_requests."),
        review: z.string().min(1).max(1000),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    async ({ request_id, review }) => {
      if (!(await mayChangeDueDates(context.admin, context.user.id))) throw new Error("Only the CEO can review a date request.");
      const result = await answerRequest(context.admin, context.user.id, request_id, { review });
      return reply({ ...result });
    },
  );
}
