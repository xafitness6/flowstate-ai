// A signed link per appointment, so a client can confirm, move or cancel without an account.
import { createHmac, timingSafeEqual } from "node:crypto";
import { sessionSecret } from "./env";

const mac = (id: string) => createHmac("sha256", sessionSecret()).update(`visit:${id}`).digest("base64url").slice(0, 32);
export const visitToken = (id: string) => `${id}~${mac(id)}`;
export function visitId(token: string) {
  const [id, given = ""] = decodeURIComponent(token).split("~");
  const good = mac(id);
  return given.length === good.length && timingSafeEqual(Buffer.from(given), Buffer.from(good)) ? id : null;
}
