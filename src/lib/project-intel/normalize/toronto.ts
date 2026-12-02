/**
 * City of Toronto solicitations and awards: from a raw datastore row to
 * (1) the retained payload we store as the observation and (2) the
 * normalized record. Dropped columns (buyer staff contacts, supplier street
 * address, datastore row number) never leave this file.
 */
import { torontoTitle, titleFromDescription } from "@/lib/tenders/toronto";
import { isPublishableSupplier, parseAmount, tidySupplierName } from "@/lib/data/toronto-awards";
import type { NormalizedRecord, SourceDefinition, Stage } from "../types";
import { isDay, sha256, stableStringify } from "../util";
import { extractFacts, tidyText } from "./text";

export const TORONTO_ISSUER = "City of Toronto";

export type RowResult =
  | { ok: true; nativeId: string; payload: Record<string, unknown>; record: NormalizedRecord }
  | { ok: false; nativeId: string | null; reason: string };

/** "Parks, Forestry & Recreation" and "Parks, Forestry and Recreation" are one division. */
export function divisionKey(division: string): string {
  return division
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, "-");
}

/**
 * Several divisions are joined with a bare comma ("Fire Services,Toronto
 * Paramedic Services"), while names themselves contain ", " ("Parks, Forestry
 * & Recreation", "Shelter, Support & Housing Administration"): split only on a
 * comma with no space after it.
 */
export function divisionList(raw: unknown): string[] {
  return typeof raw === "string" ? raw.split(/,(?=\S)/).map((d) => d.trim()).filter(Boolean) : [];
}

export function categoryKey(category: unknown): string | null {
  if (typeof category !== "string" || !category.trim()) return null;
  return category.trim().replace(/\s*&\s*/g, " and ");
}

const ALL_WARDS = 25;
export function wardNumbers(raw: unknown): number[] {
  if (typeof raw !== "string") return [];
  return [...new Set([...raw.matchAll(/Ward\s+(\d{1,2})\b/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}

function retain(def: SourceDefinition, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const rule of def.fields ?? []) {
    if (rule.keep === null || !(rule.source in row)) continue;
    const v = row[rule.source];
    out[rule.source] = typeof v === "string" ? v.trim() : v ?? null;
  }
  return out;
}

/**
 * The City's document number, cleaned. Real rows carry it as "5799155325",
 * " 5799155325", a lost character before the digits, "Notice9134187160", "No. 12345",
 * "4147794028 (4147794029)". The first run of 5-11 digits is the number; other
 * 10-digit numbers in the cell are kept as alternates. "None", "xxxxxxxx",
 * "390513test" and "3710106+0111" are rejected.
 */
export function parseDocNumber(raw: unknown): { doc: string; alternates: string[] } | null {
  if (raw == null) return null;
  const text = String(raw).replace(/�/g, "").trim();
  if (!/^(?:(?:notice|summary|no\.?)\s*)?\d{5,11}\s*(?:\(\s*\d{5,11}\s*\))?$/i.test(text)) return null;
  const runs = text.match(/\d{5,11}/g) ?? [];
  const [doc, ...alternates] = runs;
  return doc ? { doc, alternates } : null;
}

const GENERIC_LEAD = /^(?:the )?(?:work|works|scope)(?: of| under)? (?:this|the) (?:contract|rf[a-z]+)?\s*(?:involves|includes|consists of)|^(?:the )?works? includes? but (?:is )?not limited to/i;

/** Lead-in phrasing removed (repeatedly) from the front of a candidate title. */
const TITLE_LEAD_INS: RegExp[] = [
  /^\.?\d{1,2}[.)]?\s+/,
  /^(?:this|the) (?:request for [a-z ]+?|n?rf[a-z]+)\s*(?:\([^)]*\))?\s*is an invitation by the city(?: of toronto)?\s*(?:\([^)]*\))?\s*:?\s*(?:\.?\d\s*)?(?:to prospective (?:suppliers|proponents|respondents|bidders)(?:\s*\([^)]*\))?\s*)?(?:to submit (?:bids?|bid\(s\)|quotations|proposals)|to qualify for(?: future eligibility (?:of|to) (?:supplying|provide))?)?\s*(?:for|to)?\s*(?:the )?/i,
  /^this rf[a-z]+ is to (?:procure|obtain|acquire) /i,
  /^(?:offers|quotations|bids|proposals) are invited (?:from [^.]{0,60}? )?for (?:the )?/i,
  /^contract no\.?\s*[\w-]+\s+for\s+/i,
  /^\d{2}[A-Z]{2,}[\w-]*\s+for\s+/,
  /^(?:the )?purpose of establishing a roster (?:of|for) (?:suppliers )?(?:eligible )?(?:for )?/i,
  /^(?:the )?(?:non-exclusive )?supply (?:and delivery )?(?:of )?all labour[^.]{0,250}? necessary to (?:provide |perform )?/i,
  /^all labour,? materials,?[^.]{0,80}? for /i,
  /^to prospective suppliers to submit bids for (?:the performance of )?(?:the )?/i,
  /^(?:this|the) project (?:consists of|includes) (?:the )?/i,
  /^the city of toronto(?:['’]s [a-z ]+? division)? is (?:seeking bids|bringing forward an? request for [a-z]+) for (?:the )?/i,
  /^request for (?:tenders?|quotations?|proposals?|supplier qualifications)\s*(?:\([^)]*\))?\s*(?:for|to)\s+(?:the )?(?:purpose of )?/i,
  /^(?:for|re):?\s+(?:the )?(?:provision of )?/i,
  /^(?:the )?works? includes? but (?:is )?not limited to(?: the following)?:?\s*/i,
  /^(?:the )?work (?:of|under) this contract (?:involves|includes)[^:]*:\s*/i,
  /^(?:the )?works? (?:in|of|under) (?:this|the) (?:contract|tender|project) (?:includes?|involves?|consists of)(?: but (?:is )?not limited to)?:?\s*(?:the )?/i,
  /^the scope of this rf[a-z]+ includes (?:the )?(?:non-exclusive )?/i,
  /^the work for the project will be for /i,
  /^the successful (?:supplier|bidder|contractor) (?:is required|shall be required|will be required) to /i,
  /^(?:the )?non-exclusive /i,
  /^the purpose of (?:this|the) (?:n?rf[a-z]+|project|contract|request|assignment)(?: [a-z ]{0,40}?)? is to /i,
  /^the (?:successful )?(?:proponent|supplier|bidder|contractor) will be (?:the provider of|responsible for) /i,
  /^the city(?: of toronto)? is (?:seeking|interested in procuring|looking for|requesting)(?: proposals for)? /i,
  /^(?:the|this) n?rf[a-z]+ is an? /i,
  /^this n?rf[a-z]+ ?is ?to prospective suppliers to submit bids for (?:the performance of the work,?\s*)?(?:including )?/i,
];
const TITLE_NOISE = /^(?:an? (?:optional|mandatory) (?:information|site|pre-bid) meeting|the (?:optional|mandatory) (?:information|site|pre-bid) meeting|please see|refer to|https?:|if you do not have|it is the intention|notwithstanding|the solicitation is now open|this rf[a-z]+ is intended|suppliers on the current roster)|^\.?\d?\s*to prospective suppliers to submit bids for the performance of the work/i;
const BAD_TITLE = /invitation by the city$|^please see|^refer to|https?:|contract no\.?$|is seeking bids for$|^offers are invited$|performance of the work$|^to prospective|^(?:the )?following (?:suppliers?|firms?|bidders?)\b/i;

function stripLeadIns(t: string): string {
  for (let pass = 0; pass < 4; pass++) {
    const before = t;
    for (const re of TITLE_LEAD_INS) t = t.replace(re, "");
    if (t === before) break;
  }
  return t.trim();
}

function tidyTitle(t: string): string {
  t = t
    .replace(/^[\s•]+/, "")
    .split(/\s+(?:it is the intention|as (?:further )?(?:described|explained|detailed)|in ariba\b|please (?:see|access)|the scope of work is provided|(?:n?rf[a-z]+ )?response deadline)/i)[0]
    // A dash the City's export lost (stored as U+FFFD, shown as an apostrophe between spaces).
    .replace(/\s'\s/g, " – ")
    // A list ("item • item • item") becomes its first item, never "item •…".
    .split(/\s*•\s*/)[0]
    .replace(/[\s.;:,–…-]+$/, "")
    .trim();
  t = t.replace(/[-]/g, " ").replace(/^[^\p{L}\p{N}(]+/u, "").replace(/\s{2,}/g, " ").trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 140 ? `${t.slice(0, 137).trimEnd()}…` : t;
}

const RFX_LABEL: Record<string, string> = {
  RFT: "Tender", RFQ: "Quotation request", RFP: "Proposal request", NRFP: "Negotiated proposal request",
  RFSQ: "Supplier prequalification", RFI: "Request for information", REOI: "Expression of interest", OTP: "City sale",
};

/** A readable title: the work, then where. Never boilerplate, never a URL. */
export function intelTitle(description: string, rfx: string, doc: string, division?: string): string {
  const facts = extractFacts(description);
  const candidates: string[] = [];
  const board = torontoTitle(description) ?? titleFromDescription(description);
  if (board) candidates.push(stripLeadIns(board));
  for (const seg of facts.segments) {
    if (TITLE_NOISE.test(seg.text) || /^https?:/i.test(seg.text)) continue;
    candidates.push(stripLeadIns(seg.text));
  }
  let title = candidates.map(tidyTitle).find((t) => t.length >= 15 && !GENERIC_LEAD.test(t) && !BAD_TITLE.test(t) && !/^[a-z]/.test(t)) ?? null;
  if (title && /^[A-Z][^ ]* [^ ]*$/.test(title) && facts.scopeItems.length) title = null;
  if (!title && facts.scopeItems.length) {
    title = tidyTitle(facts.scopeItems.slice(0, 2).map((s) => s.value).join(", "));
  }
  if (title) {
    const named = facts.sites.map((s) => s.value.name).filter((n): n is string => !!n);
    if (named.length && !named.some((n) => title!.toLowerCase().includes(n.toLowerCase()))) {
      const more = facts.sites.length > 2 ? ` and ${facts.sites.length - 2} more` : "";
      title = `${title} at ${named.slice(0, 2).join(", ")}${more}`;
    }
    return title.length > 160 ? `${title.slice(0, 157).trimEnd()}…` : title;
  }
  const label = RFX_LABEL[rfx.toUpperCase()] ?? "Solicitation";
  return division ? `${label} ${doc} (${division})` : `${label} ${doc}`;
}

/* ------------------------------------------------------------ solicitations */

export function solicitationStage(rfxType: string, noticeType: string): Stage {
  if (/advance/i.test(noticeType)) return "presolicitation";
  if (/^(RFI|REOI)$/i.test(rfxType)) return "presolicitation";
  if (/^RFSQ$/i.test(rfxType)) return "prequalification";
  return "open_tender";
}

export function normalizeSolicitation(def: SourceDefinition, row: Record<string, unknown>): RowResult {
  const payload = retain(def, row);
  const parsed = parseDocNumber(payload["Document Number"]);
  if (!parsed) return { ok: false, nativeId: payload["Document Number"] == null ? null : String(payload["Document Number"]).slice(0, 40), reason: "no usable City document number" };
  const doc = parsed.doc;
  const description = tidyText(String(payload["Solicitation Document Description"] ?? ""));
  const rfx = String(payload["RFx (Solicitation) Type"] ?? "").trim();
  const notice = String(payload["NOIP (Notice of Intended Procurement) Type"] ?? "").trim();
  const issued = String(payload["Issue Date"] ?? "").slice(0, 10);
  const closes = String(payload["Submission Deadline"] ?? "").slice(0, 10);
  const divs = divisionList(payload["Division"]);
  const title = intelTitle(description, rfx, doc, divs[0]);
  const wards = wardNumbers(payload["Wards"]);
  const record: NormalizedRecord = {
    sourceId: def.id,
    nativeId: doc,
    kind: "opportunity",
    stage: solicitationStage(rfx, notice),
    country: "CA",
    issuer: TORONTO_ISSUER,
    issuerKey: divs[0] ? `toronto:${divisionKey(divs[0])}` : "toronto",
    title: title.slice(0, 400),
    reference: doc,
    category: categoryKey(payload["High Level Category"]),
    publishedOn: isDay(issued) ? issued : null,
    closesOn: isDay(closes) ? closes : null,
    awardedOn: null,
    fields: {
      rfx_type: rfx || null,
      notice_type: notice || null,
      divisions: divs,
      description,
      wards,
      citywide: wards.length === ALL_WARDS,
      alternate_refs: parsed.alternates,
      city_sale: /^OTP$/i.test(rfx) || /offer to purchase/i.test(String(payload["High Level Category"] ?? "")),
      // Derived from the description (not hashed): lets other records find this one by document number.
      referenced_docs: extractFacts(description).referencedDocs.map((d) => d.value).filter((d) => d !== doc),
    },
    contentHash: sha256(stableStringify(payload)),
  };
  return { ok: true, nativeId: doc, payload, record };
}

/* ------------------------------------------------------------ awards */

export interface AwardWinner {
  /** Business name, or null when the name looks like a private person (withheld). */
  name: string | null;
  withheld: boolean;
  amount: number | null;
  /** Which column the value came from; the two are different measures and are never mixed silently. */
  basis: "award_amount" | "initial_contract_value" | null;
  awardedOn: string | null;
  cancelledOn: string | null;
  city: string | null;
  province: string | null;
}

function parseWinners(cell: unknown): AwardWinner[] | null {
  let value: unknown = cell;
  try {
    if (typeof value === "string") value = JSON.parse(value);
    if (typeof value === "string") value = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(value)) return null;
  return value.flatMap((item): AwardWinner[] => {
    if (!item || typeof item !== "object") return [];
    const o = item as Record<string, unknown>;
    const raw = typeof o.Successful_Bidder === "string" ? o.Successful_Bidder.trim().replace(/\s+/g, " ") : "";
    if (!raw) return [];
    const publishable = isPublishableSupplier(raw);
    const awardAmount = parseAmount(o.Award_Amount == null ? undefined : String(o.Award_Amount));
    const initial = parseAmount(o.Initial_Contract_Val == null ? undefined : String(o.Initial_Contract_Val).replace(/\s*CAD\s*$/i, ""));
    const date = [o.Date_Awarded, o.AwardedDate].find((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d));
    const cancelled = typeof o.Cancellation_Date === "string" && /^\d{4}-\d{2}-\d{2}/.test(o.Cancellation_Date) ? o.Cancellation_Date.slice(0, 10) : null;
    return [{
      name: publishable ? tidySupplierName(raw) : null,
      withheld: !publishable,
      amount: awardAmount ?? initial,
      basis: awardAmount != null ? "award_amount" : initial != null ? "initial_contract_value" : null,
      awardedOn: date?.slice(0, 10) ?? null,
      cancelledOn: cancelled,
      city: typeof o.city === "string" && o.city.trim() ? o.city.trim() : null,
      province: typeof o.province === "string" && o.province.trim() ? o.province.trim() : null,
    }];
  });
}

export function normalizeAward(def: SourceDefinition, row: Record<string, unknown>): RowResult {
  const kept = retain(def, row);
  const parsed = parseDocNumber(kept["Document Number"]);
  if (!parsed) return { ok: false, nativeId: kept["Document Number"] == null ? null : String(kept["Document Number"]).slice(0, 40), reason: "no usable City document number" };
  const doc = parsed.doc;
  const winners = parseWinners(kept["Award"]);
  if (!winners) return { ok: false, nativeId: doc, reason: "Award cell is not the City's JSON winner list" };
  // The stored observation keeps winners without street addresses or personal names.
  const payload = { ...kept, Award: winners };
  const description = tidyText(String(kept["Solicitation Document Description"] ?? ""));
  const rfx = String(kept["RFx (Solicitation) Type"] ?? "").trim();
  const divs = divisionList(kept["Division"]);
  const dates = winners.map((w) => w.awardedOn).filter(isDay).sort();
  const authority = String(kept["Award Authority Obtained Date"] ?? "").slice(0, 10);
  const allCancelled = winners.length > 0 && winners.every((w) => w.cancelledOn);
  const record: NormalizedRecord = {
    sourceId: def.id,
    nativeId: doc,
    kind: "award",
    stage: allCancelled ? "cancelled" : "awarded",
    country: "CA",
    issuer: TORONTO_ISSUER,
    issuerKey: divs[0] ? `toronto:${divisionKey(divs[0])}` : "toronto",
    title: (titleFromDescription(description) ?? `${rfx || "Contract"} ${doc}`).slice(0, 400),
    reference: doc,
    category: categoryKey(kept["High Level Category"]),
    publishedOn: null,
    closesOn: null,
    awardedOn: dates[dates.length - 1] ?? (isDay(authority) ? authority : null),
    fields: {
      rfx_type: rfx || null,
      divisions: divs,
      description,
      winners,
      alternate_refs: parsed.alternates,
      authority_on: isDay(authority) ? authority : null,
      wards: wardNumbers(kept["Wards"]),
    },
    contentHash: sha256(stableStringify(payload)),
  };
  return { ok: true, nativeId: doc, payload, record };
}

export function normalizerFor(def: SourceDefinition): (row: Record<string, unknown>) => RowResult {
  if (def.kind === "opportunity") return (row) => normalizeSolicitation(def, row);
  if (def.kind === "award") return (row) => normalizeAward(def, row);
  throw new Error(`no normalizer for ${def.id}`);
}
