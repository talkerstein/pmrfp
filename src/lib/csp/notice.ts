/**
 * CSP: Ontario Certificates of Substantial Performance (Construction Act s. 32,
 * Form 9). The law makes the owner or contractor publish each certificate in a
 * construction trade newspaper. Once one is published the general contractor
 * has handed the building over, and the owner starts hiring for its upkeep:
 * cleaning, snow, landscaping, security, HVAC maintenance. That is the lead.
 *
 * Rishon, Dec 9 2026: "build CSPs". The publishers' terms bar commercial reuse
 * without their yes (Ontario Construction News terms of service, clause on
 * downloading content "for commercial intent"; Link2Build bars extracting the
 * site's data), so the import is OFF unless CSP_OCN_ENABLED=1 (see ocn.ts).
 *
 * THE ROW RULE (pure, unit tested in test/unit/csp-notices.test.ts):
 *   - the owner must be a company or a public body. Otherwise the whole notice
 *     is dropped: the premises could be someone's home.
 *   - the contractor is shown only when it is a company (businessOnly);
 *     otherwise the notice is kept with no contractor named.
 *   - no mailing address, phone or email is ever kept. The premises address is
 *     kept: it is the building that changed hands.
 */
import { businessKey, businessOnly, tidyCase } from "@/lib/open-data/business-name.mjs";

export const CSP_PROVINCE = "Ontario";
/** Notices older than this leave the table (the same 24 months as permits). */
export const CSP_WINDOW_MONTHS = 24;

export interface CspNotice {
  id: string;
  source: string;
  source_key: string;
  form: "form-9";
  published_on: string;
  city: string | null;
  province: typeof CSP_PROVINCE;
  premises: string | null;
  owner: string;
  owner_key: string;
  contractor: string | null;
  contractor_key: string | null;
  notice_url: string;
  as_of: string;
}

/** One notice as a publisher lists it, before the row rule. */
export interface RawCspNotice {
  source: string;
  number: string | null;
  url: string;
  title: string;
  premises: string | null;
  published: string | null;
  owner: string | null;
  contractor: string | null;
}

export type CspSkip = "no-id" | "no-url" | "no-date" | "future-date" | "too-old" | "owner-not-a-company";

const tidy = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/**
 * Public owners are never people: municipalities, regions, school boards,
 * hospitals, housing providers, universities, the Crown. businessOnly() misses
 * most of them ("Regional Municipality of Niagara" has no Inc or Ltd).
 */
const PUBLIC_BODY =
  /\b(?:city|town|township|village|municipality|municipal|region|regional|county|district|corporation of|school board|catholic district|public schools?|board of education|conseil scolaire|university|universit[ée]|college|coll[èe]ge|hospital|h[ôo]pital|health|sant[ée]|housing|habitation|authority|commission|ministry|minist[èe]re|government|gouvernement|his majesty|her majesty|the crown|metrolinx|infrastructure ontario|hydro|transit|police|library|conservation)\b/i;
/**
 * Condominium corporations: "YCC 300", "TSCC 2345", "MTCC No. 1234", "PSCC #1012",
 * "Toronto Standard Condominium Corporation No. 2120". Never a person, and the
 * buildings PMRFP's property managers run.
 */
const CONDO = /^(?:[A-Z]{1,5}CC\s*(?:no\.?\s*|#\s*)?\d{1,5}\b|.*\bcondominium\b)/i;
/** Organisations businessOnly() misses because they carry no Inc or Ltd ("Bank of America"). */
const ORG_WORD =
  /\b(?:bank|banque|credit union|insurance|assurance|reit|real estate investment trust|realty|investments|capital|partnership|church|parish|diocese|synagogue|congregation|mosque|foundation|association|society|federation|institute|agency|power generation|power authority|utilities|utility)\b/i;
/** A placeholder or contact detail is never a public body, even with one of the words above. */
const NOT_A_NAME = /@|\b\d{3}[-.\s)]\s?\d{3}[-.\s]\d{4}\b/;

/** An organisation's name with no person in it, or null. */
function orgName(raw: string): string | null {
  const company = businessOnly(raw);
  if (company) return company;
  const name = tidy(raw);
  if (name.length < 4 || name.length > 160 || NOT_A_NAME.test(name)) return null;
  if (!PUBLIC_BODY.test(name) && !CONDO.test(name) && !ORG_WORD.test(name)) return null;
  // tidyCase turns "TSCC 2345" into "Tscc 2345": a condo corporation keeps its acronym.
  return tidyCase(name).replace(/^[a-z]{1,5}cc(?=\s*(?:no\.?\s*|#\s*)?\d)/i, (m) => m.toUpperCase());
}

/**
 * The owner name to show, or null when it may be a person. "YCC300 c/o Elite
 * Property Management Inc." keeps its manager: the c/o part is shown only when
 * it is itself a company.
 */
export function cspOwner(raw: unknown): string | null {
  const line = tidy(String(raw ?? "").split(/[\r\n]+/)[0]);
  const [head, ...rest] = line.split(/\s+c\/o\s+/i);
  const owner = orgName(head ?? "");
  if (!owner) return null;
  const manager = rest.length ? businessOnly(rest.join(" c/o ")) : null;
  return manager ? `${owner} c/o ${manager}` : owner;
}

/** "Toronto", "City Of Niagara Falls", "Sioux Lookout, Ontario", "MARKHAM ON" -> "Toronto", "Niagara Falls", ... */
export function cspCity(raw: unknown): string | null {
  let c = tidy(raw)
    // Only a separate province word: "Burlington" must not lose its "on".
    .replace(/(?:,\s*|\s+)(?:ontario|ont\.?|on)\.?$/i, "")
    .replace(/^(?:the\s+)?(?:corporation of the\s+)?(?:city|town|township|municipality|village|county|region|regional municipality)\s+of\s+/i, "")
    .replace(/[\s,.-]+$/, "")
    .trim();
  if (!c || c.length > 60 || /\d/.test(c)) return null;
  if (c === c.toUpperCase() || c === c.toLowerCase()) c = c.toLowerCase().replace(/(^|[\s'-])([a-zà-ÿ])/g, (_m, p, ch) => p + ch.toUpperCase());
  return c;
}

/** "26/12/08" (yy/mm/dd), "2026-12-08", "2026/12/08" -> "2026-12-08"; else null. */
export function cspDate(raw: unknown): string | null {
  const s = tidy(raw);
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (!m) {
    const yy = s.match(/^(\d{2})\/(\d{1,2})\/(\d{1,2})$/);
    if (yy) m = [yy[0], `20${yy[1]}`, yy[2], yy[3]];
  }
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2018 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const iso = `${m[1]}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return Number.isNaN(Date.parse(`${iso}T00:00:00Z`)) ? null : iso;
}

/** The oldest publication date that still counts, YYYY-MM-DD. */
export function cspWindowStart(today: string, months = CSP_WINDOW_MONTHS): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - months);
  return d.toISOString().slice(0, 10);
}

/** A premises line with no phone or email, trimmed; null when empty. */
function cleanPremises(raw: unknown): string | null {
  const p = tidy(raw);
  if (!p || NOT_A_NAME.test(p)) return null;
  // tidyCase lowercases the inside of a postal code ("M3l 1a1"); put it back.
  return tidyCase(p)
    .replace(/\b([a-z]\d[a-z])\s?(\d[a-z]\d)\b/gi, (_m, a: string, b: string) => `${a.toUpperCase()} ${b.toUpperCase()}`)
    .slice(0, 300);
}

/** The row to store, or why the notice is dropped. */
export function toCspNotice(raw: RawCspNotice, today: string): CspNotice | CspSkip {
  const key = tidy(raw.number);
  if (!key || key.length > 120) return "no-id";
  if (!/^https:\/\//.test(raw.url) || raw.url.length > 600) return "no-url";
  const published = cspDate(raw.published);
  if (!published) return "no-date";
  if (published > today) return "future-date";
  if (published < cspWindowStart(today)) return "too-old";
  const owner = cspOwner(raw.owner);
  if (!owner) return "owner-not-a-company";
  const contractor = businessOnly(raw.contractor);
  return {
    id: `${raw.source}:${key}`,
    source: raw.source,
    source_key: key,
    form: "form-9",
    published_on: published,
    // The premises line first: list titles are sometimes cut short ("... - Burlingt").
    city: cspCity(cityFromPremises(raw.premises)) ?? cspCity(cityFromTitle(raw.title)),
    province: CSP_PROVINCE,
    premises: cleanPremises(raw.premises),
    owner,
    owner_key: businessKey(owner.split(" c/o ")[0]),
    contractor,
    contractor_key: contractor ? businessKey(contractor) : null,
    notice_url: raw.url,
    as_of: today,
  };
}

/** "Contractor - #18658 - 1005 King St W - Toronto" -> "Toronto" (the segment after the street). */
export function cityFromTitle(title: string): string | null {
  const m = tidy(title).match(/#\d+\s+[-–]\s+(.+)$/);
  if (!m) return null;
  const parts = m[1].split(/\s+[-–]\s+/);
  return parts.length >= 2 ? parts[parts.length - 1] : null;
}

/** "1005 King St W, Toronto, ON M6K 3M8" -> "Toronto"; "155 Wellington St W, Floor 29, Toronto" -> "Toronto". */
export function cityFromPremises(premises: string | null): string | null {
  const parts = tidy(premises).split(",").map((p) => p.trim()).filter(Boolean);
  const on = parts.findIndex((p) => /^(?:on|ont\.?|ontario)\b/i.test(p));
  if (on > 0) return parts[on - 1];
  return parts.length >= 2 ? parts[parts.length - 1] : null;
}

export interface CspBatch {
  read: number;
  notices: CspNotice[];
  skipped: Record<string, number>;
}

/** Fold raw notices into rows with skip counts, one row per (source, number). */
export function foldCsp(raws: Iterable<RawCspNotice>, today: string): CspBatch {
  const out: CspBatch = { read: 0, notices: [], skipped: {} };
  const seen = new Map<string, CspNotice>();
  for (const raw of raws) {
    out.read++;
    const r = toCspNotice(raw, today);
    if (typeof r === "string") {
      out.skipped[r] = (out.skipped[r] ?? 0) + 1;
      continue;
    }
    seen.set(r.id, r);
  }
  out.notices = [...seen.values()];
  return out;
}
