import { timingSafeEqual } from "node:crypto";
import { jobsKey } from "@/lib/env";
import { runJobs } from "@/lib/jobs";

export async function POST(req: Request) {
  const key = jobsKey();
  const given = Buffer.from(req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "");
  if (!key || given.length !== Buffer.byteLength(key) || !timingSafeEqual(given, Buffer.from(key)))
    return Response.json({ error: "unauthorized" }, { status: 401 });
  return Response.json(await runJobs());
}
