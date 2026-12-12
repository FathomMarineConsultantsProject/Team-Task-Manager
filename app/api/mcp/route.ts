import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticate, buildServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const context = await authenticate(req);
  if (!context) {
    // Tells the AI client where to send the person to sign in.
    const metadata = new URL("/.well-known/oauth-protected-resource", req.url);
    return Response.json(
      { error: "Sign in to use Team Task Manager." },
      { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${metadata}"` } },
    );
  }

  // Stateless: a fresh server per request, so it works on serverless hosting.
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await buildServer(context).connect(transport);
  return transport.handleRequest(req);
}

const notAllowed = () => new Response(null, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
