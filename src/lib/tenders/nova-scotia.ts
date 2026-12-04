/**
 * Nova Scotia "Awarded Public Tenders" → past public contracts.
 *
 * The whole NS public sector (province, Halifax, Cape Breton, the housing
 * agency, school regions, health) — 2,000+ awards a year, published monthly
 * under the Open Government Licence – Nova Scotia (commercial reuse with
 * attribution). Awards only: there is no NS open-tender feed.
 *
 * The dataset has no per-notice link, so listings point at the provincial
 * procurement portal. Some "amounts" are unit rates ($1, $20 per hour); a
 * value under $1,000 is shown as "value not disclosed" rather than printed
 * as if it were the contract total.
 */
import type { TenderInsert } from "./canadabuys";
import { CIVIL, EXCLUDE, RULES, clean, slugify } from "./shared";
import { parseCsv } from "./csv";
import { OGL_NS_ATTRIBUTION } from "./sources";
import { addDays } from "../alerts/saved";

export const NS_AWARDS_URL = "https://data.novascotia.ca/api/views/m6ps-8j6u/rows.csv?accessType=DOWNLOAD";
const NS_AWARDS_API_URL = "https://data.novascotia.ca/resource/m6ps-8j6u.json";
const NS_API_ROW_LIMIT = 10_000;
const AWARD_COLUMNS = ["tender_id", "tender_description", "vendor", "awarded_date", "awarded_amount", "entity", "service", "construction"] as const;
export const NS_PORTAL_URL = "https://procurement-portal.novascotia.ca/";
export const NS_AWARD_WINDOW_DAYS = 365;

export type NsRow = Record<string, string>;

/** "2026/09/11" → "2026-09-11" */
function iso(s: string | undefined): string {
  return (s ?? "").trim().replace(/\//g, "-").slice(0, 10);
}

export function classifyNsAward(r: NsRow, today: string): string[] {
  if (r.SERVICE !== "Y" && r.CONSTRUCTION !== "Y") return [];
  const awarded = iso(r.AWARDED_DATE);
  const cutoff = addDays(today, -NS_AWARD_WINDOW_DAYS);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(awarded) || awarded > today || awarded < cutoff) return [];
  if (!(r.VENDOR ?? "").trim()) return [];
  const title = (r.TENDER_DESCRIPTION ?? "").toLowerCase();
  if (!title || EXCLUDE.test(title) || CIVIL.test(title)) return [];
  return RULES.filter(([, p]) => p.test(title)).map(([slug]) => slug).slice(0, 3);
}

export function nsAwardToRfpInsert(r: NsRow, _today?: string): TenderInsert | null {
  const id = (r.TENDER_ID ?? "").trim();
  const title = clean(r.TENDER_DESCRIPTION ?? "");
  const vendor = clean(r.VENDOR ?? "");
  const awarded = iso(r.AWARDED_DATE);
  if (!id || !title || !vendor || !awarded) return null;
  const amount = Number(r.AWARDED_AMOUNT) || 0;
  const value = amount >= 1000 ? `$${Math.round(amount).toLocaleString("en-CA")} CAD` : null;
  const entity = clean(r.ENTITY ?? "") || "a Nova Scotia public body";
  const when = new Date(`${awarded}T00:00:00Z`).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const headline = `Awarded ${when} to ${vendor}${value ? ` — ${value}` : " — value not disclosed"}.`;
  return {
    title: title.length > 180 ? `${title.slice(0, 177)}…` : title,
    slug: `${slugify(title).slice(0, 60)}-nsa-${slugify(id)}`.replace(/-+/g, "-"),
    summary: `${headline} Past public contract from ${entity}.`,
    scope: [headline, `Tender ${id} · ${entity}`].join("\n\n"),
    requirements: null,
    province: "Nova Scotia",
    deadline: awarded,
    submission_instructions:
      "This contract has already been awarded — it's listed so trades can see who wins this kind of work and " +
      "what it sells for. It did not go through PMRFP.",
    contact_name: null,
    contact_email: null,
    contact_phone: null,
    contact_visibility: "public_contact",
    source_type: "public_source",
    // No per-tender link in the data; the portal is the official place, and
    // the fragment keeps each row's source_url unique.
    source_url: `${NS_PORTAL_URL}#tender-${encodeURIComponent(id)}`,
    source_notes: `Nova Scotia tender ${id} · ${entity} · ${vendor}. ${OGL_NS_ATTRIBUTION}`,
    status: "published",
    is_demo: false,
    published_at: `${awarded}T00:00:00Z`,
  };
}

export async function fetchNsAwards(today: string): Promise<NsRow[]> {
  const options = {
    cache: "no-store",
    headers: { "User-Agent": "PMRFP-TenderFeed/1.0 (+https://pmrfp.com)" },
  } as const;
  try {
    const res = await fetch(NS_AWARDS_URL, { ...options, signal: AbortSignal.timeout(30_000) });
    if (res.ok) {
      const rows = parseCsv(await res.text());
      if (rows.length && AWARD_COLUMNS.every(column => column.toUpperCase() in rows[0])) return rows;
    }
  } catch {
    // The official API can still serve the same dataset when the export fails.
  }
  const url = new URL(NS_AWARDS_API_URL);
  url.searchParams.set("$select", AWARD_COLUMNS.join(","));
  url.searchParams.set("$where", `awarded_date >= '${addDays(today, -NS_AWARD_WINDOW_DAYS)}T00:00:00' AND awarded_date < '${addDays(today, 1)}T00:00:00'`);
  url.searchParams.set("$order", ":id");
  url.searchParams.set("$limit", String(NS_API_ROW_LIMIT));
  const res = await fetch(url, { ...options, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Nova Scotia awards fallback failed: HTTP ${res.status}`);
  const rows: unknown = await res.json();
  if (!Array.isArray(rows) || !rows.length || rows.length >= NS_API_ROW_LIMIT ||
      !rows.every(row => row && typeof row.tender_id === "string" && typeof row.awarded_date === "string") ||
      !rows.some(row => typeof row.vendor === "string" && typeof row.tender_description === "string")) {
    throw new Error("Nova Scotia awards fallback returned an incomplete snapshot");
  }
  return rows.map(row => Object.fromEntries(AWARD_COLUMNS.map(column => [column.toUpperCase(), String(row[column] ?? "")])));
}
