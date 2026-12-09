/**
 * Washington State bid boards → PMRFP public-tender feed. Rishon, Dec 7 2026:
 * "yes to Washington boards" (the City of Seattle posts its bids only on
 * OpenGov, a commercial platform, so these two state boards are Seattle's
 * open bids on PMRFP).
 *
 * WEBS (Washington's Electronic Business Solution, Department of Enterprise
 * Services): the state's own public bid calendar, one server-rendered page of
 * every open state solicitation (25 on Dec 7, 2026). No robots.txt on the host
 * (404, checked Dec 7). Its detail pages need a WEBS login, so listings link
 * the public calendar. The contact column is never read.
 *
 * OMWBE (Office of Minority and Women's Business Enterprises): a statewide
 * board where agencies and prime contractors post bids "as a courtesy"
 * (161 open on Dec 7). robots.txt allows the board with a 10 s crawl delay;
 * one page is read a day and no detail pages are fetched. Its terms say it
 * does not verify outside bid information, and every listing says so.
 *
 * Kept: titles naming trade or building work, closing today or later. Dropped:
 * rosters, other states, job-order and generic subcontracting ads, design and
 * consulting, civil work. OMWBE repeats WEBS listings and itself; repeats
 * (same DES project number or same title) are dropped, WEBS winning.
 *
 * Pure apart from the two fetch functions; the cron route owns the writes.
 */
import type { TenderInsert } from "./canadabuys";
import { cap, publishedAt, slugify } from "./shared";
import { TENDER_UA } from "./florida-vbs";
import { classifyLocalTitle, htmlText, localSkipped, urlRef } from "./local-html";
import { OMWBE_ATTRIBUTION, WEBS_ATTRIBUTION } from "./us-state-sources";

export { OMWBE_ATTRIBUTION, WEBS_ATTRIBUTION };

export const WEBS_CALENDAR_URL = "https://pr-webs-vendor.des.wa.gov/BidCalendar.aspx";
export const OMWBE_LIST_URL = "https://omwbe.wa.gov/small-business-assistance/bids-contracting-opportunities";
const OMWBE_BASE = "https://omwbe.wa.gov";

export interface WaBid {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  due: string;
  /** WEBS "Ref#", or the DES project number ("2026-097") found in an OMWBE title; "" if none. */
  ref: string;
  description: string;
  url: string;
}

const tidy = (s: string) => htmlText(s).replace(/\s+/g, " ").trim();
/** No contact details from free text: emails and phone numbers out. */
const noContacts = (s: string) =>
  s.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "").replace(/\(?\b\d{3}\)?[ .-]?\d{3}[ .-]\d{4}\b/g, "")
    .replace(/\s+([.,;:])/g, "$1").replace(/\s+/g, " ").trim();

/** "12/10/26" → "2026-12-10". */
function shortDate(s: string): string {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/.exec(s);
  if (!m) return "";
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** Every row of the WEBS public bid calendar. */
export function parseWebsCalendar(html: string): WaBid[] {
  const out: WaBid[] = [];
  for (const row of html.split(/<tr class="grid_item(?:_alt)?">/).slice(1)) {
    const link = /Search_BidDetails\.aspx\?ID=(\d+)">([^<]+)<\/a>/.exec(row);
    const firstCell = row.split(/<\/td>/)[0] ?? "";
    if (!link) continue;
    const afterLink = row.slice(row.indexOf(link[0]) + link[0].length).split(/<div id="[^"]*SolicitationsUpdatePanel"/)[0];
    const ref = /Ref#:\s*([^<\r\n]+)/.exec(afterLink)?.[1] ?? "";
    const description = afterLink.split(/Ref#:[^<\r\n]*/)[1] ?? "";
    out.push({
      id: link[1],
      title: tidy(link[2]),
      due: shortDate(firstCell),
      ref: tidy(ref),
      description: noContacts(tidy(description)),
      url: `${WEBS_CALENDAR_URL}#${link[1]}`,
    });
  }
  return out;
}

/** "2026-097 G (1-1) …" — the DES public-works project number. */
const DES_REF = /\b(20\d\d-\d{3,4})\s*G\b/;

/** Every row of the OMWBE board (title, closing date, public detail page). */
export function parseOmwbeList(html: string): WaBid[] {
  const out: WaBid[] = [];
  const row = /<a href="(\/bid-opportunities\/[^"]+)">([^<]+)<\/a>\s*<\/td>\s*<td[^>]*>\s*<span[^>]*content="(\d{4}-\d{2}-\d{2})/g;
  for (const m of html.matchAll(row)) {
    const url = `${OMWBE_BASE}${m[1]}`;
    const title = tidy(m[2]);
    out.push({ id: urlRef(url), title, due: m[3], ref: DES_REF.exec(title)?.[1] ?? "", description: "", url });
  }
  return out;
}

/** Lowercase words and digits only: "2026-097 G (1-1) SVC –" → "2026 097 g 1 1 svc". */
const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Keys for OMWBE's own repeats: the DES project number and the bare title. */
function keysOf(b: WaBid): string[] {
  const des = /\b(20\d\d-\d{3,4})\b/.exec(b.title)?.[1];
  const bare = words(b.title.replace(/^\s*20\d\d-\d{3,4}\s*G\s*\(?1-1\)?\s*-?\s*/i, "").replace(/\b(re-?bid|updated)\b/gi, "")).trim();
  return [...(des ? [`des:${des}`] : []), ...(bare.length >= 12 ? [`t:${bare}`] : [])];
}

/**
 * True when an OMWBE title names a WEBS listing: its reference ("IFB 2705 ADM: HQ Mechanical
 * …", "DES 2025-771 - Columbia Basin College …") or its whole title.
 */
function onWebs(b: WaBid, webs: WaBid[]): boolean {
  const t = words(b.title);
  return webs.some((w) => {
    const ref = words(w.ref).trim();
    const title = words(w.title).trim();
    return (ref.length >= 7 && /\d/.test(ref) && t.includes(` ${ref} `)) || (title.length >= 12 && t.includes(` ${title} `));
  });
}

/** OMWBE rows minus those WEBS already lists and minus OMWBE's own repeats (first one wins). */
export function dropDuplicates(omwbe: WaBid[], webs: WaBid[]): WaBid[] {
  const seen = new Set<string>();
  const out: WaBid[] = [];
  for (const b of omwbe) {
    if (onWebs(b, webs)) continue;
    const keys = keysOf(b);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(b);
  }
  return out;
}

// Not a bid a trade can answer: rosters and standing lists, other states, job-order and
// generic subcontracting ads, public art, architects and engineers ("AE for …").
const WA_SKIP =
  /roster|vendor list|subcontracting opportunit|contract opportunities|job order contract|\bjoc\b|\bidaho\b|\boregon\b|-(?:wi|nc|id|or|mt)$|artwork|public art|\ba\/?e\b|\bae for\b/;

// Building work Washington buyers name the way the shared rules miss.
const WA_RULES: [slug: string, pattern: RegExp][] = [
  ["general-contracting", /design[- ]build|\bgc\/cm\b|\b(?:new|replacement|expansion|remodel|modernization|addition)\b[a-z0-9 ,&'-]{0,40}\b(?:building|school|station|facility|clinic|chambers|annex|hall|center|home)\b|\b(?:building|school|station|facility|clinic|chambers|annex|hall|center|home)\b[a-z0-9 ,&'-]{0,40}\b(?:addition|replacement|modernization|remodel|expansion|improvements)\b|police (?:station|evidence facility)|tenant improvement/],
  ["hvac", /mechanical maintenance|gas to electric/],
  ["electrical", /\bups\b|gas to electric|electrification/],
  ["masonry", /\bcmu\b/],
];

/** PMRFP trade slugs (max 3), or [] to skip. */
export function classifyWaBid(b: WaBid, today: string): string[] {
  // Place names that hold a shared CIVIL word ("Broadway" → roadway, "Bainbridge" → bridge) are
  // masked first, as periscope.ts does.
  const title = b.title.toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/\b[a-z]+bridge\b|broadway/g, "~");
  if (WA_SKIP.test(title) || localSkipped(title, b.due || null, today)) return [];
  const wa = WA_RULES.filter(([, p]) => p.test(title)).map(([slug]) => slug);
  return [...new Set([...classifyLocalTitle(title, b.due, today), ...wa])].slice(0, 3);
}

function insertFor(b: WaBid, today: string, kind: "webs" | "omwbe"): TenderInsert | null {
  if (!b.id || !b.title || !b.due) return null;
  const title = cap(b.title, 180);
  const webs = kind === "webs";
  return {
    title,
    slug: `${slugify(title).slice(0, 60)}-${kind}-${b.id}`.replace(/-+/g, "-"),
    summary: webs
      ? `Washington State. Solicitation from a Washington State agency on WEBS: ${title}.`
      : `Washington State. Listed on the OMWBE bid board: ${title}.`,
    scope: webs
      ? `${b.ref ? `Ref# ${b.ref} — ` : ""}${b.title}.${b.description && b.description !== b.title ? ` ${cap(b.description, 400)}` : ""} ` +
        "Find it on the WEBS public bid calendar; documents and the full notice need a free WEBS vendor account."
      : `${b.title}. Open the OMWBE listing for the buyer, the bid date and the documents.`,
    requirements: null,
    province: "Washington",
    deadline: b.due,
    submission_instructions: webs
      ? `This is a public Washington State solicitation${b.ref ? ` (Ref# ${b.ref})` : ""} listed on WEBS, the state's bid portal run by the Department of Enterprise Services. ` +
        "Responses go to the agency as the notice specifies. PMRFP does not manage this bid."
      : "This listing was posted on the Washington State OMWBE bid board by the agency or contractor running the bid; OMWBE does not verify it. " +
        "Responses go to the buyer named in the notice. PMRFP does not manage this bid.",
    contact_name: null,
    contact_email: null,
    contact_phone: null,
    contact_visibility: "public_contact",
    source_type: "public_source",
    source_url: b.url,
    source_notes: `${webs ? `WEBS${b.ref ? ` Ref# ${b.ref}` : ""}` : "OMWBE bid board"}. ${webs ? WEBS_ATTRIBUTION : OMWBE_ATTRIBUTION}`,
    status: "published",
    is_demo: false,
    // Neither list shows a posting date: a listing counts as new the day PMRFP first sees it.
    published_at: publishedAt(null, today),
  };
}

export const websToRfpInsert = (b: WaBid, today: string) => (/^\d+$/.test(b.id) ? insertFor(b, today, "webs") : null);
export const omwbeToRfpInsert = (b: WaBid, today: string) => (/^[a-f0-9]{12}$/.test(b.id) ? insertFor(b, today, "omwbe") : null);

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(url, { cache: "no-store", signal, headers: { "User-Agent": TENDER_UA, Accept: "text/html" } });
  if (!res.ok) throw new Error(`${url} fetch failed: HTTP ${res.status}`);
  return res;
}

/**
 * One read of the WEBS calendar. The page declares ISO-8859-1 but sent UTF-8 on Dec 7, 2026
 * ("–" as three bytes): read UTF-8, and fall back to Windows-1252 only if the bytes are not UTF-8.
 */
export async function fetchWebsCalendar(signal?: AbortSignal): Promise<WaBid[]> {
  const bytes = await (await get(WEBS_CALENDAR_URL, signal)).arrayBuffer();
  let html: string;
  try {
    html = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    html = new TextDecoder("windows-1252").decode(bytes);
  }
  const rows = parseWebsCalendar(html);
  if (!rows.length) throw new Error("WEBS bid calendar: no solicitations found (page shape changed?)");
  return rows;
}

/** One read of the OMWBE board (its robots.txt asks 10 s between requests; this is the only one). */
export async function fetchOmwbeList(signal?: AbortSignal): Promise<WaBid[]> {
  const rows = parseOmwbeList(await (await get(OMWBE_LIST_URL, signal)).text());
  if (!rows.length) throw new Error("OMWBE bid board: no solicitations found (page shape changed?)");
  return rows;
}
