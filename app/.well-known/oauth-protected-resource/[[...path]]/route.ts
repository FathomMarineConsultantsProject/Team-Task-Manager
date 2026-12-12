export const dynamic = "force-dynamic";

const headers = { "Access-Control-Allow-Origin": "*" };

export function GET(req: Request) {
  return Response.json(
    {
      resource: new URL("/api/mcp", req.url).toString(),
      authorization_servers: [`${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "")}/auth/v1`],
      bearer_methods_supported: ["header"],
    },
    { headers },
  );
}
