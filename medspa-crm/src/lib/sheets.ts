// Google Sheets as the sheet of truth.
// Owner-edited tabs (Sheet -> CRM): Products, Purchases, Shelf counts.
// CRM-written tabs (CRM -> Sheet): everything else, replaced on each sync. Screening answers and photos are never sent.
import { createSign } from "node:crypto";
import { mutate, newId, readDB } from "./store";
import { sheets } from "./env";
import { ledger } from "./stock";
import { addDays, isDate } from "./time";
import type { DB, Product, Purchase } from "./types";

type Row = (string | number)[];
type Cfg = NonNullable<ReturnType<typeof sheets>>;

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

async function client(cfg: Cfg) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: cfg.email, scope: "https://www.googleapis.com/auth/spreadsheets", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const jwt = `${body}.${createSign("RSA-SHA256").update(body).sign(cfg.key, "base64url")}`;
  const res = await fetch(cfg.tokenUrl, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }), signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}). Check the service account email and key.`);
  const token = ((await res.json()) as { access_token: string }).access_token;
  return async <T,>(path: string, method = "GET", json?: unknown): Promise<T> => {
    const r = await fetch(`${cfg.base}/v4/spreadsheets/${cfg.sheetId}${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: json ? JSON.stringify(json) : undefined, signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(r.status === 403 || r.status === 404 ? `Cannot open the sheet. Share it with ${cfg.email} as an editor.` : `Google Sheets error ${r.status}.`);
    return r.json() as Promise<T>;
  };
}

const INPUT = {
  Products: ["id", "name", "type", "unit", "unit cost", "retail price", "vendor"],
  Purchases: ["id", "date", "location", "product", "quantity", "unit cost", "lot", "expires", "vendor"],
  "Shelf counts": ["location", "product", "counted", "unit", "reorder at"],
};

const cell = (r: Row, i: number) => String(r[i] ?? "").trim();
const number = (r: Row, i: number) => { const s = cell(r, i).replace(/[$,\s]/g, ""); const n = Number(s); return s && Number.isFinite(n) && n >= 0 ? n : null; };
const date = (s: string) => {
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = us ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}` : s;
  return isDate(iso) ? iso : null;
};

const productRow = (p: Product): Row => [p.id, p.name, p.kind, p.unit, p.cost, p.price, p.vendor];
const purchaseRow = (db: DB, p: Purchase): Row => [p.id, p.date, db.locations.find((l) => l.id === p.locationId)?.name ?? "", db.products.find((x) => x.id === p.productId)?.name ?? "", p.qty, p.unitCost, p.lot, p.expires ?? "", p.vendor];

function shelf(db: DB, locationId: string, product: Product) {
  let item = db.inventory.find((i) => i.locationId === locationId && i.name === product.name);
  if (!item) {
    db.inventory.push((item = { id: newId("inv"), locationId, name: product.name, unit: product.unit, onHand: 0, reorderAt: 0, unitCost: product.cost }));
    db.openings.push({ locationId, productId: product.id, date: new Date().toISOString().slice(0, 10), qty: 0 });
  }
  return item;
}

/** Apply the owner's tabs to the CRM. Returns what to append or fill in on the sheet. */
function pull(db: DB, tabs: Record<keyof typeof INPUT, Row[]>, sheetId: string) {
  // A different sheet starts from nothing, so its blankness deletes nothing.
  if (db.sheetState?.sheetId !== sheetId) db.sheetState = { sheetId, ids: [], counts: {} };
  const state = db.sheetState;
  const known = new Set(state.ids), skipped: string[] = [];
  const append: Record<keyof typeof INPUT, Row[]> = { Products: [], Purchases: [], "Shelf counts": [] };
  const ids: { range: string; value: string }[] = [];
  const locations = new Map(db.locations.map((l) => [l.name.toLowerCase(), l.id]));
  const byName = (n: string) => db.products.find((p) => p.name.toLowerCase() === n.toLowerCase());

  const seenProducts = new Set<string>();
  tabs.Products.forEach((r, i) => {
    const name = cell(r, 1), kind = cell(r, 2).toLowerCase(), cost = number(r, 4), price = number(r, 5);
    if (!r.some((c) => String(c).trim())) return;
    if (!name || !["injectable", "retail", "consumable"].includes(kind) || cost === null || price === null) return void skipped.push(`Products row ${i + 2}`);
    let p = db.products.find((x) => x.id === cell(r, 0)) ?? byName(name);
    const id = p?.id ?? (cell(r, 0) || newId("pr"));
    if (!p) db.products.push((p = { id, name, kind: "retail", unit: "", cost: 0, price: 0, vendor: "" }));
    if (p.name !== name) for (const item of db.inventory) if (item.name === p.name) item.name = name;
    Object.assign(p, { name, kind: kind as Product["kind"], unit: cell(r, 3) || "items", cost, price, vendor: cell(r, 6) });
    if (cell(r, 0) !== id) ids.push({ range: `Products!A${i + 2}`, value: id });
    seenProducts.add(id);
  });
  for (const p of db.products) if (!seenProducts.has(p.id) && !known.has(p.id)) append.Products.push(productRow(p));

  const seen = new Set<string>();
  tabs.Purchases.forEach((r, i) => {
    if (!r.some((c) => String(c).trim())) return;
    const when = date(cell(r, 1)), loc = locations.get(cell(r, 2).toLowerCase()), product = byName(cell(r, 3)), qty = number(r, 4), unitCost = number(r, 5), expires = cell(r, 7) ? date(cell(r, 7)) : undefined;
    if (cell(r, 0)) seen.add(cell(r, 0)); // a row with a typo must not delete the purchase it already is
    if (!when || !loc || !product || !qty || unitCost === null || expires === null) return void skipped.push(`Purchases row ${i + 2}`);
    const id = cell(r, 0) || newId("pu");
    const next: Purchase = { id, date: when, locationId: loc, productId: product.id, qty, unitCost, lot: cell(r, 6), expires, vendor: cell(r, 8) || product.vendor };
    const old = db.purchases.find((x) => x.id === id);
    // Move only the difference, so an unchanged row never touches the shelf.
    if (!old) { db.purchases.push(next); shelf(db, loc, product).onHand += qty; }
    else {
      const was = db.products.find((x) => x.id === old.productId)!;
      if (old.locationId === loc && was.id === product.id) {
        if (qty !== old.qty) { const item = shelf(db, loc, product); item.onHand = Math.max(0, item.onHand + qty - old.qty); }
      } else {
        const from = shelf(db, old.locationId, was);
        from.onHand = Math.max(0, from.onHand - old.qty);
        shelf(db, loc, product).onHand += qty;
      }
      Object.assign(old, next);
    }
    if (!cell(r, 0)) ids.push({ range: `Purchases!A${i + 2}`, value: id });
    seen.add(id);
  });
  // A row the owner deleted comes out of the CRM too.
  db.purchases = db.purchases.filter((p) => {
    if (seen.has(p.id) || !known.has(p.id)) return true;
    const item = shelf(db, p.locationId, db.products.find((x) => x.id === p.productId)!);
    item.onHand = Math.max(0, item.onHand - p.qty);
    return false;
  });
  for (const p of db.purchases) if (!seen.has(p.id)) append.Purchases.push(purchaseRow(db, p));

  // A count is applied only when someone changed the cell since the CRM last wrote it.
  tabs["Shelf counts"].forEach((r, i) => {
    const loc = locations.get(cell(r, 0).toLowerCase()), product = byName(cell(r, 1)), counted = number(r, 2);
    if (!r.some((c) => String(c).trim())) return;
    if (!loc || !product || counted === null) return void skipped.push(`Shelf counts row ${i + 2}`);
    const last = state.counts[`${loc}|${product.id}`];
    if (last !== undefined && counted !== last) shelf(db, loc, product).onHand = counted;
  });

  state.ids = [...db.products.map((p) => p.id), ...db.purchases.map((p) => p.id)];
  const counts = db.inventory.flatMap((item) => {
    const product = byName(item.name), loc = db.locations.find((l) => l.id === item.locationId);
    if (!product || !loc) return [];
    state.counts[`${loc.id}|${product.id}`] = item.onHand;
    return [[loc.name, product.name, item.onHand, item.unit, item.reorderAt] as Row];
  });
  return { append, ids, counts, skipped };
}

function outputs(db: DB): Record<string, Row[]> {
  const loc = new Map(db.locations.map((l) => [l.id, l.name])), who = new Map(db.clients.map((c) => [c.id, c.name]));
  const service = new Map(db.services.map((s) => [s.id, s.name])), product = new Map(db.products.map((p) => [p.id, p.name])), staff = new Map(db.staff.map((s) => [s.id, s.name]));
  const since = addDays(new Date().toISOString().slice(0, 10), -90);
  return {
    "Stock ledger": [["location", "product", "since", "opening", "bought", "used", "sold", "wasted", "should be", "counted", "gap", "spent", "retail sales"],
      ...ledger(db, new Set(db.locations.map((l) => l.id))).map((l) => [loc.get(l.locationId)!, l.product.name, l.since, l.opening, l.bought, l.used, l.sold, l.wasted, l.expected, l.counted, l.gap, l.spend, l.revenue])],
    "Sales and waste": [["date", "location", "product", "kind", "quantity", "price", "note"], ...db.movements.map((m) => [m.date, loc.get(m.locationId)!, product.get(m.productId)!, m.kind, m.qty, m.price ?? "", m.note ?? ""])],
    // Client ids, not names: clinical detail stays in the CRM.
    Charts: [["date", "location", "client id", "provider", "product", "lot", "amount"], ...db.charts.map((c) => [c.at.slice(0, 10), loc.get(c.locationId)!, c.clientId, staff.get(c.providerId) ?? "", product.get(c.productId)!, c.lot, c.qty])],
    Orders: [["date", "location", "client id", "assessed by", "valid until"], ...db.orders.map((o) => [o.at.slice(0, 10), loc.get(o.locationId)!, o.clientId, o.assessedBy, o.validUntil])],
    Packages: [["client", "location", "service", "sessions", "used", "paid", "sold", "expires"], ...db.packages.map((p) => [who.get(p.clientId) ?? "", loc.get(p.locationId)!, service.get(p.serviceId)!, p.sessions, p.used, p.paid, p.at.slice(0, 10), p.expires])],
    Appointments: [["start (UTC)", "location", "client", "service", "provider", "status", "price", "deposit"], ...db.appointments.filter((a) => a.start >= since).map((a) => [a.start, loc.get(a.locationId)!, who.get(a.clientId) ?? "", service.get(a.serviceId)!, staff.get(a.providerId) ?? "", a.status, a.price, a.deposit?.status ?? ""])],
    Clients: [["id", "name", "phone", "email", "location", "source", "text consent"], ...db.clients.map((c) => [c.id, c.name, c.phone, c.email, loc.get(c.locationId)!, c.source, c.smsConsent ? "yes" : "no"])],
    Leads: [["created", "name", "phone", "location", "interest", "stage"], ...db.leads.map((l) => [l.createdAt.slice(0, 10), l.name, l.phone, loc.get(l.locationId)!, l.interest, l.stage])],
    Calls: [["started (UTC)", "location", "phone", "outcome", "disposition", "summary"], ...db.calls.map((c) => [c.startedAt, loc.get(c.locationId ?? "") ?? "", c.phone, c.outcome, c.disposition ?? "", c.summary])],
  };
}

let running = false;

export async function syncSheet() {
  const cfg = sheets();
  if (!cfg || running) return null;
  running = true;
  try {
    const api = await client(cfg);
    const meta = await api<{ sheets: { properties: { title: string } }[] }>("?fields=sheets.properties.title");
    const have = new Set(meta.sheets.map((s) => s.properties.title));
    const out = outputs(await readDB());
    const missing = [...Object.keys(INPUT), ...Object.keys(out)].filter((t) => !have.has(t));
    if (missing.length) await api(":batchUpdate", "POST", { requests: missing.map((title) => ({ addSheet: { properties: { title } } })) });

    const tabs = {} as Record<keyof typeof INPUT, Row[]>;
    for (const name of Object.keys(INPUT) as (keyof typeof INPUT)[]) {
      const values = (await api<{ values?: Row[] }>(`/values/${encodeURIComponent(name)}`)).values ?? [];
      if (!values.length) await api(`/values/${encodeURIComponent(name)}!A1?valueInputOption=RAW`, "PUT", { values: [INPUT[name]] });
      else if (values[0].join("|").toLowerCase() !== INPUT[name].join("|")) throw new Error(`The columns on the ${name} tab were changed. Expected: ${INPUT[name].join(", ")}.`);
      tabs[name] = values.slice(1);
    }
    // An emptied tab is treated as a mistake, not as "delete everything".
    const { sheetState } = await readDB();
    if (sheetState?.sheetId === cfg.sheetId && sheetState.ids.some((i) => i.startsWith("pu_")) && !tabs.Purchases.length) throw new Error("The Purchases tab is empty. Restore it from version history before syncing.");

    const result = await mutate((db) => pull(db, tabs, cfg.sheetId));
    // RAW: text from web forms can never turn into a formula.
    for (const { range, value } of result.ids) await api(`/values/${range}?valueInputOption=RAW`, "PUT", { values: [[value]] });
    for (const name of ["Products", "Purchases"] as const)
      if (result.append[name].length) await api(`/values/${name}:append?valueInputOption=RAW`, "POST", { values: result.append[name] });
    const write = async (name: string, values: Row[]) => {
      await api(`/values/${encodeURIComponent(name)}:clear`, "POST", {});
      await api(`/values/${encodeURIComponent(name)}!A1?valueInputOption=RAW`, "PUT", { values });
    };
    await write("Shelf counts", [INPUT["Shelf counts"], ...result.counts]);
    for (const [name, values] of Object.entries(outputs(await readDB()))) await write(name, values);
    const message = result.skipped.length ? `Synced. Skipped ${result.skipped.slice(0, 5).join(", ")}: check those rows.` : "Synced.";
    await mutate((db) => { db.sheet = { at: new Date().toISOString(), ok: true, message }; });
    return { ok: true, message };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Sync failed.";
    await mutate((db) => { db.sheet = { at: new Date().toISOString(), ok: false, message }; });
    return { ok: false, message };
  } finally {
    running = false;
  }
}
