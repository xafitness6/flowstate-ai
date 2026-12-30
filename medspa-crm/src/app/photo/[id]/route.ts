import { canSeeLocation, currentUser } from "@/lib/auth";
import { readPhoto } from "@/lib/photos";
import { readDB } from "@/lib/store";

// Signed-in clinical staff at the treating location only.
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await readDB();
  const user = await currentUser(db);
  const chart = db.charts.find((c) => c.photoIds.includes(id));
  if (!user || user.role === "front_desk" || !chart || !canSeeLocation(user, chart.locationId)) return new Response("not found", { status: 404 });
  const match = (await readPhoto(id))?.match(/^data:(image\/jpeg);base64,(.+)$/);
  if (!match) return new Response("not found", { status: 404 });
  return new Response(Buffer.from(match[2], "base64"), { headers: { "content-type": match[1], "cache-control": "private, no-store" } });
}
