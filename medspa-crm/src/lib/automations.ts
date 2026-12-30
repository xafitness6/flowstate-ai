import { publicUrl } from "./env";
import { visitToken } from "./visitlink";
// "When this happens, text this." Messages are queued in the inbox; nothing is sent until a provider is connected.
import type { DB, Trigger } from "./types";
import { fmtDay, fmtTime } from "./time";

export function emit(db: DB, trigger: Trigger, ctx: { phone: string; name: string; locationId?: string; start?: string; key: string }) {
  const loc = db.locations.find((l) => l.id === ctx.locationId);
  const time = ctx.start && loc ? `${fmtDay(ctx.start, loc.timezone)} at ${fmtTime(ctx.start, loc.timezone)}` : "";
  for (const a of db.automations) {
    if (!a.enabled || a.trigger !== trigger) continue;
    const id = `msg_${a.id}_${ctx.key}`;
    if (db.messages.some((m) => m.id === id)) continue; // retries must not text twice
    a.runs++;
    db.messages.push({
      id, phone: ctx.phone, name: ctx.name, locationId: ctx.locationId, channel: "sms", direction: "out", status: "queued", auto: a.name,
      at: new Date().toISOString(),
      body: (trigger === "booking_created" && publicUrl() ? (m: string) => `${m} Manage: ${publicUrl()}/visit/${visitToken(ctx.key)}` : (m: string) => m)(a.message.replace("{first}", ctx.name.split(" ")[0]).replace("{location}", loc?.name ?? "our studio").replace("{time}", time)),
    });
  }
}
