/**
 * OPEN DATA: the public "who's building" pages (/building-permits and
 * /building-permits/<city>). Rishon, Dec 7 2026: "max value, max SEO". The
 * weekly permit import (lib/open-data/permits.ts) already keeps every permit
 * of $5,000+ from the last 24 months whose contractor is a business; until
 * now those rows only showed in a small block on trade x city pages that
 * mostly don't exist. These pages show them in full, one page per city.
 *
 * What a row carries is decided by the importer, not here: a business name,
 * the declared value, the issue date and a structured work type. No address,
 * owner, applicant or free-text description is ever stored, so none can show.
 */
import { unstable_cache } from "next/cache";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import type { D1Binding } from "@/lib/d1/contracts";
import { customerAppAuthority } from "../../../workers/d1-api/customer-signup";
import { ARCGIS_CITIES } from "./arcgis-permits";
import { SOCRATA_CITIES } from "./socrata-permits";
import { REGINA_CITY, REGINA_PROVINCE, REGINA_SOURCE } from "./regina";
import { TORONTO_LEADS_CITY, TORONTO_LEADS_PROVINCE, TORONTO_LEADS_SOURCE } from "./toronto-permits";
import { REDDEER_CITY, REDDEER_PROVINCE, REDDEER_SOURCE } from "./reddeer";
import { VANCOUVER_PERMITS_SOURCE } from "./vancouver";
import { attributionForSource } from "./sources";
import { OPEN_DATA_TAG } from "./load";

const DAY = 86_400;

export interface PermitCityPage {
  slug: string;
  city: string;
  province: string;
  source: string;
}

const slugOf = (city: string) => city.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const page = (city: string, province: string, source: string): PermitCityPage => ({ slug: slugOf(city), city, province, source });

/** Every city the permit import fills (the same set as PERMIT_CITIES), west to east. */
export const PERMIT_CITY_PAGES: readonly PermitCityPage[] = [
  page("Vancouver", "British Columbia", VANCOUVER_PERMITS_SOURCE),
  ...ARCGIS_CITIES.filter((c) => c.enabled).map((c) => page(c.city, c.province, c.source)),
  ...SOCRATA_CITIES.filter((c) => c.enabled).map((c) => page(c.city, c.province, c.source)),
  page(REDDEER_CITY, REDDEER_PROVINCE, REDDEER_SOURCE),
  page(REGINA_CITY, REGINA_PROVINCE, REGINA_SOURCE),
  page(TORONTO_LEADS_CITY, TORONTO_LEADS_PROVINCE, TORONTO_LEADS_SOURCE),
];

export const PERMITS_PATH = "/building-permits";
export const permitCityPath = (c: Pick<PermitCityPage, "slug">) => `${PERMITS_PATH}/${c.slug}`;
export const permitCityBySlug = (slug: string): PermitCityPage | undefined => PERMIT_CITY_PAGES.find((c) => c.slug === slug);

/** A city page goes to Google (and the sitemap) once it lists this many permits; thinner ones are noindex. */
export const PERMIT_PAGE_MIN_ROWS = 10;
export const isPermitCityIndexable = (count: number) => count >= PERMIT_PAGE_MIN_ROWS;

export interface PermitPageRow {
  issued_on: string;
  contractor: string;
  contractor_key: string;
  value_cad: number;
  work_type: string | null;
  source: string;
}

export interface PermitContractor {
  name: string;
  permits: number;
  total: number;
  latest: string;
}

export interface PermitSummary {
  count: number;
  total: number;
  newest: string | null;
  oldest: string | null;
  /** Distinct contractor companies in the window. */
  contractorCount: number;
  /** Ranked by permits, then value (the D1 read keeps the top CITY_TOP_CONTRACTORS). */
  contractors: PermitContractor[];
  largest: PermitPageRow | null;
}

/** Contractors the city page can rank, and newest permits it lists. */
export const CITY_TOP_CONTRACTORS = 50;
export const CITY_LATEST_ROWS = 60;

/** Totals for a city and its contractors (merged on contractor_key; the newest spelling names the company). */
export function summarizePermits(rows: readonly PermitPageRow[]): PermitSummary {
  const by = new Map<string, PermitContractor>();
  let total = 0;
  let newest: string | null = null;
  let oldest: string | null = null;
  let largest: PermitPageRow | null = null;
  for (const r of rows) {
    total += r.value_cad;
    if (!newest || r.issued_on > newest) newest = r.issued_on;
    if (!oldest || r.issued_on < oldest) oldest = r.issued_on;
    if (!largest || r.value_cad > largest.value_cad) largest = r;
    const key = r.contractor_key || r.contractor.toLowerCase();
    const c = by.get(key);
    if (!c) by.set(key, { name: r.contractor, permits: 1, total: r.value_cad, latest: r.issued_on });
    else {
      c.permits += 1;
      c.total += r.value_cad;
      if (r.issued_on > c.latest) [c.latest, c.name] = [r.issued_on, r.contractor];
    }
  }
  const contractors = [...by.values()].sort((a, b) => b.permits - a.permits || b.total - a.total || a.name.localeCompare(b.name));
  return { count: rows.length, total, newest, oldest, contractorCount: contractors.length, contractors, largest };
}

export interface CityPermits {
  summary: PermitSummary;
  /** The newest CITY_LATEST_ROWS permits, newest first. */
  latest: PermitPageRow[];
  credits: string[];
}

const EMPTY: CityPermits = { summary: summarizePermits([]), latest: [], credits: [] };

/** Rows read per city on the Supabase fallback (no GROUP BY there). The live D1 path counts in SQL instead. */
const CITY_ROW_CAP = 5_000;

const ROW = "issued_on,contractor,contractor_key,CAST(value_cad AS REAL) AS value_cad,work_type,source";
const KEY = "COALESCE(NULLIF(contractor_key,''),lower(contractor))";

/**
 * One city's page from D1, counted in SQL: Calgary alone keeps ~25,000
 * permits, too many to load into a cached page. The contractor name is the
 * newest row's spelling (SQLite takes bare columns from the MAX() row).
 */
export async function readCityPermitsD1(db: D1Binding, city: string): Promise<CityPermits> {
  const where = `city=? AND ${customerAppAuthority}`;
  type Totals = { count: number; total: number | null; newest: string | null; oldest: string | null; contractorCount: number };
  const t = await db.prepare(`SELECT COUNT(*) AS count,SUM(CAST(value_cad AS REAL)) AS total,MAX(issued_on) AS newest,
      MIN(issued_on) AS oldest,COUNT(DISTINCT ${KEY}) AS contractorCount FROM permit_leads WHERE ${where}`).bind(city).first<Totals>();
  if (!t || !Number(t.count)) return EMPTY;
  const contractors = (await db.prepare(`SELECT contractor AS name,COUNT(*) AS permits,SUM(CAST(value_cad AS REAL)) AS total,MAX(issued_on) AS latest
      FROM permit_leads WHERE ${where} GROUP BY ${KEY} ORDER BY permits DESC,total DESC,name LIMIT ?`).bind(city, CITY_TOP_CONTRACTORS)
    .all<PermitContractor>()).results.map((c) => ({ ...c, permits: Number(c.permits), total: Number(c.total) }));
  const num = (r: PermitPageRow) => ({ ...r, value_cad: Number(r.value_cad) });
  const largest = await db.prepare(`SELECT ${ROW} FROM permit_leads WHERE ${where} ORDER BY CAST(value_cad AS REAL) DESC,issued_on DESC,id LIMIT 1`)
    .bind(city).first<PermitPageRow>();
  const latest = (await db.prepare(`SELECT ${ROW} FROM permit_leads WHERE ${where} ORDER BY issued_on DESC,CAST(value_cad AS REAL) DESC,id LIMIT ?`)
    .bind(city, CITY_LATEST_ROWS).all<PermitPageRow>()).results.map(num);
  const sources = (await db.prepare(`SELECT DISTINCT source FROM permit_leads WHERE ${where}`).bind(city).all<{ source: string }>()).results;
  return {
    summary: {
      count: Number(t.count),
      total: Number(t.total ?? 0),
      newest: t.newest,
      oldest: t.oldest,
      contractorCount: Number(t.contractorCount),
      contractors,
      largest: largest ? num(largest) : null,
    },
    latest,
    credits: [...new Set(sources.map((x) => attributionForSource(x.source)).filter((c): c is string => Boolean(c)))],
  };
}

/** One city's permits in the 24-month window: totals, top contractors, newest rows. Empty without a database. */
export const loadCityPermits = (city: string): Promise<CityPermits> => {
  const native = isVpsLiveCustomerAuth();
  if (!PERMIT_CITY_PAGES.some((c) => c.city === city) || (!native && !isServiceConfigured())) return Promise.resolve(EMPTY);
  return unstable_cache(
    async (): Promise<CityPermits> => {
      if (native) return readCityPermitsD1(vpsAppDatabase(), city);
      const data = (await createServiceClient()
        .from("permit_leads")
        .select("issued_on,contractor,contractor_key,value_cad,work_type,source")
        .eq("city", city)
        .order("issued_on", { ascending: false })
        .order("value_cad", { ascending: false })
        .limit(CITY_ROW_CAP)
        .returns<PermitPageRow[]>()).data;
      const rows = (data ?? []).map((r) => ({ ...r, value_cad: Number(r.value_cad) }));
      const credits = [...new Set(rows.map((r) => attributionForSource(r.source)).filter((c): c is string => Boolean(c)))];
      return { summary: summarizePermits(rows), latest: rows.slice(0, CITY_LATEST_ROWS), credits };
    },
    ["open-data", "permit-page-v2", city, String(native)],
    { revalidate: DAY, tags: [OPEN_DATA_TAG] },
  )();
};

export interface PermitCityStat extends PermitCityPage {
  count: number;
  total: number;
  newest: string | null;
}

/** Count, total value and newest permit for every city (the index page and the sitemap). */
export const loadPermitCityStats = (): Promise<PermitCityStat[]> => {
  const native = isVpsLiveCustomerAuth();
  const blank = PERMIT_CITY_PAGES.map((c) => ({ ...c, count: 0, total: 0, newest: null }));
  if (!native && !isServiceConfigured()) return Promise.resolve(blank);
  return unstable_cache(
    async (): Promise<PermitCityStat[]> => {
      type Stat = { city: string; count: number; total: number; newest: string | null };
      let stats: Stat[];
      if (native) {
        stats = (await vpsAppDatabase().prepare(`SELECT city,COUNT(*) AS count,SUM(CAST(value_cad AS REAL)) AS total,MAX(issued_on) AS newest
          FROM permit_leads WHERE ${customerAppAuthority} GROUP BY city`).all<Stat>()).results;
      } else {
        // One read per city: PostgREST has no GROUP BY, and there are only a handful of cities.
        stats = await Promise.all(PERMIT_CITY_PAGES.map(async (c) => {
          const s = (await loadCityPermits(c.city)).summary;
          return { city: c.city, count: s.count, total: s.total, newest: s.newest };
        }));
      }
      const byCity = new Map(stats.map((s) => [s.city, s]));
      return PERMIT_CITY_PAGES.map((c) => {
        const s = byCity.get(c.city);
        return { ...c, count: Number(s?.count ?? 0), total: Number(s?.total ?? 0), newest: s?.newest ?? null };
      });
    },
    ["open-data", "permit-city-stats", String(native)],
    { revalidate: DAY, tags: [OPEN_DATA_TAG] },
  )();
};
