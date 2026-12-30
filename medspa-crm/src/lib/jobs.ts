// Time-based work, run by the Cloudflare cron trigger (or any scheduler) through /api/jobs/run.
import { mutate, readDB } from "./store";
import { emit } from "./automations";
import { deliver } from "./delivery";
import { syncSheet } from "./sheets";
import type { DB } from "./types";

function remindersDue(db: DB, now: number) {
  if (!db.automations.some((a) => a.enabled && a.trigger === "appointment_reminder")) return [];
  const sent = new Set(db.messages.map((m) => m.id));
  const clients = new Map(db.clients.map((c) => [c.id, c]));
  return db.appointments.flatMap((a) => {
    const start = Date.parse(a.start), client = clients.get(a.clientId);
    if ((a.status !== "booked" && a.status !== "confirmed") || start < now || start > now + 24 * 3600_000 || !client?.smsConsent) return [];
    // The start time is part of the key, so a rescheduled visit gets a fresh reminder.
    const key = `${a.id}_${start}`;
    const already = db.automations.some((x) => x.trigger === "appointment_reminder" && sent.has(`msg_${x.id}_${key}`));
    return already ? [] : [{ phone: client.phone, name: client.name, locationId: a.locationId, start: a.start, key }];
  });
}

export async function runJobs() {
  const now = Date.now();
  let reminders = 0;
  if (remindersDue(await readDB(), now).length)
    reminders = await mutate((db) => {
      const list = remindersDue(db, now).slice(0, 200);
      for (const ctx of list) emit(db, "appointment_reminder", ctx);
      db.lastJobRun = new Date(now).toISOString();
      return list.length;
    });
  return { reminders, ...(await deliver()), sheet: await syncSheet() };
}
