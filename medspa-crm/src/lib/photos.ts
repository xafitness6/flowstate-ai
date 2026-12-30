// Treatment photos live outside the main state document: one row (or file) each.
import { promises as fs } from "node:fs";
import path from "node:path";
import { d1, onWorkers } from "./store";

const dir = () => path.join(process.cwd(), ".data", "photos");
const table = "CREATE TABLE IF NOT EXISTS medspa_photo (id TEXT PRIMARY KEY, data TEXT NOT NULL)";

export async function savePhoto(id: string, dataUrl: string) {
  if (onWorkers()) {
    const db = await d1();
    await db.prepare(table).run();
    await db.prepare("INSERT INTO medspa_photo (id, data) VALUES (?, ?)").bind(id, dataUrl).run();
    return;
  }
  await fs.mkdir(dir(), { recursive: true });
  await fs.writeFile(path.join(dir(), id), dataUrl);
}

export async function readPhoto(id: string): Promise<string | null> {
  if (!/^ph_[\w-]+$/.test(id)) return null;
  if (onWorkers()) {
    const db = await d1();
    await db.prepare(table).run();
    return (await db.prepare("SELECT data FROM medspa_photo WHERE id = ?").bind(id).first<{ data: string }>())?.data ?? null;
  }
  return fs.readFile(path.join(dir(), id), "utf8").catch(() => null);
}
