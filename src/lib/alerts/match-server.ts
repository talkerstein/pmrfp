import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDemoMode, type SessionContext } from "@/lib/access/access";
import { customerAppAuthority } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { getBoardRows } from "@/lib/data/board-snapshot";
import { closingDayPassed, localDays } from "@/lib/data/closing-day";
import { listRfps } from "@/lib/data/rfps";
import { getTaxonomyRows } from "@/lib/data/taxonomy";
import type { RfpListItem } from "@/lib/data/types";
import type { RegionNode } from "@/lib/data/region-tree";
import { DEMO_CATEGORIES, DEMO_REGIONS, DEMO_RFPS, DEMO_VENDORS } from "@/lib/demo-data";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import type { CountryCode } from "@/lib/visitor-geo";
import { listingCountry, regionCountryMap } from "./country";
import { companyMatches, matchProfile, type OpenTender } from "./match";

export interface MatchedTender {
  item: RfpListItem;
  /** Why it matched: the company's trade names (as stored; translate with i18n/terms). */
  trades: string[];
  /** The company's region that covers it; null when the tender has no region. */
  region: string | null;
}

/**
 * What the dashboard can honestly say about a company's matches:
 *  - ready: every open tender in its country that matches (closing soonest
 *    first); `matches.length` is the true count, 0 included. `criteria` is
 *    how many trades and regions it saved (the dashboard's "bid criteria").
 *  - needs_profile: it has no trades or no regions saved, so nothing can
 *    match yet. Show a prompt, never a 0.
 *  - unavailable: something could not be read. Show nothing.
 */
export type CompanyMatches =
  | { state: "ready"; country: CountryCode; matches: MatchedTender[]; criteria: { trades: number; regions: number } }
  | { state: "needs_profile"; missing: { trades: boolean; regions: boolean } }
  | { state: "unavailable" };

interface Selections {
  categoryIds: string[];
  regionIds: string[];
}

interface BoardSource {
  tenders: (Omit<OpenTender, "country"> & { province: string | null })[];
  regions: (RegionNode & { name: string; country?: string | null })[];
  tradeNames: Map<string, string>;
}

const UNAVAILABLE: CompanyMatches = { state: "unavailable" };

/**
 * The open tenders in `country` that match the signed-in company, by the
 * same rule as the daily alert email (lib/alerts/match). Reads D1 on the
 * live server, Supabase on the legacy path, sample data in demo mode.
 * Never throws.
 */
export async function loadCompanyMatches(
  session: SessionContext,
  country: CountryCode,
  now: Date = new Date(),
): Promise<CompanyMatches> {
  const org = session.organization;
  if (!org) return UNAVAILABLE;
  try {
    const demo = isDemoMode();
    const saved = demo
      ? demoSelections(org.slug)
      : isVpsLiveCustomerAuth()
        ? await nativeSelections(org.id, session.userId)
        : isSupabaseConfigured()
          ? await legacySelections(await createClient(), org.id)
          : null;
    if (!saved) return UNAVAILABLE;
    if (!saved.categoryIds.length || !saved.regionIds.length) {
      return { state: "needs_profile", missing: { trades: !saved.categoryIds.length, regions: !saved.regionIds.length } };
    }

    const [source, items] = await Promise.all([demo ? demoBoard() : liveBoard(), listRfps()]);
    const byRegion = regionCountryMap(source.regions);
    const profile = matchProfile(saved.categoryIds, saved.regionIds, source.regions, byRegion);
    const tenders = source.tenders.map((t) => ({ ...t, country: listingCountry(t, byRegion) }));
    const dayIn = localDays(now);
    const matched = companyMatches(tenders, profile, {
      country,
      // The latest clock there is: nothing that is still open somewhere is dropped here.
      today: dayIn("Hawaii"),
      ownRegionIds: new Set(saved.regionIds),
      parentOf: new Map(source.regions.map((r) => [r.id, r.parent_id ?? null])),
    });

    const itemBySlug = new Map(items.map((i) => [i.slug, i]));
    const regionName = new Map(source.regions.map((r) => [r.id, r.name]));
    const matches: MatchedTender[] = [];
    for (const m of matched) {
      const item = itemBySlug.get(m.tender.slug);
      // Both come from the same board snapshot; a card we can't draw isn't counted either.
      if (!item) continue;
      // Over where the job is: the board calls it closed too (the same rule as lib/data/rfps).
      if (closingDayPassed(m.tender.deadline, m.tender.province, dayIn)) continue;
      matches.push({
        item,
        trades: m.tradeIds.map((id) => source.tradeNames.get(id)).filter((n): n is string => Boolean(n)),
        region: m.regionId ? regionName.get(m.regionId) ?? null : null,
      });
    }
    // What the company saved, as it ticked it (a province and its cities each count).
    return { state: "ready", country, matches, criteria: { trades: saved.categoryIds.length, regions: saved.regionIds.length } };
  } catch (e) {
    console.warn("[matches] unavailable", e instanceof Error ? e.message : e);
    return UNAVAILABLE;
  }
}

/**
 * The company's saved trades and regions on the live server, read only for
 * an active member of that company (no row at all otherwise, which is
 * "unavailable", not "no trades").
 */
export async function nativeSelections(orgId: string, userId: string): Promise<Selections | null> {
  const row = await vpsAppDatabase().prepare(`SELECT
      (SELECT json_group_array(category_id) FROM organization_categories WHERE organization_id=?) AS categories,
      (SELECT json_group_array(region_id) FROM organization_regions WHERE organization_id=?) AS regions
    WHERE EXISTS(SELECT 1 FROM organization_members m JOIN users_profile u ON u.id=m.user_id
      WHERE m.organization_id=? AND m.user_id=? AND u.status='active') AND ${customerAppAuthority}`)
    .bind(orgId, orgId, orgId, userId).first<{ categories: string; regions: string }>();
  if (!row) return null;
  return { categoryIds: idList(row.categories), regionIds: idList(row.regions) };
}

function idList(json: string | null): string[] {
  const parsed: unknown = JSON.parse(json ?? "[]");
  return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
}

async function legacySelections(supabase: SupabaseClient, orgId: string): Promise<Selections | null> {
  const [cats, regs] = await Promise.all([
    supabase.from("organization_categories").select("category_id").eq("organization_id", orgId),
    supabase.from("organization_regions").select("region_id").eq("organization_id", orgId),
  ]);
  if (cats.error || regs.error) return null;
  return {
    categoryIds: ((cats.data ?? []) as { category_id: string }[]).map((c) => c.category_id),
    regionIds: ((regs.data ?? []) as { region_id: string }[]).map((r) => r.region_id),
  };
}

/** Every published listing on the shared board snapshot (D1 on the live server), plus the region tree and trade names. */
async function liveBoard(): Promise<BoardSource> {
  const [rows, regions, trades] = await Promise.all([
    getBoardRows(),
    getTaxonomyRows("regions"),
    getTaxonomyRows("trade_categories"),
  ]);
  return {
    // The email never sends sample rows (is_demo=0); neither does this.
    tenders: rows.filter((r) => !r.isDemo).map((r) => ({
      slug: r.slug,
      categoryIds: r.categoryIds,
      regionId: r.regionId,
      province: r.province,
      deadline: r.deadline,
      sourceType: r.sourceType,
    })),
    regions: regions.map((r) => ({ id: r.id, parent_id: r.parent_id ?? null, slug: r.slug, name: r.name, country: r.country ?? null })),
    tradeNames: new Map(trades.map((t) => [t.id, t.name])),
  };
}

/** Demo mode (no backend): the sample company and sample tenders, keyed by slug. */
function demoSelections(orgSlug: string): Selections {
  const vendor = DEMO_VENDORS.find((v) => v.slug === orgSlug);
  return { categoryIds: vendor?.categories ?? [], regionIds: vendor?.regions ?? [] };
}

function demoBoard(): BoardSource {
  return {
    tenders: DEMO_RFPS.map((r) => ({
      slug: r.slug,
      categoryIds: [r.category],
      regionId: r.region,
      province: r.province,
      deadline: r.deadline,
      sourceType: null,
    })),
    regions: DEMO_REGIONS.map((r) => ({ id: r.slug, parent_id: null, name: r.name, country: "Canada" })),
    tradeNames: new Map(DEMO_CATEGORIES.map((c) => [c.slug, c.name])),
  };
}
