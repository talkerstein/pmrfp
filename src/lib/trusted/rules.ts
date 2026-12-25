/**
 * Trusted-trades pages: a realtor's (or property manager's) shareable list of
 * PMRFP trades. Pure rules here; reads in ./data, writes in ./actions.
 */

/** Trades a free list can hold. Realtor Pro is unlimited. */
export const FREE_LIMIT = 5;

/** Roles that own a trusted-trades page (buyers, never trades). */
export const TRUSTED_ROLES = ["real_estate_agent", "property_manager"] as const;

const HANDLE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const RESERVED = new Set(["new", "edit", "admin", "api", "pmrfp", "settings", "trusted", "about", "help"]);

/** Lower-case, dash-separated, 3–40 chars; null when it can't be made valid or is reserved. */
export function normalizeHandle(raw: string): string | null {
  const h = raw
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return HANDLE.test(h) && !RESERVED.has(h) ? h : null;
}

/** First handle to try for a new page: the person's name, else their company. */
export function handleFromName(name: string | null | undefined, fallback: string | null | undefined): string {
  return normalizeHandle(name ?? "") ?? normalizeHandle(fallback ?? "") ?? "my-trusted-trades";
}

export function canAddTrade(count: number, pro: boolean): boolean {
  return pro || count < FREE_LIMIT;
}

/** A lapsed Pro list keeps its trades but shows only the free number publicly. */
export function visibleTrades<T>(items: T[], pro: boolean): T[] {
  return pro ? items : items.slice(0, FREE_LIMIT);
}

/**
 * The owner's new order for their saved trades. `current` is every saved id in
 * saved order (hidden listings included); `wanted` is the ids the editor shows,
 * in the order the owner put them. The shown ids take the slots they already
 * hold between them; anything the editor doesn't show keeps its slot. Null when
 * `wanted` repeats an id or names one that isn't saved.
 */
export function applyOrder(current: string[], wanted: string[]): string[] | null {
  const want = new Set(wanted);
  if (want.size !== wanted.length || wanted.some((id) => !current.includes(id))) return null;
  let next = 0;
  return current.map((id) => (want.has(id) ? wanted[next++] : id));
}

/** A service's place in a link: "Painting & Decorating" → "painting-decorating". */
export function serviceSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * The services on a page, in the order they first appear, for the one-service
 * links. Built only from the trades handed in, so a free page never names a
 * service whose trades it doesn't show.
 */
export function servicesOf<T extends { vendor: { categories: string[] } }>(trades: T[]): { slug: string; name: string; count: number }[] {
  const out = new Map<string, { slug: string; name: string; count: number }>();
  for (const t of trades) {
    for (const slug of new Set(t.vendor.categories.map(serviceSlug))) {
      if (!slug) continue;
      const name = t.vendor.categories.find((c) => serviceSlug(c) === slug)!;
      const seen = out.get(slug);
      if (seen) seen.count++;
      else out.set(slug, { slug, name, count: 1 });
    }
  }
  return [...out.values()];
}

/** The trades that offer one service (by its link slug). */
export function tradesForService<T extends { vendor: { categories: string[] } }>(trades: T[], slug: string): T[] {
  return trades.filter((t) => t.vendor.categories.some((c) => serviceSlug(c) === slug));
}

/** "Call or text" link target: digits and a leading + only. */
export function telHref(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, "");
  return digits.replace(/\D/g, "").length >= 7 ? `tel:${digits}` : null;
}
