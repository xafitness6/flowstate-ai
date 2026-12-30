import { timingSafeEqual } from "node:crypto";
import { applyFeed, MAX_RECORDS, type Feed } from "@/lib/connector";
import { connectorKey } from "@/lib/env";
import { mutate } from "@/lib/store";

export async function POST(req: Request) {
  const key = connectorKey();
  if (!key) return Response.json({ error: "Connector is off." }, { status: 503 });
  const given = Buffer.from(req.headers.get("authorization") ?? ""), want = Buffer.from(`Bearer ${key}`);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const raw = await req.text();
  if (raw.length > 3_000_000) return Response.json({ error: "Send smaller batches." }, { status: 413 });
  let feed: Feed;
  try {
    feed = JSON.parse(raw);
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const lists = [feed?.clients ?? [], feed?.appointments ?? []];
  if (!/^[a-z0-9_-]{2,30}$/.test(feed?.source ?? "") || !lists.every((l) => Array.isArray(l) && l.every((r) => r && typeof r === "object"))) {
    return Response.json({ error: "Send { source, clients?, appointments?, window? }." }, { status: 400 });
  }
  if (lists[0].length + lists[1].length > MAX_RECORDS) return Response.json({ error: "Send smaller batches." }, { status: 413 });
  const report = await mutate((db) => {
    const r = applyFeed(db, feed);
    db.audit.push({ at: r.at, who: `connector:${feed.source}`, what: `added ${r.added}, updated ${r.updated}, rejected ${r.rejected.length}, mismatched ${r.drift.length}` });
    return r;
  });
  return Response.json(report);
}
