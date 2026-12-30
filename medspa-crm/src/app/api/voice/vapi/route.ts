import { authorized, logCall, runTool } from "@/lib/voice";

// Vapi "Server URL": handles tool-calls and end-of-call-report messages.
export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const msg = (await req.json().catch(() => null))?.message;
  if (!msg?.type) return Response.json({ error: "not a Vapi message" }, { status: 400 });

  if (msg.type === "tool-calls") {
    const results = [];
    for (const call of msg.toolCallList ?? []) {
      const name: string = call.function?.name ?? call.name;
      const raw = call.function?.arguments ?? call.arguments ?? {};
      let args = raw;
      if (typeof raw === "string") try { args = JSON.parse(raw); } catch { args = {}; }
      results.push({ name, toolCallId: call.id, result: JSON.stringify(await runTool(name, args)) });
    }
    return Response.json({ results });
  }

  if (msg.type === "end-of-call-report") {
    await logCall({
      externalId: msg.call?.id ?? "",
      phone: msg.customer?.number ?? msg.call?.customer?.number ?? "",
      startedAt: msg.startedAt,
      durationSec: msg.durationSeconds ?? (Date.parse(msg.endedAt) - Date.parse(msg.startedAt)) / 1000,
      summary: msg.analysis?.summary ?? msg.summary ?? "",
      transcript: msg.artifact?.transcript ?? msg.transcript,
      recordingUrl: msg.artifact?.recordingUrl ?? msg.recordingUrl,
      disposition: msg.analysis?.structuredData?.disposition,
    });
  }
  return Response.json({});
}
