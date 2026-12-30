// Booking replacement checks, driven through a real browser. Starts its own app server on port 3202.
// Rebuilds the local demo data, so run it against local data only.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = "http://localhost:3202", KEY = "test-connector-key-0123456789";
rmSync(".data", { recursive: true, force: true });
const app = spawn("npx", ["next", "dev", "--port", "3202"], { detached: true, stdio: "ignore", env: { ...process.env, MEDSPA_CONNECTOR_KEY: KEY } });
const step = (s) => console.log("ok -", s);
let browser;
try {
  for (let i = 0; ; i++) {
    if ((await fetch(`${BASE}/login`).catch(() => null))?.ok) break;
    if (i > 90) throw new Error("app did not answer");
    await new Promise((r) => setTimeout(r, 1000));
  }
  browser = await chromium.launch();
  const login = async (who) => {
    const page = await (await browser.newContext()).newPage();
    page.setDefaultTimeout(60000);
    await page.goto(`${BASE}/login`);
    await page.fill("input[name=email]", `${who}@glow.demo`);
    await page.fill("input[name=password]", "glow-demo");
    await page.click("form button");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
    return page;
  };
  const owner = await login("owner");
  const submit = async (page, locator) => { await locator.click(); await page.waitForURL(/[?&](ok|error)=/); };

  // Setup: hours, rooms, a shift and time off change what online booking offers.
  const pub = await (await browser.newContext()).newPage();
  pub.setDefaultTimeout(60000);
  const date = new Date(Date.now() + 9 * 86400_000);
  while ([0, 1].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1);
  const day = date.toISOString().slice(0, 10);
  await pub.goto(`${BASE}/book?date=${day}`);
  const times = () => pub.locator("input[name=start]").count();
  const before = await times();
  assert.ok(before > 0, "no open times to start with");
  const locId = await pub.locator("input[type=hidden][name=locationId]").inputValue();

  await owner.goto(`${BASE}/setup?loc=${locId}`);
  const people = await owner.locator("select[name=staffId] option").evaluateAll((o) => o.map((x) => x.value));
  for (const id of people) {
    await owner.goto(`${BASE}/setup?loc=${locId}`);
    await owner.selectOption("select[name=staffId]", id);
    await owner.fill("input[name=from]", day);
    await submit(owner, owner.getByRole("button", { name: "Block time" }));
  }
  await pub.reload();
  assert.equal(await times(), 0);
  step("time off for every provider leaves no open times that day");
  for (let i = 0; i < people.length; i++) {
    await owner.goto(`${BASE}/setup?loc=${locId}`);
    await submit(owner, owner.getByRole("button", { name: "Remove" }).first());
  }
  await owner.goto(`${BASE}/setup?loc=${locId}`);
  const addName = "Test Facial With Cleanup";
  const fresh = owner.locator("form", { has: owner.getByRole("button", { name: "Add service" }) });
  await fresh.locator("input[name=name]").fill(addName);
  await fresh.locator("input[name=minutes]").fill("60");
  await fresh.locator("input[name=buffer]").fill("15");
  await submit(owner, fresh.getByRole("button"));
  await pub.goto(`${BASE}/book?date=${day}`);
  assert.equal(await pub.locator("select[name=service] option", { hasText: addName }).count(), 1);
  step("a new service with clean-up time is bookable online");

  // A client books, then manages the visit from their own link.
  await pub.goto(`${BASE}/book?date=${day}`);
  await pub.fill("input[name=name]", "Riley Replace");
  await pub.fill("input[name=phone]", "9055550142");
  await pub.getByRole("button", { name: "Confirm booking" }).click();
  assert.equal(new URL(pub.url()).pathname, "/book");
  assert.equal(await pub.getByText("You're booked").count(), 0);
  step("cannot book without accepting the cancellation policy");
  await pub.check("input[name=policy]");
  await pub.getByRole("button", { name: "Confirm booking" }).click();
  await pub.getByRole("link", { name: "Confirm, move or cancel this visit" }).click();
  await pub.waitForURL(/\/visit\//);
  const link = pub.url().split("?")[0];
  await submit(pub, pub.getByRole("button", { name: "Confirm I am coming" }));
  await pub.getByText("confirmed", { exact: true }).waitFor();
  const options = await pub.locator("select[name=start] option").evaluateAll((o) => o.map((x) => x.value));
  await pub.selectOption("select[name=start]", options[options.length - 1]);
  await submit(pub, pub.getByRole("button", { name: "Move my visit" }));
  await pub.getByText("Your visit has been moved.").waitFor();
  await submit(pub, pub.getByRole("button", { name: "Cancel my visit" }));
  await pub.getByText("Your visit is cancelled.").waitFor();
  await pub.goto(`${link.slice(0, -4)}AAAA`);
  await pub.getByText("This link is not valid").waitFor();
  step("client confirms, moves and cancels from a signed link; a tampered link is refused");

  // Waitlist
  const desk = await login("frontdesk1");
  await desk.goto(`${BASE}/desk`);
  const who = await desk.locator("select[name=clientId]").inputValue();
  assert.ok(who);
  await submit(desk, desk.getByRole("button", { name: "Add to waitlist" }));
  await desk.goto(`${BASE}/desk`);
  await submit(desk, desk.getByRole("button", { name: "Book it" }).first());
  assert.ok(desk.url().includes("ok="), desk.url());
  step("front desk adds to the waitlist and books the first opening");
  for (const path of ["/import", "/export/clients"]) {
    const res = await desk.goto(`${BASE}${path}`);
    assert.ok(res.status() === 404 || !new URL(desk.url()).pathname.startsWith(path), path);
  }
  step("front desk cannot import or export");

  // Import from an old system, twice.
  const csv = "First Name,Last Name,Mobile,Email,SMS Consent\nAna,Import,(905) 555-0171,ana@example.com,yes\nBo,\"Import, Jr\",905-555-0172,,\nNo,Phone,,,\n";
  writeFileSync(".data/import.csv", csv);
  const load = async (button) => {
    await owner.goto(`${BASE}/import`);
    await owner.waitForLoadState("networkidle");
    await owner.setInputFiles("input[name=file]", ".data/import.csv");
    await owner.getByRole("button", { name: button }).click();
    return owner.locator("section[aria-live] h2").textContent();
  };
  assert.match(await load("Check the file"), /^2 to add · 0 already here · 1 skipped/);
  assert.match(await load("Check the file"), /^2 to add/);
  assert.match(await load("Import"), /^2 to add/);
  assert.match(await load("Import"), /^0 to add · 2 already here/);
  step("import previews without saving, saves once, and a second run adds nothing");
  const csvOut = await owner.request.get(`${BASE}/export/clients`);
  assert.ok((await csvOut.text()).includes('"Bo Import, Jr",+19055550172'));
  step("owner exports clients");

  // Connector
  const send = (body, key = KEY) => fetch(`${BASE}/api/connector`, { method: "POST", headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) });
  assert.equal((await send({ source: "oldsys" }, "wrong")).status, 401);
  const rows = (await (await owner.request.get(`${BASE}/export/appointments`)).text()).split("\r\n");
  const [, , location, service, provider] = rows.slice(1).find((r) => !r.includes('"')).split(",");
  const visit = { id: "a1", clientId: "c1", location, service, provider, start: `${day}T15:00:00-05:00`, status: "booked" };
  const feed = { source: "oldsys", clients: [{ id: "c1", name: "Cleo Connector", phone: "9055550199", location }], appointments: [visit], window: { from: `${day}T00:00:00-05:00`, to: `${day}T23:59:00-05:00` } };
  const first = await (await send(feed)).json();
  assert.equal(first.added, 2, JSON.stringify(first));
  assert.ok(!first.drift.some((d) => d.startsWith("oldsys:")), JSON.stringify(first.drift));
  const again = await (await send(feed)).json();
  assert.deepEqual([again.added, again.updated, again.unchanged], [0, 0, 2]);
  const moved = await (await send({ ...feed, appointments: [{ ...visit, start: `${day}T16:00:00-05:00` }] })).json();
  assert.equal(moved.updated, 1);
  const gone = await (await send({ ...feed, appointments: [] })).json();
  assert.ok(gone.drift.includes("oldsys:a1: here but no longer in oldsys"), JSON.stringify(gone.drift));
  const bad = await (await send({ source: "oldsys", appointments: [{ ...visit, id: "a2", start: `${day}T15:00:00` }] })).json();
  assert.match(bad.rejected[0], /UTC offset/);
  await desk.goto(`${BASE}/desk`);
  await desk.getByText("could not be taken").waitFor();
  step("connector adds, updates, never duplicates, and reports what does not match");

  // Commission and phone layout
  await owner.goto(`${BASE}/pay`);
  await owner.locator("input[name=rate]").first().fill("22.5");
  await submit(owner, owner.getByRole("button", { name: "Save" }).first());
  await owner.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/desk", "/setup", "/import", "/pay", "/connections"]) {
    await owner.goto(`${BASE}${path}`);
    const wide = await owner.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(wide <= 390, `${path} scrolls sideways (${wide}px)`);
  }
  await pub.setViewportSize({ width: 390, height: 844 });
  await pub.goto(link);
  assert.ok((await pub.evaluate(() => document.documentElement.scrollWidth)) <= 390);
  step("commission saves; new screens fit a phone");
  console.log("replacement checks passed");
} finally {
  await browser?.close();
  process.kill(-app.pid);
}
