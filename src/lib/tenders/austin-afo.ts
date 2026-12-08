/**
 * City of Austin open solicitations (Austin Finance Online) → PMRFP
 * public-tender feed. Rishon, Dec 7 2026: "I also want the bids ... that are
 * new, not old."
 *
 * The City lists every open solicitation on its OWN site
 * (financeonline.austintexas.gov), one server-rendered page, the category
 * named in each listing's icon. Checked Dec 7, 2026: no robots.txt on the
 * host (404), no terms of use restricting reuse (austintexas.gov links only a
 * privacy notice), 25 open solicitations, 7 construction. One page read a
 * day; no detail pages are fetched (they carry staff names, never stored).
 *
 * Kept: open listings in the Construction, Facilities and Grounds, and
 * Industrial and MRO categories whose TITLE names trade work, or Construction
 * listings whose summary names building work (general contracting). Dropped:
 * civil pipelines, stormwater, duct banks, everything else. Live run Dec 7,
 * 2026: 25 listings, 1 kept (John Trevino Jr. Metro Park, Phase I).
 *
 * Pure apart from fetchAfoSolicitations(); the cron route owns the writes.
 */
import type { TenderInsert } from "./canadabuys";
import { BUILDING_WORK, CIVIL, EXCLUDE, cap, publishedAt, slugify, tradesFor } from "./shared";
import { TENDER_UA } from "./florida-vbs";
import { htmlText } from "./local-html";
import { AUSTIN_AFO_ATTRIBUTION } from "./us-state-sources";

export { AUSTIN_AFO_ATTRIBUTION };

const BASE = "https://financeonline.austintexas.gov/afo/account_services/solicitation";
export const AFO_LIST_URL = `${BASE}/solicitations.cfm`;
export const afoDetailUrl = (sid: string) => `${BASE}/solicitation_details.cfm?sid=${sid}`;

export type AfoCategory = "construction" | "facilities" | "industrial-mro" | "other";

export interface AfoRow {
  sid: string;
  number: string;
  /** YYYY-MM-DD */
  due: string;
  title: string;
  summary: string;
  category: AfoCategory;
}

/** The category from the listing icon's title text. */
function categoryOf(iconTitle: string): AfoCategory {
  if (/^This category includes all construction/i.test(iconTitle)) return "construction";
  if (/^Facilities and Grounds/i.test(iconTitle)) return "facilities";
  if (/^Industrial and MRO/i.test(iconTitle)) return "industrial-mro";
  return "other";
}

/** "12/08/2026 at  2PM" → "2026-12-08". */
function dueDate(s: string): string {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
}

/** Every listing on the solicitation page. */
export function parseAfoList(html: string): AfoRow[] {
  const out: AfoRow[] = [];
  for (const b of html.split(/<div class="well parent">/).slice(1)) {
    const sid = /solicitation_details\.cfm\?sid=(\d+)"/.exec(b)?.[1];
    const number = /solicitation_details\.cfm\?sid=\d+">([^<]+)<\/a><\/strong>/.exec(b)?.[1];
    const due = /Due Date:\s*<strong>([^<]+)<\/strong>/.exec(b)?.[1];
    // The title is the first <strong> after the due-date line; the summary follows the <br />.
    const after = b.split(/Due Date:\s*<strong>[^<]*<\/strong>\s*<\/div>/)[1] ?? "";
    const title = /<strong>([\s\S]*?)<\/strong>/.exec(after)?.[1];
    const summary = /<br\s*\/?>([\s\S]*?)<br\s*\/?>/.exec(after)?.[1] ?? "";
    const icon = /class="[^"]*thumbnail"\s+title="([^"]*)"/.exec(b)?.[1] ?? "";
    if (!sid || !number || !due || !title) continue;
    out.push({
      sid,
      number: htmlText(number).trim(),
      due: dueDate(due),
      title: htmlText(title).replace(/\s+/g, " ").trim(),
      summary: htmlText(summary).replace(/\s+/g, " ").trim(),
      category: categoryOf(icon),
    });
  }
  return out;
}

// Civil and utility work the shared rules would read as trade work.
const AFO_SKIP = /pipeline|duct bank|\bbore\b|stormwater|strmwater|conveyance|manhole|traffic signal|debris|deadbreak|delineator/i;
const KEEP: ReadonlySet<AfoCategory> = new Set(["construction", "facilities", "industrial-mro"]);

/** PMRFP trade slugs (max 3), or [] to skip. */
export function classifyAfo(r: AfoRow, today: string): string[] {
  if (!r.due || r.due < today || !KEEP.has(r.category)) return [];
  const title = r.title.toLowerCase();
  if (title.length < 6 || EXCLUDE.test(title) || CIVIL.test(title) || AFO_SKIP.test(title)) return [];
  const trades = tradesFor(title);
  if (trades.length) return trades;
  // A Construction listing whose summary names building work (a restroom building, a tenant
  // improvement) is general contracting; summaries of other categories are ignored (equipment
  // purchases mention "electrical connections").
  return r.category === "construction" && BUILDING_WORK.test(r.summary.toLowerCase()) ? ["general-contracting"] : [];
}

export function afoToRfpInsert(r: AfoRow, today: string): TenderInsert | null {
  if (!/^\d+$/.test(r.sid) || !r.title || !r.due) return null;
  const title = cap(r.title, 180);
  return {
    title,
    slug: `${slugify(title).slice(0, 60)}-afo-${r.sid}`.replace(/-+/g, "-"),
    summary: `Austin, Texas. Solicitation from the City of Austin: ${title}.`,
    scope: `${r.number} — ${r.title}.${r.summary ? ` ${cap(r.summary, 400)}` : ""} Open the City's notice for documents, addenda, pre-bid meetings and the estimated amount.`,
    requirements: null,
    province: "Texas",
    deadline: r.due,
    submission_instructions:
      `This is a public City of Austin solicitation (${r.number}) on Austin Finance Online, the City's bid site. ` +
      "Responses go to the City as the notice specifies. PMRFP does not manage this bid.",
    contact_name: null,
    contact_email: null,
    contact_phone: null,
    contact_visibility: "public_contact",
    source_type: "public_source",
    source_url: afoDetailUrl(r.sid),
    source_notes: `City of Austin ${r.number}. ${AUSTIN_AFO_ATTRIBUTION}`,
    status: "published",
    is_demo: false,
    // The list shows no posting date: a listing counts as new the day PMRFP first sees it.
    published_at: publishedAt(null, today),
  };
}

export async function fetchAfoSolicitations(signal?: AbortSignal): Promise<AfoRow[]> {
  const res = await fetch(AFO_LIST_URL, {
    cache: "no-store",
    signal,
    headers: { "User-Agent": TENDER_UA, Accept: "text/html" },
  });
  if (!res.ok) throw new Error(`Austin Finance Online fetch failed: HTTP ${res.status}`);
  const rows = parseAfoList(await res.text());
  if (!rows.length) throw new Error("Austin Finance Online: no solicitations found (page shape changed?)");
  return rows;
}
