"use server";
// Public online booking. No sign-in, so it reveals nothing and is rate limited.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { mutate } from "@/lib/store";
import { book, BookingError } from "@/lib/booking";
import { emit } from "@/lib/automations";
import { newClient } from "@/lib/voice";
import { digits } from "@/lib/format";
import { fmtDay, fmtTime } from "@/lib/time";

const hits = new Map<string, number[]>();

export async function bookOnline(form: FormData) {
  const f = (k: string) => String(form.get(k) ?? "").trim().slice(0, 200);
  const back = `/book?loc=${encodeURIComponent(f("locationId"))}&service=${encodeURIComponent(f("serviceId"))}&date=${encodeURIComponent(f("date"))}`;
  const fail = (m: string): never => redirect(`${back}&error=${encodeURIComponent(m)}`);

  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-forwarded-for") ?? "local";
  const recent = (hits.get(ip) ?? []).filter((t) => t > Date.now() - 3600_000);
  if (recent.length >= 5) fail("Too many requests. Please call us instead.");
  hits.set(ip, [...recent, Date.now()]);

  if (f("company")) redirect("/book?done=Thank+you"); // hidden field only bots fill in
  const name = f("name"), ten = digits(f("phone"));
  if (!name || ten.length !== 10) fail("Enter your name and a 10 digit phone number.");
  const phone = `+1${ten}`;

  let done = "";
  try {
    done = await mutate((db) => {
      let client = db.clients.find((c) => digits(c.phone) === ten && c.name.toLowerCase() === name.toLowerCase());
      const isNew = !client;
      client ??= { ...newClient(name, phone, f("locationId")), source: "Online booking", email: f("email"), smsConsent: form.has("consent") };
      const mine = db.appointments.filter((a) => a.clientId === client!.id && a.status === "booked" && Date.parse(a.start) > Date.now());
      if (mine.length >= 3) throw new BookingError("Please call us to add more appointments.");
      const appt = book(db, { locationId: f("locationId"), serviceId: f("serviceId"), clientId: client.id, start: f("start"), channel: "online" });
      if (isNew) db.clients.push(client);
      const loc = db.locations.find((l) => l.id === appt.locationId)!;
      if (form.has("consent")) emit(db, "booking_created", { phone, name, locationId: loc.id, start: appt.start, key: appt.id });
      return `${db.services.find((s) => s.id === appt.serviceId)!.name} at ${loc.name}, ${fmtDay(appt.start, loc.timezone)} at ${fmtTime(appt.start, loc.timezone)}`;
    });
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
    fail(e.message);
  }
  redirect(`/book?done=${encodeURIComponent(done)}`);
}
