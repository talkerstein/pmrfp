/**
 * Facts read out of a solicitation's free-text description. Every fact keeps
 * the index of the sentence it came from, so the page and every answer can
 * quote the exact words. Nothing here guesses: if the text does not say it,
 * the field stays empty and the page lists it under "not in the public record".
 */
import { RULES, clean } from "@/lib/tenders/shared";
import { isPublishableSupplier, tidySupplierName } from "@/lib/data/toronto-awards";

export interface Segment {
  i: number;
  text: string;
}

export interface Cited<T> {
  value: T;
  s: number;
}

export interface Site {
  name: string | null;
  address: string;
}

export interface TextFacts {
  segments: Segment[];
  sites: Cited<Site>[];
  /** Firms named as the only ones allowed to bid, when the text restricts bidding. */
  restrictedTo: Cited<string[]> | null;
  /** 10-digit City document numbers the text refers to ("Doc4906085019"). */
  referencedDocs: Cited<string>[];
  closingTime: Cited<string> | null;
  ariba: Cited<true> | null;
  aribaRegistration: Cited<true> | null;
  nonExclusive: Cited<true> | null;
  asAndWhen: Cited<true> | null;
  multipleAwards: Cited<string> | null;
  term: Cited<string> | null;
  awardBasis: Cited<string> | null;
  siteVisit: Cited<{ mandatory: boolean }> | null;
  insurance: Cited<true> | null;
  bonding: Cited<true> | null;
  wsib: Cited<true> | null;
  postingDateApproximate: Cited<true> | null;
  rosterAddition: Cited<true> | null;
  /** Trade slugs and the sentence that names the work. */
  trades: Cited<string>[];
  /** Short scope items (list entries) as written. */
  scopeItems: Cited<string>[];
}

const EXTRA_TRADE_RULES: [string, RegExp][] = [["electrical", /\blighting\b/]];

/** Normalise source text: repair lost quotes, turn private-use bullets into •, collapse whitespace. */
export function tidyText(raw: string): string {
  return clean(raw ?? "")
    .replace(/[▪●]/g, " • ")
    .replace(/\t/g, " ")
    .replace(/[  ]{2,}/g, "  ")
    .trim();
}

/** Sentences and list items, in order. Double spaces and bullets separate list items in this dataset. */
export function segment(raw: string): Segment[] {
  const text = tidyText(raw);
  const parts = text
    .split(/\s*•\s*|\s{2,}|(?<=[a-z0-9)”"’])(?<!\b(?:No|St|Ave|Dr|Rd|Blvd|Cres|Mt|Inc|Ltd|Co|Corp|approx|Sr|Jr|e\.g|i\.e))\.\s+(?=[A-Z0-9“"(])|(?<=:)\s+(?=\d{1,2}\.\s)|\s+(?=\d{1,2}\.\s+[A-Z])|(?<=\S)\s+(?=\.\d\s)/)
    .map((p) => p.replace(/^\.?\d{1,2}[.)]\s+/, "").trim())
    .filter((p) => p.length > 1);
  return parts.map((text, i) => ({ i, text }));
}

const STREET =
  "(?:Street|St\\.?|Avenue|Ave\\.?|Road|Rd\\.?|Drive|Dr\\.?|Boulevard|Blvd\\.?|Terrace|Crescent|Cres\\.?|Way|Court|Ct\\.?|Lane|Ln\\.?|Place|Pl\\.?|Parkway|Pkwy\\.?|Trail|Square|Sq\\.?|Circle|Gate|Grove|Gardens|Heights|Quay|Line)";
const ADDRESS = new RegExp(
  `\\b(\\d{1,5}[A-Z]?)\\s+((?:[A-Z][\\w.'’-]*\\s+){0,4}${STREET}(?:\\s+(?:East|West|North|South|E|W|N|S)\\b\\.?)?)`,
);

function findSite(seg: Segment): Cited<Site> | null {
  const m = ADDRESS.exec(seg.text);
  if (!m) return null;
  const address = `${m[1]} ${m[2]}`.replace(/\s+/g, " ").replace(/[.,]$/, "");
  // "Rennie Park AIR, 1 Rennie Terrace, Toronto" -> name before the number, when the item is a list entry.
  const before = seg.text.slice(0, m.index).replace(/[,:\s]+$/, "");
  const name = before && before.length <= 60 && !/\b(at|located|address|the|of|for|to)$/i.test(before) && /^[A-Z]/.test(before)
    ? before.replace(/^.*(?:located at|address at|at)\s+/i, "")
    : null;
  return { value: { name: name || null, address }, s: seg.i };
}

const firstCited = (segs: Segment[], re: RegExp): Cited<true> | null => {
  const seg = segs.find((s) => re.test(s.text));
  return seg ? { value: true, s: seg.i } : null;
};

function capture(segs: Segment[], re: RegExp, pick = 0): Cited<string> | null {
  for (const seg of segs) {
    const m = re.exec(seg.text);
    if (m) return { value: (m[pick] ?? m[0]).trim(), s: seg.i };
  }
  return null;
}

/** "open only to the following firms pre-qualified under RFSQ No. Doc4906085019: 1. A  2. B" */
function restriction(raw: string, segs: Segment[]): Cited<string[]> | null {
  const text = tidyText(raw);
  const m = /(?:open only to|only (?:open|available) to|invited from)\s+(?:the following\s+)?(?:firms?|suppliers?|bidders?|respondents?)?\s*(?:who (?:are|were) )?pre-?qualified[^:]*:\s*([\s\S]+?)(?:\s{2,}Only\b|\s+Only the Bids|\s+The bids received|$)/i.exec(text);
  const seg = segs.find((s) => /pre-?qualified/i.test(s.text) && /(open only to|only|invited from)/i.test(s.text));
  if (!seg) return null;
  const firms = m
    ? m[1]
        .split(/\s*\d{1,2}\.\s+/)
        .map((f) => f.replace(/\s+/g, " ").replace(/[.;,]\s*$/, "").trim())
        .filter((f) => f.length > 2 && isPublishableSupplier(f))
        .map(tidySupplierName)
    : [];
  return { value: firms, s: seg.i };
}

export function extractFacts(raw: string | null | undefined): TextFacts {
  const segs = segment(raw ?? "");
  const sites: Cited<Site>[] = [];
  const seen = new Set<string>();
  for (const seg of segs) {
    const site = findSite(seg);
    if (site && !seen.has(site.value.address.toLowerCase())) {
      seen.add(site.value.address.toLowerCase());
      sites.push(site);
    }
  }
  const referencedDocs: Cited<string>[] = [];
  const docSeen = new Set<string>();
  for (const seg of segs) {
    for (const m of seg.text.matchAll(/\bDoc\s?#?\s?(\d{10})\b/gi)) {
      if (!docSeen.has(m[1])) {
        docSeen.add(m[1]);
        referencedDocs.push({ value: m[1], s: seg.i });
      }
    }
  }
  const trades: Cited<string>[] = [];
  const tradeSeen = new Set<string>();
  // A firm's name is not work: "Pellegrino General Contracting Limited" names no trade.
  const COMPANY_NAME = /\b(?:limited|ltd|inc|incorporated|corp|corporation|co|company|llp|ulc)\.?\s*$/i;
  for (const seg of segs) {
    if (COMPANY_NAME.test(seg.text.trim())) continue;
    const lower = seg.text.toLowerCase();
    for (const [slug, re] of [...RULES, ...EXTRA_TRADE_RULES]) {
      if (!tradeSeen.has(slug) && re.test(lower)) {
        tradeSeen.add(slug);
        trades.push({ value: slug, s: seg.i });
      }
    }
  }
  const scopeItems = segs
    .filter((s) => s.text.length <= 160 && !/[:]$/.test(s.text) && /^[A-Z]/.test(s.text) && !ADDRESS.test(s.text))
    .filter((s) => /(repair|upgrade|replacement|install|construction|rehabilitation|removal|maintenance|supply|paving|painting|restoration|excavation|demolition|lighting|mechanical|electrical|roof|hvac|sewer|watermain)/i.test(s.text))
    .slice(0, 12)
    .map((s) => ({ value: s.text.replace(/[.;]$/, ""), s: s.i }));

  const visitSeg = segs.find((s) => /site (visit|meeting|tour)|pre-?bid (meeting|site)/i.test(s.text));
  return {
    segments: segs,
    sites,
    restrictedTo: restriction(raw ?? "", segs),
    referencedDocs,
    closingTime: capture(segs, /\b(\d{1,2}:\d{2}\s*(?:a\.?m\.?|p\.?m\.?)?)\s*(?:local time|Toronto time|Eastern)/i, 1),
    ariba: firstCited(segs, /ariba/i),
    aribaRegistration: firstCited(segs, /selfRegistration|register(?:ed)? with the City of Toronto as a supplier|create an account|Supplier Request/i),
    nonExclusive: firstCited(segs, /non-?exclusive/i),
    asAndWhen: firstCited(segs, /as[- ]and[- ]when|as[- ]needed|on an as required basis|from time to time/i),
    multipleAwards: capture(segs, /(?:agreements? with up to [^.]{0,60}?(?:legal entities|suppliers)|primary supplier and a secondary supplier|more than one (?:supplier|contract)|property groups?)/i),
    term: capture(segs, /(?:for a period of [^.,;]{1,40}|term of the (?:contract|roster|agreement) is [^.;]{5,120}|(?:one|two|three|four|five|\(\d\))[^.;]{0,20}option (?:years?|periods?)[^.;]{0,60})/i),
    awardBasis: capture(segs, /award (?:a|the) contract to the [^.]{3,80}/i),
    siteVisit: visitSeg ? { value: { mandatory: /mandatory|compulsory|required/i.test(visitSeg.text) }, s: visitSeg.i } : null,
    insurance: firstCited(segs, /insurance/i),
    bonding: firstCited(segs, /\bbond(s|ing)?\b|surety/i),
    wsib: firstCited(segs, /\bWSIB\b|workplace safety and insurance/i),
    postingDateApproximate: firstCited(segs, /posting date[^.]{0,60}(approximate|updated|subject to change)/i),
    rosterAddition: firstCited(segs, /add (?:a maximum of [^.]{0,30})?(?:qualified )?(?:suppliers|respondents) to the (?:current|existing) roster|roster/i),
    trades,
    scopeItems,
  };
}
