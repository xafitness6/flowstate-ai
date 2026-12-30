// Appointment deposits through Stripe Checkout (hosted page, so card data never touches this app).
import { stripe } from "./env";

export async function depositCheckout(o: { appointmentId: string; label: string; origin: string; phone: string }) {
  const cfg = stripe();
  if (!cfg || !cfg.deposit) return null;
  const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { authorization: `Bearer ${cfg.key}`, "idempotency-key": `deposit_${o.appointmentId}` },
    body: new URLSearchParams({
      mode: "payment",
      success_url: `${o.origin}/book?done=${encodeURIComponent(`${o.label}. Deposit received.`)}`,
      cancel_url: `${o.origin}/book?done=${encodeURIComponent(`${o.label}. No deposit was taken.`)}`,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": cfg.currency,
      "line_items[0][price_data][unit_amount]": String(cfg.deposit * 100),
      "line_items[0][price_data][product_data][name]": "Appointment deposit",
      "metadata[appointment_id]": o.appointmentId,
    }),
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  const json = res?.ok ? ((await res.json()) as { url?: string }) : null;
  return json?.url ? { url: json.url, amount: cfg.deposit } : null;
}
