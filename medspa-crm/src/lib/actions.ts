"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { CONSENTS, PAYMENTS, type ApptStatus, type DB, type LeadStage, type Role, type Staff } from "./types";
import { audience, AUDIENCES, type AudienceId } from "./segments";
import { cookies } from "next/headers";
import { canSeeLocation, endSession, home, requireArea, startSession, visibleClients, type Area } from "./auth";
import { mutate, newId, readDB } from "./store";
import { checkPassword, hashPassword } from "./password";
import { book, BookingError, reschedule } from "./booking";
import { newClient, runTool, TOOLS } from "./voice";
import { digits } from "./format";
import { emit } from "./automations";
import { seed } from "./seed";
import { runJobs } from "./jobs";
import { isDate, parts, zoned } from "./time";

const f = (d: FormData, k: string) => String(d.get(k) ?? "").trim().slice(0, 1000);
const num = (d: FormData, k: string) => {
  const n = Number(f(d, k));
  if (!f(d, k) || !Number.isFinite(n) || n < 0) throw new BookingError(`Enter a valid number for ${k}.`);
  return n;
};
const must = (ok: unknown, message = "You do not have access to that.") => {
  if (!ok) throw new BookingError(message);
};

/** Authorize, apply one change, record it, and return to the page with a result message. */
async function change(area: Area, form: FormData, fn: (db: DB, user: Staff) => string) {
  const { user } = await requireArea(area);
  const back = /^\/(?!\/)[\w\-/?=&%.]*$/.test(f(form, "back")) ? f(form, "back") : home(user.role);
  let key = "ok", message: string;
  try {
    message = await mutate((db) => {
      const what = fn(db, user);
      db.audit.push({ at: new Date().toISOString(), who: user.email, what });
      return "Saved.";
    });
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
    key = "error";
    message = e.message;
  }
  revalidatePath("/", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(message)}`);
}

const attempts = new Map<string, { n: number; until: number }>();

export async function login(form: FormData) {
  const email = f(form, "email").toLowerCase();
  const a = attempts.get(email);
  if (a && a.n >= 5 && a.until > Date.now()) redirect("/login?error=Too+many+attempts.+Try+again+in+15+minutes.");
  const db = await readDB();
  const user = db.staff.find((s) => s.email.toLowerCase() === email && s.active);
  if (!user || !checkPassword(f(form, "password"), user.passwordHash)) {
    attempts.set(email, { n: (a && a.until > Date.now() ? a.n : 0) + 1, until: Date.now() + 15 * 60_000 });
    redirect("/login?error=Wrong+email+or+password.");
  }
  attempts.delete(email);
  await startSession(user);
  redirect(home(user.role));
}

export async function logout() {
  await endSession();
  redirect("/login");
}

export async function setStatus(form: FormData) {
  await change("schedule", form, (db, user) => {
    const a = db.appointments.find((x) => x.id === f(form, "id"));
    must(a && canSeeLocation(user, a.locationId) && (user.role !== "provider" || a.providerId === user.id));
    const status = f(form, "status") as ApptStatus;
    must(["confirmed", "completed", "no_show", "cancelled"].includes(status), "Unknown status.");
    must(a!.status === "booked" || a!.status === "confirmed", "That appointment is already closed.");
    if (status === "completed" || status === "no_show") must(Date.parse(a!.start) <= Date.now(), "That visit has not happened yet.");
    if (status === "completed") {
      const payment = f(form, "payment");
      must(PAYMENTS.includes(payment), "Choose how they paid.");
      a!.payment = payment;
      const item = db.inventory.find((i) => i.id === f(form, "itemId") && i.locationId === a!.locationId);
      if (item) {
        const qty = num(form, "qty");
        must(qty > 0 && qty <= item.onHand, `Only ${item.onHand} ${item.unit} of ${item.name} on hand.`);
        item.onHand -= qty;
        a!.used = { item: item.name, qty, unit: item.unit };
      }
    }
    a!.status = status;
    const who = db.clients.find((c) => c.id === a!.clientId);
    if (who?.smsConsent && (status === "completed" || status === "no_show"))
      emit(db, status === "completed" ? "visit_completed" : "no_show", { phone: who.phone, name: who.name, locationId: a!.locationId, key: a!.id });
    return `${status} ${a!.id}`;
  });
}

export async function createBooking(form: FormData) {
  await change("schedule", form, (db, user) => {
    must(user.role !== "provider");
    const locationId = f(form, "locationId");
    must(canSeeLocation(user, locationId));
    let clientId = f(form, "clientId");
    if (clientId) must(visibleClients(db, user).some((c) => c.id === clientId));
    else {
      must(f(form, "name") && digits(f(form, "phone")).length === 10, "Choose a client, or enter a name and 10 digit phone.");
      const c = newClient(f(form, "name"), `+1${digits(f(form, "phone"))}`, locationId);
      c.source = "Front desk";
      db.clients.push(c);
      clientId = c.id;
    }
    const a = book(db, { locationId, serviceId: f(form, "serviceId"), clientId, start: f(form, "start"), channel: "front_desk" });
    const who = db.clients.find((c) => c.id === clientId)!;
    emit(db, "booking_created", { phone: who.phone, name: who.name, locationId, start: a.start, key: a.id });
    return `booked ${a.id}`;
  });
}

export async function moveBooking(form: FormData) {
  await change("schedule", form, (db, user) => {
    const a = db.appointments.find((x) => x.id === f(form, "id"));
    must(a && user.role !== "provider" && canSeeLocation(user, a.locationId));
    const loc = db.locations.find((l) => l.id === a!.locationId)!;
    const [date, time] = f(form, "when").split("T");
    must(isDate(date) && /^\d\d:\d\d/.test(time ?? ""), "Pick a new date and time.");
    const [h, m] = time.split(":").map(Number);
    reschedule(db, a!, zoned(date, h, m, loc.timezone).toISOString());
    return `rescheduled ${a!.id}`;
  });
}

export async function addClient(form: FormData) {
  await change("clients", form, (db, user) => {
    must(user.role !== "provider" && canSeeLocation(user, f(form, "locationId")));
    must(f(form, "name") && digits(f(form, "phone")).length === 10, "Name and a 10 digit phone are required.");
    const c = newClient(f(form, "name"), `+1${digits(f(form, "phone"))}`, f(form, "locationId"));
    Object.assign(c, { email: f(form, "email"), source: f(form, "source") || "Front desk", smsConsent: form.has("smsConsent") });
    db.clients.push(c);
    return `added client ${c.id}`;
  });
}

export async function updateClient(form: FormData) {
  await change("clients", form, (db, user) => {
    const c = visibleClients(db, user).find((x) => x.id === f(form, "id"));
    must(c);
    if (f(form, "note")) c!.notes.push({ at: new Date().toISOString(), by: user.name, text: f(form, "note") });
    if (form.has("consentForm")) c!.consents = CONSENTS.filter((x) => form.getAll("consents").includes(x));
    if (form.has("tags") && user.role !== "provider") c!.tags = f(form, "tags").split(",").map((t) => t.trim()).filter(Boolean);
    return `updated client ${c!.id}`;
  });
}

export async function addLead(form: FormData) {
  await change("leads", form, (db, user) => {
    must(canSeeLocation(user, f(form, "locationId")));
    must(f(form, "name") && digits(f(form, "phone")).length === 10, "Name and a 10 digit phone are required.");
    const id = newId("ld");
    db.leads.push({ id, name: f(form, "name"), phone: `+1${digits(f(form, "phone"))}`, locationId: f(form, "locationId"),
      source: f(form, "source") || "Front desk", interest: f(form, "interest") || "General inquiry",
      value: num(form, "value"), stage: "new", createdAt: new Date().toISOString() });
    emit(db, "lead_created", { phone: `+1${digits(f(form, "phone"))}`, name: f(form, "name"), locationId: f(form, "locationId"), key: id });
    return `added lead ${id}`;
  });
}

export async function moveLead(form: FormData) {
  await change("leads", form, (db, user) => {
    const lead = db.leads.find((l) => l.id === f(form, "id"));
    must(lead && canSeeLocation(user, lead.locationId));
    const stage = f(form, "stage") as LeadStage;
    must(["new", "contacted", "consult_booked", "won", "lost"].includes(stage), "Unknown stage.");
    lead!.stage = stage;
    return `lead ${lead!.id} -> ${stage}`;
  });
}

export async function addTask(form: FormData) {
  await change("tasks", form, (db, user) => {
    const locationId = f(form, "locationId"), assigneeId = f(form, "assigneeId");
    must(canSeeLocation(user, locationId));
    if (assigneeId) must(db.staff.some((s) => s.id === assigneeId && s.active && (s.role === "owner" || s.locationIds.includes(locationId))), "That person does not work at that location.");
    must(f(form, "title"), "Describe the task.");
    const id = newId("tk");
    const due = isDate(f(form, "due")) ? `${f(form, "due")}T17:00:00Z` : new Date().toISOString();
    db.tasks.push({ id, title: f(form, "title"), locationId, assigneeId: assigneeId || undefined, due, done: false, source: "manual" });
    return `added task ${id}`;
  });
}

export async function completeTask(form: FormData) {
  await change("tasks", form, (db, user) => {
    const t = db.tasks.find((x) => x.id === f(form, "id"));
    must(t && (t.assigneeId === user.id || user.role === "owner" || (user.role !== "provider" && canSeeLocation(user, t.locationId))));
    t!.done = true;
    return `completed task ${t!.id}`;
  });
}

/** Managers may only manage front desk and providers inside their own locations. */
const canManage = (me: Staff, role: Role, locationIds: string[]) =>
  me.role === "owner" || (me.role === "manager" && (role === "front_desk" || role === "provider") && locationIds.every((l) => me.locationIds.includes(l)));

export async function addStaff(form: FormData) {
  await change("team", form, (db, user) => {
    const role = f(form, "role") as Role;
    const locationIds = form.getAll("locationIds").map(String).filter((id) => db.locations.some((l) => l.id === id));
    must(["owner", "manager", "front_desk", "provider"].includes(role), "Pick a role.");
    must(locationIds.length, "Pick at least one location.");
    must(canManage(user, role, locationIds));
    const email = f(form, "email").toLowerCase();
    must(f(form, "name") && /^\S+@\S+\.\S+$/.test(email), "Name and a valid email are required.");
    must(!db.staff.some((s) => s.email.toLowerCase() === email), "That email already has an account.");
    must(f(form, "password").length >= 10, "Temporary password must be at least 10 characters.");
    const id = newId("st");
    db.staff.push({ id, name: f(form, "name"), email, role, title: f(form, "title") || role, locationIds, active: true,
      passwordHash: hashPassword(f(form, "password")), licenseExpires: isDate(f(form, "licenseExpires")) ? f(form, "licenseExpires") : undefined });
    return `added staff ${id}`;
  });
}

export async function updateStaff(form: FormData) {
  await change("team", form, (db, user) => {
    const s = db.staff.find((x) => x.id === f(form, "id"));
    must(s && s.id !== user.id && canManage(user, s.role, s.locationIds));
    if (form.has("toggle")) s!.active = !s!.active;
    if (isDate(f(form, "licenseExpires"))) s!.licenseExpires = f(form, "licenseExpires");
    return `updated staff ${s!.id}`;
  });
}

export async function updateInventory(form: FormData) {
  await change("inventory", form, (db, user) => {
    const i = db.inventory.find((x) => x.id === f(form, "id"));
    must(i && canSeeLocation(user, i.locationId));
    i!.onHand = num(form, "onHand");
    return `inventory ${i!.id} = ${i!.onHand}`;
  });
}

export async function setGoal(form: FormData) {
  await change("dashboard", form, (db, user) => {
    must(user.role === "owner", "Only the owner can change goals.");
    const l = db.locations.find((x) => x.id === f(form, "id"));
    must(l);
    l!.monthlyGoal = num(form, "goal");
    must(l!.monthlyGoal > 0, "Goal must be above zero.");
    return `goal ${l!.id} = ${l!.monthlyGoal}`;
  });
}

export async function simulateVoice(form: FormData) {
  await requireArea("voice");
  const tool = f(form, "tool");
  let out: unknown;
  try {
    out = TOOLS.some((t) => t.name === tool) ? await runTool(tool, JSON.parse(f(form, "args") || "{}")) : { ok: false, error: "Unknown tool." };
  } catch {
    out = { ok: false, error: "Arguments must be valid JSON." };
  }
  revalidatePath("/", "layout");
  redirect(`/voice?tool=${encodeURIComponent(tool)}&args=${encodeURIComponent(f(form, "args"))}&result=${encodeURIComponent(JSON.stringify(out, null, 2).slice(0, 3000))}`);
}

export async function resetDemo(form: FormData) {
  const { user } = await requireArea("voice");
  if (user.role !== "owner" || f(form, "confirm") !== "RESET") redirect("/voice?error=Type+RESET+to+confirm.");
  await mutate((db) => void Object.assign(db, seed()));
  revalidatePath("/", "layout");
  redirect("/voice?ok=Demo+data+rebuilt+around+today.");
}

export async function saveCampaign(form: FormData) {
  await change("marketing", form, (db, user) => {
    const id = f(form, "audience") as AudienceId;
    must(AUDIENCES.some((x) => x.id === id), "Pick an audience.");
    const locationId = f(form, "locationId");
    if (locationId) must(canSeeLocation(user, locationId));
    must(f(form, "name") && f(form, "message"), "Name the campaign and write the message.");
    const list = audience(db, user, id, locationId || undefined).filter((r) => r.client.smsConsent);
    const campaignId = newId("cm");
    db.campaigns.push({ id: campaignId, name: f(form, "name"), audience: id, locationId: locationId || undefined, message: f(form, "message"),
      recipients: list.length, createdAt: new Date().toISOString(), createdBy: user.name, status: "ready" });
    return `saved campaign ${campaignId}`;
  });
}

export async function setLook(form: FormData) {
  const look = f(form, "look");
  if (["noir", "ivory", "blush", "emerald", "studio"].includes(look)) (await cookies()).set("medspa_look", look, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function sendMessage(form: FormData) {
  await change("inbox", form, (db, user) => {
    const phone = f(form, "phone");
    const thread = db.messages.filter((m) => m.phone === phone);
    const last = thread.at(-1);
    must(last && (!last.locationId || canSeeLocation(user, last.locationId)));
    must(f(form, "body"), "Write a message.");
    for (const m of thread) m.unread = false;
    db.messages.push({ id: newId("msg"), phone, name: last!.name, locationId: last!.locationId, channel: "sms", direction: "out", body: f(form, "body"), at: new Date().toISOString(), status: "queued" });
    return `queued message`;
  });
}

export async function saveAutomation(form: FormData) {
  await change("automations", form, (db) => {
    const a = db.automations.find((x) => x.id === f(form, "id"));
    must(a, "Unknown automation.");
    if (form.has("toggle")) a!.enabled = !a!.enabled;
    else {
      must(f(form, "message"), "The message cannot be empty.");
      a!.message = f(form, "message");
    }
    return `automation ${a!.id}`;
  });
}

export async function replyReview(form: FormData) {
  await change("reviews", form, (db, user) => {
    const r = db.reviews.find((x) => x.id === f(form, "id"));
    must(r && canSeeLocation(user, r.locationId));
    must(f(form, "reply"), "Write a reply.");
    r!.reply = f(form, "reply");
    return `replied to review ${r!.id}`;
  });
}

/** Drop on the calendar: new provider column, new time from the vertical position. */
export async function dragBooking(form: FormData) {
  await change("schedule", form, (db, user) => {
    const a = db.appointments.find((x) => x.id === f(form, "id"));
    must(a && user.role !== "provider" && canSeeLocation(user, a.locationId));
    const loc = db.locations.find((l) => l.id === a!.locationId)!;
    const minutes = loc.openHour * 60 + Math.round(num(form, "offset") / 84 * 4) * 15; // 84px per hour
    reschedule(db, a!, zoned(parts(a!.start, loc.timezone).date, Math.floor(minutes / 60), minutes % 60, loc.timezone).toISOString(), f(form, "target"));
    return `moved ${a!.id}`;
  });
}

/** Anyone signed in: change their own password. Signs out every other device. */
export async function changePassword(form: FormData) {
  const { user } = await requireArea("schedule"); // every role has the schedule
  const current = String(form.get("current") ?? ""), next = String(form.get("next") ?? "");
  const fail = (m: string): never => redirect(`/account?error=${encodeURIComponent(m)}`);
  if (!checkPassword(current, user.passwordHash)) fail("Current password is wrong.");
  if (next.length < 10) fail("Use at least 10 characters.");
  const updated = await mutate((db) => {
    const me = db.staff.find((s) => s.id === user.id)!;
    me.passwordHash = hashPassword(next);
    me.sessionVersion = (me.sessionVersion ?? 0) + 1;
    db.audit.push({ at: new Date().toISOString(), who: me.email, what: "changed password" });
    return me;
  });
  await startSession(updated);
  redirect("/account?ok=Password+changed.+Other+devices+are+signed+out.");
}

export async function runJobsNow(form: FormData) {
  await requireArea("voice"); // owner only
  void form;
  const r = await runJobs();
  revalidatePath("/", "layout");
  redirect(`/connections?ok=${encodeURIComponent(`${r.reminders} reminders queued, ${r.sent} texts sent, ${r.failed} failed.`)}`);
}
