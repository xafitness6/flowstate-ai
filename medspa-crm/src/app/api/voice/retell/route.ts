import { createHmac, timingSafeEqual } from "node:crypto";
import { authorized, logCall, runTool } from "@/lib/voice";

// Retell signature header: "v=<ms>,d=<hmac-sha256(rawBody + ms, apiKey)>"
function signed(raw: string, header: string | null) {
  const key = process.env.RETELL_API_KEY;
  const m = /^v=(\d+),d=([0-9a-f]{64})$/i.exec(header ?? "");
  if (!key || !m || Math.abs(Date.now() - Number(m[1])) > 5 * 60_000) return false;
  return timingSafeEqual(Buffer.from(m[2], "hex"), createHmac("sha256", key).update(raw + m[1]).digest());
}

// One URL for both Retell custom functions and the call webhook.
export async function POST(req: Request) {
  const raw = await req.text();
  if (!signed(raw, req.headers.get("x-retell-signature")) && !authorized(req))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }

  if (body.event) {
    const c = body.call ?? {};
    if (body.event === "call_ended" || body.event === "call_analyzed") {
      await logCall({
        externalId: c.call_id ?? "",
        phone: (c.direction === "outbound" ? c.to_number : c.from_number) ?? "",
        startedAt: c.start_timestamp ? new Date(c.start_timestamp).toISOString() : undefined,
        durationSec: (c.duration_ms ?? c.end_timestamp - c.start_timestamp) / 1000,
        summary: c.call_analysis?.call_summary ?? "",
        transcript: c.transcript,
        recordingUrl: c.recording_url,
      });
    }
    return Response.json({});
  }
  if (typeof body.name === "string") return Response.json(await runTool(body.name, body.args ?? {}));
  return Response.json({ error: "unrecognized payload" }, { status: 400 });
}
