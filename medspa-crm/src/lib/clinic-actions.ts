"use server";
import { change, f, must, num } from "./change";
import { canSeeLocation, visibleClients } from "./auth";
import { BookingError } from "./booking";
import { canOrder, needsOrder, readiness, SCREEN_QUESTIONS, today } from "./clinical";
import { newId } from "./store";
import { savePhoto } from "./photos";
import { syncSheet } from "./sheets";
import { requireArea } from "./auth";
import { redirect } from "next/navigation";
import { addDays, isDate } from "./time";
import type { DB, Staff } from "./types";

function visit(db: DB, user: Staff, id: string) {
  const a = db.appointments.find((x) => x.id === id);
  must(a && canSeeLocation(user, a.locationId) && (user.role !== "provider" || a.providerId === user.id || canOrder(user.title)));
  return a!;
}

export async function saveOrder(form: FormData) {
  await change("clinic", form, (db, user) => {
    must(canOrder(user.title), "Only an NP or physician can write a treatment order.");
    const a = visit(db, user, f(form, "appointmentId"));
    const months = num(form, "months");
    must(months >= 1 && months <= 12, "Choose 1 to 12 months.");
    must(f(form, "assessed") === "yes", "Confirm that you assessed the client.");
    must(f(form, "plan"), "Write the plan of care.");
    const day = today(db, a.locationId);
    must(today(db, a.locationId, new Date(a.start)) >= day, "That visit date has passed. An order cannot be backdated.");
    db.orders.push({ id: newId("or"), clientId: a.clientId, locationId: a.locationId, services: [a.serviceId], assessedBy: user.name,
      at: new Date().toISOString(), validUntil: addDays(day, Math.round(months * 30)), plan: f(form, "plan") });
    return `order for ${a.id}`;
  });
}

export async function saveScreening(form: FormData) {
  await change("clinic", form, (db, user) => {
    const a = visit(db, user, f(form, "appointmentId"));
    const answers = SCREEN_QUESTIONS.map(([k]) => [k, f(form, k)] as const);
    must(answers.every(([, v]) => v === "yes" || v === "no"), "Answer every screening question.");
    db.screenings.push({ id: newId("sc"), clientId: a.clientId, appointmentId: a.id, at: new Date().toISOString(), by: user.name,
      flags: answers.filter(([, v]) => v === "yes").map(([k]) => k) });
    return `screened ${a.id}`;
  });
}

export async function saveChart(form: FormData) {
  // Photos are written before the record that points at them; an unreferenced photo is never served.
  const photos: { id: string; data: string }[] = ["before", "after"].flatMap((k) => {
    const data = String(form.get(k) ?? "");
    return data.startsWith("data:image/jpeg;base64,") && data.length < 450_000 ? [{ id: newId("ph"), data }] : [];
  });
  for (const p of photos) await savePhoto(p.id, p.data);
  await change("clinic", form, (db, user) => {
    must(user.role === "provider" || user.role === "owner", "Only a provider can chart a treatment.");
    const a = visit(db, user, f(form, "appointmentId"));
    must(a.status !== "cancelled" && a.status !== "no_show", "That visit did not happen.");
    must(a.start.slice(0, 10) <= new Date().toISOString().slice(0, 10), "That visit is in the future.");
    must(!db.charts.some((c) => c.appointmentId === a.id), "This visit is already charted.");
    const r = readiness(db, a);
    if (needsOrder(r.service)) must(!r.problems.length, `Cannot chart: ${r.problems.join(", ")}.`);
    // Only injectables draw down stock; device treatments are charted with notes and photos.
    const injected = r.service?.category === "Injectables";
    const product = injected ? db.products.find((p) => p.id === f(form, "productId") && p.kind === "injectable") : undefined;
    const lot = injected ? f(form, "lot") : "";
    let areas: { area: string; units: number }[] = [];
    let qty = 0;
    if (injected) {
      must(product, "Choose the product used.");
      must(lot, "Enter the lot number.");
      try {
        areas = (JSON.parse(f(form, "areas") || "[]") as { area: string; units: number }[])
          .filter((x) => typeof x.area === "string" && Number.isFinite(x.units) && x.units > 0).slice(0, 30).map((x) => ({ area: x.area.slice(0, 40), units: x.units }));
      } catch { throw new BookingError("The face map could not be read."); }
      qty = areas.reduce((s, x) => s + x.units, 0) || num(form, "qty");
      must(qty > 0, "Record how much was used.");
    } else must(f(form, "note"), "Write what was done.");
    const stock = product && db.inventory.find((i) => i.locationId === a.locationId && i.name === product.name);
    if (product) must(stock && qty <= stock.onHand, `Only ${stock?.onHand ?? 0} ${product.unit} on hand.`);
    if (photos.length) must(db.clients.find((c) => c.id === a.clientId)?.consents.includes("Photo release"), "This client has not signed a photo release.");
    if (product) {
      stock!.onHand -= qty;
      a.used = { item: product.name, qty, unit: product.unit };
    }
    db.charts.push({ id: newId("ch"), appointmentId: a.id, clientId: a.clientId, locationId: a.locationId, providerId: user.id, at: new Date().toISOString(),
      productId: product?.id ?? "", lot, qty, areas, note: f(form, "note"), photoIds: photos.map((p) => p.id) });
    return `charted ${a.id}`;
  });
}

/** Purchase, retail sale or waste. Each one moves the shelf count with it. */
export async function addStock(form: FormData) {
  await change("products", form, (db, user) => {
    const locationId = f(form, "locationId"), kind = f(form, "kind");
    must(canSeeLocation(user, locationId));
    const product = db.products.find((p) => p.id === f(form, "productId"));
    must(product, "Choose a product.");
    const qty = num(form, "qty");
    must(qty > 0, "Quantity must be more than zero.");
    let stock = db.inventory.find((i) => i.locationId === locationId && i.name === product!.name);
    if (!stock) db.inventory.push((stock = { id: newId("inv"), locationId, name: product!.name, unit: product!.unit, onHand: 0, reorderAt: 0, unitCost: product!.cost }));
    if (!db.openings.some((o) => o.locationId === locationId && o.productId === product!.id))
      db.openings.push({ locationId, productId: product!.id, date: today(db, locationId), qty: stock.onHand });
    const date = today(db, locationId);
    if (kind === "purchase") {
      const expires = f(form, "expires");
      must(!expires || isDate(expires), "Expiry must be a date.");
      must(f(form, "lot"), "Enter the lot number.");
      const unitCost = num(form, "unitCost");
      db.purchases.push({ id: newId("pu"), date, locationId, productId: product!.id, qty, unitCost, lot: f(form, "lot"), expires: expires || undefined, vendor: product!.vendor });
      stock.onHand += qty;
      stock.unitCost = unitCost;
      if (expires && (!stock.expires || expires < stock.expires || stock.onHand === qty)) stock.expires = expires;
    } else {
      must(kind === "sale" || kind === "waste", "Choose purchase, sale or waste.");
      must(qty <= stock.onHand, `Only ${stock.onHand} ${product!.unit} on hand.`);
      must(kind === "sale" || f(form, "note"), "Say why it was wasted.");
      db.movements.push({ id: newId("mv"), date, locationId, productId: product!.id, qty, kind: kind as "sale" | "waste", price: kind === "sale" ? product!.price : undefined, note: f(form, "note") || undefined });
      stock.onHand -= qty;
    }
    return `${kind} ${qty} ${product!.name}`;
  });
}

export async function addPackage(form: FormData) {
  await change("recall", form, (db, user) => {
    const client = visibleClients(db, user).find((c) => c.id === f(form, "clientId"));
    must(client, "Choose a client.");
    const service = db.services.find((s) => s.id === f(form, "serviceId"));
    must(service, "Choose a service.");
    const sessions = num(form, "sessions"), paid = num(form, "paid");
    must(Number.isInteger(sessions) && sessions >= 2 && sessions <= 24, "Sessions must be 2 to 24.");
    db.packages.push({ id: newId("pk"), clientId: client!.id, locationId: client!.locationId, serviceId: service!.id, sessions, used: 0, paid,
      at: new Date().toISOString(), expires: addDays(new Date().toISOString().slice(0, 10), 365) });
    return `package sold to ${client!.id}`;
  });
}

export async function redeemPackage(form: FormData) {
  await change("recall", form, (db, user) => {
    const p = db.packages.find((x) => x.id === f(form, "id"));
    must(p && canSeeLocation(user, p.locationId));
    must(f(form, "locationId") === p!.locationId, "Packages can only be used where they were bought.");
    must(p!.used < p!.sessions, "No sessions left.");
    must(p!.expires >= today(db, p!.locationId), "That package has expired.");
    p!.used++;
    return `redeemed ${p!.id}`;
  });
}

export async function recallTask(form: FormData) {
  await change("recall", form, (db, user) => {
    const c = visibleClients(db, user).find((x) => x.id === f(form, "clientId"));
    must(c);
    const title = `Rebook ${c!.name}: ${f(form, "service")} is due`;
    must(!db.tasks.some((t) => !t.done && t.title === title), "There is already an open task for that.");
    db.tasks.push({ id: newId("tk"), title, locationId: c!.locationId, phone: c!.phone, due: new Date().toISOString(), done: false, source: "dashboard" });
    return `recall task ${c!.id}`;
  });
}

export async function syncNow() {
  await requireArea("products");
  const r = await syncSheet();
  redirect(`/connections?${r?.ok ? "ok" : "error"}=${encodeURIComponent(r?.message ?? "Google Sheets is not set up, or a sync is already running.")}`);
}
