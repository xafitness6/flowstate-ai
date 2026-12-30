import { authorized, TOOLS } from "@/lib/voice";

// Function definitions to paste into your voice platform.
export async function GET(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const origin = new URL(req.url).origin;
  return Response.json({
    vapiServerUrl: `${origin}/api/voice/vapi`,
    retellUrl: `${origin}/api/voice/retell`,
    tools: TOOLS.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: { type: "object", properties: t.params, required: t.required } },
      httpUrl: `${origin}/api/voice/tools/${t.name}`,
    })),
  });
}
