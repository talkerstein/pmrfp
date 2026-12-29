/**
 * CSP source: Ontario Construction News (ontarioconstructionnews.com), a
 * construction trade newspaper under the Ontario Construction Act. Its public
 * certificate list (/forms) shows, per notice: the notice number, a link to
 * the notice, the premises, the publication date, the owner and the
 * contractor. Four notices a page; Form 9 alone ran 53 a week and 211 a month
 * when checked on Dec 9, 2026.
 *
 * ACCESS (checked Dec 9, 2026): robots.txt allows /forms for every agent. The
 * terms of service (ontarioconstructionnews.com/terms-of-service) bar
 * downloading content to publish it "for any purpose other than in relation to
 * the Services ... including ... commercial intent". So the import runs only
 * with CSP_OCN_ENABLED=1, which is set once the publisher says yes (or Rishon
 * decides otherwise). Every row links back to the notice as published.
 *
 * POLITE: one list page every 3 seconds, named User-Agent with a contact
 * address, robots.txt read first each run, a hard page cap per run. No detail
 * page is ever fetched: the list holds every field we keep.
 */
import { htmlText, sleep } from "@/lib/tenders/local-html";
import { robotsAllows } from "@/lib/tenders/city-list";
import { OPEN_DATA_UA } from "@/lib/open-data/permits";
import type { RawCspNotice } from "./notice";

export const OCN_SOURCE = "csp-ocn";
export const OCN_HOST = "https://ontarioconstructionnews.com";
export const OCN_NAME = "Ontario Construction News";
/** Gap between two requests to the publisher. */
export const OCN_DELAY_MS = 3_000;
/** The list shows four notices a page; a month of Form 9 is about 55 pages. */
export const OCN_MAX_PAGES = 70;
export const OCN_PER_PAGE = 4;

/** Switched on only once the publisher agrees (or Rishon decides otherwise). */
export const cspImportEnabled = (env: Record<string, string | undefined> = process.env) => env.CSP_OCN_ENABLED === "1";

export type OcnRange = "last_seven_days" | "last_thirty_days";
export const ocnRange = (days: number | undefined): OcnRange => (days && days > 7 ? "last_thirty_days" : "last_seven_days");

/** The Form 9 list for a date range, page N (1-based). */
export function ocnListUrl(range: OcnRange, page: number): string {
  const q = new URLSearchParams({ form_id: "form-9", date_published: range });
  if (page > 1) q.set("certificates_page", String(page));
  return `${OCN_HOST}/forms?${q}`;
}

export interface OcnListPage {
  total: number | null;
  notices: RawCspNotice[];
}

const BLOCK = /<div class="ocn-certificate">([\s\S]*?)(?=<div class="ocn-certificate">|Total\s+\d+\s+certificates found|$)/g;
const one = (html: string, re: RegExp) => {
  const m = html.match(re);
  return m ? htmlText(m[1]).replace(/\s+/g, " ").trim() || null : null;
};

/** One participant ("Owner", "Contractor") from a notice block. */
function participant(block: string, heading: string): string | null {
  const re = new RegExp(`ocn-heading">\\s*${heading}:?\\s*</div>\\s*<div class="ocn-details">([\\s\\S]*?)</div>`, "i");
  return one(block, re);
}

/** Every notice on one list page, plus the list's total. Pure. */
export function parseOcnList(html: string): OcnListPage {
  const totalMatch = html.match(/Total\s+(\d+)\s+certificates found/i);
  const notices: RawCspNotice[] = [];
  for (const m of html.matchAll(BLOCK)) {
    const block = m[1];
    const link = block.match(/<div class="ocn-name-wrap">\s*<a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!link) continue;
    const url = htmlText(link[1]).trim();
    const title = htmlText(link[2]).replace(/\s+/g, " ").trim();
    notices.push({
      source: OCN_SOURCE,
      number: title.match(/#(\d{1,10})\b/)?.[1] ?? null,
      url,
      title,
      premises: one(block, /<div class="ocn-premises-address-wrap">([\s\S]*?)<\/div>/i),
      published: one(block, /ocn-date-published-wrap">[\s\S]*?<div class="ocn-details">([\s\S]*?)<\/div>/i),
      owner: participant(block, "Owner"),
      contractor: participant(block, "Contractor"),
    });
  }
  return { total: totalMatch ? Number(totalMatch[1]) : null, notices };
}

export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

const defaultFetch: Fetcher = (url) =>
  fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(30_000),
    headers: { "User-Agent": OPEN_DATA_UA, Accept: url.endsWith("robots.txt") ? "text/plain" : "text/html" },
  });

export interface OcnCollectOpts {
  days?: number;
  maxPages?: number;
  delayMs?: number;
  fetcher?: Fetcher;
}

export interface OcnCollect {
  range: OcnRange;
  total: number | null;
  pages: number;
  requests: number;
  raws: RawCspNotice[];
  /** Set when robots.txt bars the list: nothing was read. */
  blocked?: string;
}

/** Read the Form 9 list for the range, page by page, politely. */
export async function collectOcn(opts: OcnCollectOpts = {}): Promise<OcnCollect> {
  const fetcher = opts.fetcher ?? defaultFetch;
  const delay = opts.delayMs ?? OCN_DELAY_MS;
  const maxPages = Math.min(opts.maxPages ?? OCN_MAX_PAGES, OCN_MAX_PAGES);
  const range = ocnRange(opts.days);
  const out: OcnCollect = { range, total: null, pages: 0, requests: 0, raws: [] };

  const robots = await fetcher(`${OCN_HOST}/robots.txt`);
  out.requests++;
  const robotsTxt = robots.ok ? await robots.text() : null;
  if (!robotsAllows(robotsTxt, ocnListUrl(range, 1))) {
    out.blocked = "robots.txt disallows the certificate list";
    return out;
  }

  const seen = new Set<string>();
  for (let page = 1; page <= maxPages; page++) {
    await sleep(delay);
    const res = await fetcher(ocnListUrl(range, page));
    out.requests++;
    if (!res.ok) throw new Error(`${OCN_NAME} list page ${page}: HTTP ${res.status}`);
    const parsed = parseOcnList(await res.text());
    out.pages++;
    if (out.total === null) out.total = parsed.total;
    const fresh = parsed.notices.filter((n) => !seen.has(n.url + "|" + n.number));
    for (const n of fresh) seen.add(n.url + "|" + n.number);
    out.raws.push(...fresh);
    // Stop on an empty page, a page that repeats the last one, or past the list's own total.
    if (!fresh.length) break;
    if (out.total !== null && page * OCN_PER_PAGE >= out.total) break;
  }
  return out;
}
