/**
 * Money as the command center writes it. Pure and client-safe (the revenue
 * calculator uses it too).
 */

/** "CA$1,234" or "CA$41.50" (cents only when there are any). Other currencies get their code. */
export function formatMoney(amount: number, currency = "CAD"): string {
  const whole = Math.abs(amount - Math.round(amount)) < 0.005;
  const text = amount.toLocaleString("en-CA", { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
  if (currency === "CAD") return `CA$${text}`;
  if (currency === "USD") return `US$${text}`;
  return `${text} ${currency}`;
}

/** Each currency on its own, never added together: "CA$250 and US$200". */
export function formatByCurrency(map: Record<string, number>): string {
  const parts = Object.entries(map).filter(([, v]) => v > 0)
    .sort(([a], [b]) => (a === "CAD" ? -1 : b === "CAD" ? 1 : a.localeCompare(b)))
    .map(([currency, v]) => formatMoney(v, currency));
  return parts.length ? parts.join(" and ") : formatMoney(0);
}
