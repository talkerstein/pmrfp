/**
 * PROPERTY INTEL: a per-visitor lookup limit kept in this server process.
 *
 * Why not lib/rate-limit.ts: its fallback path counts in Supabase, which is
 * no longer the live database on the VPS (docs/intelligence/DECISIONS.md).
 * The VPS runs one standalone Node process, so an in-memory window is exact
 * there; the per-process City-call ceiling in lookup.ts protects the City
 * either way. Pure apart from the module-level map (unit tested).
 */

const WINDOW_MS = 10 * 60 * 1000;
export const LOOKUP_LIMITS = { visitor: 12, member: 120 } as const;
const hits = new Map<string, number[]>();

export function allowLookup(key: string, member: boolean, now = Date.now()): boolean {
  const limit = member ? LOOKUP_LIMITS.member : LOOKUP_LIMITS.visitor;
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k);
  return true;
}

export function resetLookupLimits(): void {
  hits.clear();
}

/** The visitor's IP as Cloudflare saw it (cf-connecting-ip), else the proxy's headers. */
export function visitorKey(h: { get(name: string): string | null }): string {
  return h.get("cf-connecting-ip")?.trim() || h.get("x-real-ip")?.trim() || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
