import { promises as fs } from "node:fs";
import path from "node:path";
import { cache } from "react";
import type { DB } from "./types";
import { seed } from "./seed";
import { upgrade } from "./clinicseed";

// Two drivers: Cloudflare D1 when running on Workers, otherwise a local JSON file.
// The whole demo is one versioned, gzipped document. Fine for a proof of concept, not for production.
export const onWorkers = () => globalThis.navigator?.userAgent === "Cloudflare-Workers";
export const storageKind = () => (onWorkers() ? "Cloudflare D1" : "local file");
const file = () => path.join(process.cwd(), ".data", "db.json");

type D1 = {
  prepare(sql: string): {
    bind(...v: unknown[]): { run(): Promise<{ meta: { changes: number } }>; first<T>(): Promise<T | null> };
    first<T>(): Promise<T | null>;
    run(): Promise<unknown>;
  };
};

export async function d1(): Promise<D1> {
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const db = (getCloudflareContext().env as { DB?: D1 }).DB;
  if (!db) throw new Error("D1 binding DB is missing (see wrangler.jsonc)");
  return db;
}

async function pack(data: DB) {
  const zipped = new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream("gzip"));
  return Buffer.from(await new Response(zipped).arrayBuffer()).toString("base64");
}
async function unpack(text: string): Promise<DB> {
  const stream = new Blob([Buffer.from(text, "base64")]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}

type Snapshot = { data: DB; version: number };

async function load(): Promise<Snapshot> {
  if (onWorkers()) {
    const db = await d1();
    await db.prepare("CREATE TABLE IF NOT EXISTS medspa_state (id TEXT PRIMARY KEY, version INTEGER NOT NULL, data TEXT NOT NULL)").run();
    const select = db.prepare("SELECT version, data FROM medspa_state WHERE id = 'main'");
    let row = await select.first<{ version: number; data: string }>();
    if (!row) {
      await db.prepare("INSERT OR IGNORE INTO medspa_state (id, version, data) VALUES ('main', 1, ?)").bind(await pack(seed())).run();
      row = (await select.first<{ version: number; data: string }>())!;
    }
    return { version: row.version, data: upgrade(await unpack(row.data)) };
  }
  try {
    return { data: upgrade(JSON.parse(await fs.readFile(file(), "utf8"))), version: 0 };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    const data = seed();
    await writeFile(data);
    return { data, version: 0 };
  }
}

async function writeFile(data: DB) {
  await fs.mkdir(path.dirname(file()), { recursive: true });
  await fs.writeFile(`${file()}.tmp`, JSON.stringify(data));
  await fs.rename(`${file()}.tmp`, file());
}

/** Cached per request, so a layout and its page share one load. */
export const readDB = cache(async (): Promise<DB> => (await load()).data);

let queue: Promise<unknown> = Promise.resolve();

/** Read-modify-write. `fn` may run again if another request wrote first. */
export function mutate<T>(fn: (db: DB) => T): Promise<T> {
  if (onWorkers()) return mutateD1(fn); // Workers cannot share a promise queue between requests
  const run = async () => {
    const { data } = await load();
    const result = fn(data);
    await writeFile(data);
    return result;
  };
  const next = queue.then(run, run);
  queue = next.catch(() => {});
  return next;
}

async function mutateD1<T>(fn: (db: DB) => T): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const snap = await load();
    const result = fn(snap.data);
    const res = await (await d1())
      .prepare("UPDATE medspa_state SET data = ?, version = ? WHERE id = 'main' AND version = ?")
      .bind(await pack(snap.data), snap.version + 1, snap.version)
      .run();
    if (res.meta.changes) return result;
  }
  throw new Error("Could not save: too many concurrent updates");
}

export const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
