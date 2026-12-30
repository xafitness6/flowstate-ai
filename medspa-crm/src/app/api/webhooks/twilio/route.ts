import { createHmac, timingSafeEqual } from "node:crypto";
import { publicUrl, twilio } from "@/lib/env";
import { mutate, newId } from "@/lib/store";
import { digits } from "@/lib/format";

const reply = () => new Response("<Response/>", { headers: { "content-type": "text/xml" } });

/** Inbound texts. Twilio signs the public URL plus the sorted form fields with the auth token. */
export async function POST(req: Request) {
  const cfg = twilio();
  if (!cfg) return new Response("not configured", { status: 404 });
  const params = new URLSearchParams(await req.text());
  const url = new URL(req.url);
  const signedUrl = publicUrl() ? publicUrl() + url.pathname + url.search : req.url;
  const payload = signedUrl + [...params.keys()].sort().map((k) => k + params.get(k)).join("");
  const good = Buffer.from(createHmac("sha1", cfg.token).update(payload).digest("base64"));
  const given = Buffer.from(req.headers.get("x-twilio-signature") ?? "");
  if (given.length !== good.length || !timingSafeEqual(given, good)) return new Response("bad signature", { status: 403 });

  const from = params.get("From") ?? "", body = (params.get("Body") ?? "").slice(0, 1600), sid = params.get("MessageSid") ?? "";
  if (!from || !sid) return new Response("missing fields", { status: 400 });
  await mutate((db) => {
    if (db.messages.some((m) => m.providerId === sid)) return; // Twilio retries
    const ten = digits(from);
    const matches = db.clients.filter((c) => digits(c.phone) === ten);
    const word = body.trim().toUpperCase();
    if (/^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT)$/.test(word)) for (const c of matches) c.smsConsent = false;
    if (/^(START|UNSTOP)$/.test(word)) for (const c of matches) c.smsConsent = true;
    const client = matches[0];
    db.messages.push({ id: newId("msg"), providerId: sid, phone: client?.phone ?? from, name: client?.name ?? from, locationId: client?.locationId,
      channel: "sms", direction: "in", status: "received", unread: true, body, at: new Date().toISOString() });
  });
  return reply();
}
