export const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
export const compact = (n: number) =>
  n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}k` : money(n);
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const label = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const digits = (phone: string) => phone.replace(/\D/g, "").slice(-10);
