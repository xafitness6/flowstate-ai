// Sheet sync against a local stand-in for Google. Starts its own app server on port 3201 with a throwaway key.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { spawn } from "node:child_process";

const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const tabs = new Map([["Sheet1", []]]);
let signed = false;
const google = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const url = new URL(req.url, "http://x"), path = decodeURIComponent(url.pathname);
    const send = (j) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(j));
    if (path === "/token") {
      const [h, c, s] = new URLSearchParams(raw).get("assertion").split(".");
      signed = createVerify("RSA-SHA256").update(`${h}.${c}`).verify(publicKey, s, "base64url");
      return send({ access_token: "t" });
    }
    const body = raw ? JSON.parse(raw) : {};
    if (path.endsWith(":batchUpdate")) { for (const r of body.requests) tabs.set(r.addSheet.properties.title, []); return send({}); }
    const m = path.match(/\/values\/([^!:]+)(?:!A(\d+))?(:clear|:append)?$/);
    if (!m) return send({ sheets: [...tabs.keys()].map((title) => ({ properties: { title } })) });
    const [, name, row, op] = m;
    if (req.method === "GET") return send({ values: tabs.get(name).map((r) => r.map(String)) });
    if (op === ":clear") tabs.set(name, []);
    else if (op === ":append") tabs.get(name).push(...body.values);
    else body.values.forEach((r, i) => { const at = Number(row) - 1 + i; const old = tabs.get(name)[at] ?? []; tabs.get(name)[at] = [...r, ...old.slice(r.length)]; });
    send({});
  });
});
await new Promise((r) => google.listen(4546, "127.0.0.1", r));

const app = spawn("npx", ["next", "dev", "--port", "3201"], { detached: true, stdio: "ignore", env: { ...process.env, MEDSPA_JOBS_KEY: "k", GOOGLE_SERVICE_ACCOUNT_EMAIL: "svc@test", GOOGLE_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n"), MEDSPA_SHEET_ID: `test-${Date.now()}`, GOOGLE_API_BASE: "http://127.0.0.1:4546" } });
const sync = async () => {
  for (let i = 0; i < 90; i++) {
    const res = await fetch("http://localhost:3201/api/jobs/run", { method: "POST", headers: { authorization: "Bearer k" } }).catch(() => null);
    if (res?.ok) return (await res.json()).sheet;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("app did not answer");
};
const step = (s) => console.log("ok -", s);
try {
  const first = await sync();
  assert.equal(first.ok, true, first.message);
  assert.ok(signed);
  assert.ok(tabs.get("Products").length > 5 && tabs.get("Purchases").length > 5 && tabs.get("Stock ledger").length > 5);
  step("creates and fills every tab, signing in with the service account");

  const size = tabs.get("Purchases").length;
  await sync();
  assert.equal(tabs.get("Purchases").length, size);
  step("syncing twice adds nothing twice");

  const counts = () => tabs.get("Shelf counts");
  const botox = () => counts().find((r) => r[0] === "Buckhead" && r[1] === "Botox");
  const before = Number(botox()[2]);
  tabs.get("Purchases").push(["", "2026-12-30", "Buckhead", "Botox", "100", "$6.50", "LOT-SHEET", "", ""]);
  tabs.get("Purchases").push(["", "not a date", "Nowhere", "Botox", "5", "1", "x"]);
  const third = await sync();
  assert.match(third.message, /Skipped Purchases row/);
  assert.equal(Number(botox()[2]), before + 100);
  const added = tabs.get("Purchases").find((r) => r[6] === "LOT-SHEET");
  assert.match(added[0], /^pu_/);
  step("a purchase typed in the sheet reaches the shelf once; a bad row is reported");

  botox()[2] = 77;
  await sync();
  await sync();
  assert.equal(Number(botox()[2]), 77);
  step("a count typed in the sheet wins");

  tabs.set("Purchases", tabs.get("Purchases").filter((r) => r[6] !== "LOT-SHEET" && r[1] !== "not a date"));
  await sync();
  assert.equal(Number(botox()[2]), 0 > 77 - 100 ? 0 : 77 - 100);
  step("deleting a purchase row removes it and its stock");

  tabs.set("Purchases", [tabs.get("Purchases")[0]]);
  const wiped = await sync();
  assert.equal(wiped.ok, false);
  step("an emptied tab is refused");
  console.log("all passed");
} finally {
  process.kill(-app.pid);
  google.close();
}
