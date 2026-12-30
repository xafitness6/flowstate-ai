import { authorized, runTool } from "@/lib/voice";

// Plain HTTP: POST /api/voice/tools/<tool name> with the arguments as JSON.
export async function POST(req: Request, ctx: { params: Promise<{ tool: string }> }) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const args = await req.json().catch(() => null);
  if (!args || typeof args !== "object") return Response.json({ error: "body must be a JSON object" }, { status: 400 });
  return Response.json(await runTool((await ctx.params).tool, args));
}
