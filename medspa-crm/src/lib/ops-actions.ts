"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { change, f, must, num } from "./change";
import { canSeeLocation, requireArea, visibleClients } from "./auth";
import { book, BookingError, reschedule, availability } from "./booking";
import { importCSV, toMinutes, type ImportKind, type Report } from "./importer";
import { mutate, newId, readDB } from "./store";
import { addDays, isDate, parts } from "./time";
import { visitId } from "./visitlink";
import { emit } from "./automations";

export async function saveService(form: FormData) {
  await change("setup", form, (db, user) => {
    must(user.role === "owner", "Only the owner can change the service menu.");
    const id = f(form, "id"), name = f(form, "name").slice(0, 80);
    const minutes = num(form, "minutes"), price = num(form, "price"), buffer = f(form, "buffer") ? num(form, "buffer") : 0;
    must(name && minutes >= 5 && minutes <= 480 && buffer <= 120, "Name the service; length 5 to 480 minutes, clean-up up to 120.");
    must(!db.services.some((s) => s.id !== id && s.name.toLowerCase() === name.toLowerCase()), "Another service has that name.");
    const fields = { name, category: f(form, "category") || "Other", minutes, price, buffer, retired: form.has("retired") };
    const s = db.services.find((x) => x.id === id);
    if (s) Object.assign(s, fields); else db.services.push({ id: newId("svc"), ...fields });
    return `saved service ${name}`;
  });
}

export async function saveHours(form: FormData) {
  await change("setup", form, (db, user) => {
    const l = db.locations.find((x) => x.id === f(form, "id"));
    must(l && canSeeLocation(user, l.id));
    const open = num(form, "openHour"), close = num(form, "closeHour"), rooms = f(form, "rooms") ? num(form, "rooms") : 0;
    must(Number.isInteger(open) && Number.isInteger(close) && open < close && close <= 24, "Opening hour must be before closing hour.");
    const days = form.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6);
    must(days.length, "Pick at least one open day.");
    Object.assign(l!, { openHour: open, closeHour: close, openDays: days, rooms: rooms || undefined });
    return `hours for ${l!.id}`;
  });
}

export async function saveShift(form: FormData) {
  await change("setup", form, (db, user) => {
    const s = db.staff.find((x) => x.id === f(form, "id"));
    must(s && s.locationIds.some((l) => canSeeLocation(user, l)));
    const days = form.getAll("days").map(Number).filter((d) => d >= 0 && d <= 6);
    if (form.has("clear")) { s!.shift = undefined; return `shift cleared ${s!.id}`; }
    const start = toMinutes(f(form, "start")), end = toMinutes(f(form, "end"));
    must(days.length && start !== null && end !== null && start < end, "Pick days, a start time and a later end time.");
    s!.shift = { days, start: start!, end: end! };
    return `shift ${s!.id}`;
  });
}

export async function addTimeOff(form: FormData) {
  await change("setup", form, (db, user) => {
    if (f(form, "remove")) {
      const off = db.timeOff.find((o) => o.id === f(form, "remove"));
      must(off && db.staff.find((s) => s.id === off.staffId)?.locationIds.some((l) => canSeeLocation(user, l)));
      db.timeOff = db.timeOff.filter((o) => o !== off);
      return `time off removed ${off!.id}`;
    }
    const s = db.staff.find((x) => x.id === f(form, "staffId"));
    must(s && s.locationIds.some((l) => canSeeLocation(user, l)));
    const from = f(form, "from"), to = f(form, "to") || from;
    must(isDate(from) && isDate(to) && from <= to, "Pick the dates.");
    db.timeOff.push({ id: newId("off"), staffId: s!.id, from, to, reason: f(form, "reason") || "Time off" });
    return `time off ${s!.id}`;
  });
}

export async function joinWaitlist(form: FormData) {
  await change("desk", form, (db, user) => {
    const c = visibleClients(db, user).find((x) => x.id === f(form, "clientId"));
    const s = db.services.find((x) => x.id === f(form, "serviceId") && !x.retired);
    must(c && s, "Choose a client and a service.");
    const from = f(form, "from"), to = f(form, "to") || from;
    must(isDate(from) && isDate(to) && from <= to && to <= addDays(from, 60), "Pick a date range up to 60 days.");
    db.waitlist.push({ id: newId("wl"), clientId: c!.id, locationId: c!.locationId, serviceId: s!.id, from, to, at: new Date().toISOString(), done: false });
    return `waitlist ${c!.id}`;
  });
}

export async function closeWaiting(form: FormData) {
  await change("desk", form, (db, user) => {
    const w = db.waitlist.find((x) => x.id === f(form, "id"));
    must(w && canSeeLocation(user, w.locationId));
    if (f(form, "start")) {
      const a = book(db, { locationId: w!.locationId, serviceId: w!.serviceId, clientId: w!.clientId, start: f(form, "start"), channel: "front_desk" });
      const c = db.clients.find((x) => x.id === w!.clientId)!;
      if (c.smsConsent) emit(db, "booking_created", { phone: c.phone, name: c.name, locationId: a.locationId, start: a.start, key: a.id });
    }
    w!.done = true;
    return `waitlist closed ${w!.id}`;
  });
}

export async function assignTask(form: FormData) {
  await change("desk", form, (db, user) => {
    const t = db.tasks.find((x) => x.id === f(form, "id"));
    must(t && canSeeLocation(user, t.locationId));
    if (form.has("done")) t!.done = true;
    else {
      const who = db.staff.find((s) => s.id === f(form, "assigneeId") && s.active);
      must(who && (who.role === "owner" || who.locationIds.includes(t!.locationId ?? "")), "Choose someone at that location.");
      t!.assigneeId = who!.id;
    }
    return `task ${t!.id}`;
  });
}

export async function setRate(form: FormData) {
  await change("pay", form, (db, user) => {
    must(user.role === "owner", "Only the owner can change commission.");
    const s = db.staff.find((x) => x.id === f(form, "id"));
    must(s);
    const rate = num(form, "rate");
    must(rate <= 80, "Commission must be 80% or less.");
    s!.commission = rate / 100;
    return `commission ${s!.id} ${rate}%`;
  });
}

export async function runImport(_: Report | null, form: FormData): Promise<Report> {
  const { user } = await requireArea("import");
  const empty: Report = { matched: [], ignored: [], added: 0, already: 0, skipped: [], newServices: [] };
  const file = form.get("file"), kind = String(form.get("kind")) as ImportKind;
  if (!(file instanceof File) || !file.size) return { ...empty, error: "Choose a CSV file." };
  if (file.size > 3_000_000) return { ...empty, error: "That file is over 3 MB." };
  if (!["clients", "appointments", "packages"].includes(kind)) return { ...empty, error: "Choose what the file holds." };
  const text = await file.text();
  const locationId = String(form.get("locationId"));
  const preview = structuredClone(await readDB());
  const loc = preview.locations.find((l) => l.id === locationId);
  if (!loc) return { ...empty, error: "Choose a location." };
  if (form.get("mode") !== "import") return importCSV(preview, kind, text, loc);
  const report = await mutate((db) => {
    const r = importCSV(db, kind, text, db.locations.find((l) => l.id === locationId)!);
    if (!r.error) db.audit.push({ at: new Date().toISOString(), who: user.email, what: `imported ${r.added} ${kind}` });
    return r;
  });
  revalidatePath("/", "layout");
  return report;
}

/** Public: the signed link is the only key, and it opens one appointment. */
export async function manageVisit(form: FormData) {
  const token = f(form, "token");
  const id = visitId(token);
  if (!id) redirect("/book");
  let key = "ok", message = "";
  try {
    message = await mutate((db) => {
      const a = db.appointments.find((x) => x.id === id);
      must(a && (a.status === "booked" || a.status === "confirmed") && Date.parse(a.start) > Date.now(), "This visit can no longer be changed here. Please call us.");
      const hours = a!.policy?.hours ?? db.cancelHours ?? 48;
      const late = Date.parse(a!.start) - Date.now() < hours * 3600_000;
      const action = f(form, "action");
      let done: string;
      if (action === "confirm") { a!.status = "confirmed"; done = "Thank you, your visit is confirmed."; }
      else if (action === "cancel") {
        must(!late || f(form, "late") === "yes", "Tick the box to accept that your deposit will be kept.");
        a!.status = "cancelled";
        a!.cancel = { at: new Date().toISOString(), late, by: "client" };
        done = "Your visit is cancelled.";
      } else {
        must(action === "move", "Unknown action.");
        must(!late, `Changes within ${hours} hours need a phone call.`);
        const loc = db.locations.find((l) => l.id === a!.locationId)!, service = db.services.find((s) => s.id === a!.serviceId)!;
        const start = f(form, "start");
        must(availability(db, loc, service, parts(new Date(start || 0), loc.timezone).date).some((s) => s.start === start), "That time was just taken. Pick another.");
        reschedule(db, a!, start);
        done = "Your visit has been moved.";
      }
      db.audit.push({ at: new Date().toISOString(), who: "client link", what: `${action} ${a!.id}` });
      return done;
    });
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
    key = "error"; message = e.message;
  }
  redirect(`/visit/${token}?${key}=${encodeURIComponent(message)}`);
}
