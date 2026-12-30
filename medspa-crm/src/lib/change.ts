// Shared by the server action files. Not itself an action file.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { DB, Staff } from "./types";
import { home, requireArea, type Area } from "./auth";
import { mutate } from "./store";
import { BookingError } from "./booking";

export const f = (d: FormData, k: string) => String(d.get(k) ?? "").trim().slice(0, 1000);
export const num = (d: FormData, k: string) => {
  const n = Number(f(d, k));
  if (!f(d, k) || !Number.isFinite(n) || n < 0) throw new BookingError(`Enter a valid number for ${k}.`);
  return n;
};
export const must = (ok: unknown, message = "You do not have access to that.") => {
  if (!ok) throw new BookingError(message);
};

/** Authorize, apply one change, record it, and return to the page with a result message. */
export async function change(area: Area, form: FormData, fn: (db: DB, user: Staff) => string) {
  const { user } = await requireArea(area);
  const back = /^\/(?!\/)[\w\-/?=&%.]*$/.test(f(form, "back")) ? f(form, "back") : home(user.role);
  let key = "ok", message: string;
  try {
    message = await mutate((db) => {
      const what = fn(db, user);
      db.audit.push({ at: new Date().toISOString(), who: user.email, what });
      return "Saved.";
    });
  } catch (e) {
    if (!(e instanceof BookingError)) throw e;
    key = "error";
    message = e.message;
  }
  revalidatePath("/", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(message)}`);
}
