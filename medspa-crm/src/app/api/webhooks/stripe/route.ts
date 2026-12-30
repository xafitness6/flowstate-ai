import { createHmac, timingSafeEqual } from "node:crypto";
import { stripe } from "@/lib/env";
import { mutate } from "@/lib/store";

/** Header: "t=<seconds>,v1=<hmac-sha256(t.rawBody)>[,v1=...]" */
function signed(raw: string, header: string, secret: string) {
  const parts = header.split(",").map((p) => p.split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const good = Buffer.from(createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex"));
  return parts.some(([k, v]) => k === "v1" && v?.length === good.length && timingSafeEqual(Buffer.from(v), good));
}

export async function POST(req: Request) {
  const cfg = stripe();
  if (!cfg) return new Response("not configured", { status: 404 });
  const raw = await req.text();
  if (!signed(raw, req.headers.get("stripe-signature") ?? "", cfg.webhookSecret)) return new Response("bad signature", { status: 400 });
  const event = JSON.parse(raw);
  const session = event.data?.object;
  if (event.type === "checkout.session.completed" && session?.payment_status === "paid") {
    await mutate((db) => {
      db.webhookIds ??= [];
      if (db.webhookIds.includes(event.id)) return; // Stripe retries
      const appt = db.appointments.find((a) => a.id === session.metadata?.appointment_id);
      if (appt) appt.deposit = { amount: (session.amount_total ?? 0) / 100, status: "paid" };
      db.webhookIds = [...db.webhookIds, event.id].slice(-500);
    });
  }
  return Response.json({ received: true });
}
