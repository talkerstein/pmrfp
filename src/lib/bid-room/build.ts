/**
 * What a Bid Room shows about a tender: the "what to hand in" list and the
 * "should you bid?" signs. Pure: every line comes from the notice (as the bid
 * check read it), from the general checklist by province the tender page
 * already uses, or from the member's own profile. Nothing is scored, and the
 * signs never add up to an answer: the member decides.
 *
 * The words (en/fr/es) are in i18n/messages/bidRoom.ts.
 */
import type { BidCheck } from "@/lib/bid-check/schema";
import type { PrepareItem, PrepareKey } from "@/lib/rfp-detail/prepare";

/**
 * One id per subject, whatever said it first. A tick on "insurance" from the
 * general list stays ticked when the notice's own insurance line shows up a
 * day later. These ids are stored: never rename one.
 */
export const ITEM_IDS = [
  "siteVisit", "insurance", "workersComp", "bonding", "safety", "licences", "rbq", "securityClearance", "experience", "setAside",
  "qcTax", "qcAmp", "forms", "ontarioForms", "samGov", "addenda",
] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export interface CheckItem {
  id: ItemId;
  /** "notice": the notice says so. "usual": a general list for the place, not read from this notice. */
  from: "notice" | "usual";
  /** What the notice says about it, as stated (English, like everywhere the bid check shows). */
  stated?: string;
  /** The general checklist line behind a "usual" item, for its longer explanation. */
  prepare?: PrepareItem;
}

/** General checklist lines a bidder hands in or gets ready. The rest of that list is background, not a task. */
const USUAL: Partial<Record<PrepareKey, ItemId>> = {
  insurance: "insurance",
  workersComp: "workersComp",
  workersCompUs: "workersComp",
  bonding: "bonding",
  safety: "safety",
  corOntario: "safety",
  corAlberta: "safety",
  corTowns: "safety",
  licences: "licences",
  licenceUs: "licences",
  licenceQuebec: "rbq",
  qcTax: "qcTax",
  qcAmp: "qcAmp",
  forms: "forms",
  formsOntario: "ontarioForms",
  samGov: "samGov",
};

/**
 * The notice's own requirements first, then what is usual for the place.
 * A subject appears once. When the notice says something is NOT needed, the
 * general list doesn't bring it back. `official`: the buyer has a notice of
 * its own somewhere else, where addenda come out. A job that lives only on
 * PMRFP has none.
 */
export function checklistFor(check: BidCheck | null, prepare: readonly PrepareItem[], official: boolean): CheckItem[] {
  const notice: CheckItem[] = [];
  const notNeeded = new Set<ItemId>();
  if (check) {
    const say = (id: ItemId, detail: string) => notice.push({ id, from: "notice", ...(detail.trim() ? { stated: detail.trim() } : {}) });
    const requirement = (id: ItemId, r: { status: "required" | "not_required" | "unknown"; detail: string }) => {
      if (r.status === "required") say(id, r.detail);
      else if (r.status === "not_required") notNeeded.add(id);
    };
    if (check.setAside.trim()) say("setAside", check.setAside);
    if (check.siteVisit.status === "mandatory") say("siteVisit", check.siteVisit.detail);
    requirement("insurance", check.insurance);
    requirement("bonding", check.bonding);
    requirement("securityClearance", check.securityClearance);
    if (check.licences.length) say("licences", check.licences.join(", "));
    if (check.experience.trim()) say("experience", check.experience);
  }
  const seen = new Set<ItemId>(notice.map((i) => i.id));
  // The notice named the RBQ licence among its licences: one line is enough.
  if (check?.licences.some((l) => /\brbq\b|r[ée]gie du b[âa]timent/i.test(l))) seen.add("rbq");
  const usual: CheckItem[] = [];
  const add = (item: CheckItem) => {
    if (seen.has(item.id) || notNeeded.has(item.id)) return;
    seen.add(item.id);
    usual.push(item);
  };
  for (const p of prepare) {
    const id = USUAL[p.key];
    if (id) add({ id, from: "usual", prepare: p });
  }
  add({ id: "experience", from: "usual" });
  if (official) add({ id: "addenda", from: "usual" });
  return [...notice, ...usual];
}

const SAYS_NO = /^(?:no|non|not|none|nope|never|n\/?a|pas|aucune?|ningun[oa]?|sin|expired|lapsed|expirée?|expirad[oa]|inacti\p{L}*|vencid[oa]|cancel\p{L}*|pending|en attente|pendiente)(?!\p{L})/iu;

/**
 * Insurance and workers' compensation are free text on a profile ("Active",
 * "Insured", but also "No" or "Expired"). It speaks for the member only when
 * it isn't a no. "No. 1234567" is an account number.
 */
export function onProfile(answer: string | null | undefined): boolean {
  const text = answer?.trim() ?? "";
  return text !== "" && (/^no\.?\s*[#:]?\s*\d/i.test(text) || !SAYS_NO.test(text));
}

/** How the member's profile lines up with one side (trade or area) of the tender. "unset": nothing on the profile yet. */
export type Fit = "yes" | "no" | "unset" | "unknown";

export interface SignInput {
  /** Whole days left; null when the tender gives no closing date. */
  days: number | null;
  trade: Fit;
  area: Fit;
  check: BidCheck | null;
  /** Self-reported on the member's profile. */
  insurance: boolean;
  /** Null where it doesn't apply (the U.S.). */
  workersComp: boolean | null;
  projects: number;
  references: number;
  /** The documents are expected in French and the page is not in French. */
  frenchDocuments: boolean;
}

export type SignKey =
  | "trade" | "area" | "time" | "insurance" | "workersComp" | "projects" | "references"
  | "notTrade" | "noTrades" | "notArea" | "noAreas" | "shortTime" | "siteVisit" | "bonding" | "securityClearance" | "setAside"
  | "noInsurance" | "noWorkersComp" | "noProjects" | "french" | "watch";

export interface Sign {
  key: SignKey;
  /** The notice's own words, or a number for the line. */
  detail?: string;
  n?: number;
}

/** Days that count as enough to price a job, and as short. Between the two the page says neither. */
export const ROOMY_DAYS = 10;
export const SHORT_DAYS = 5;

/** Signs in the member's favour, and what to check before saying yes. Each is one fact. */
export function signsFor(i: SignInput): { good: Sign[]; check: Sign[] } {
  const good: Sign[] = [];
  const check: Sign[] = [];
  const say = (list: Sign[], key: SignKey, detail?: string) => list.push({ key, ...(detail?.trim() ? { detail: detail.trim() } : {}) });

  if (i.trade === "yes") say(good, "trade");
  else if (i.trade === "no") say(check, "notTrade");
  else if (i.trade === "unset") say(check, "noTrades");

  if (i.area === "yes") say(good, "area");
  else if (i.area === "no") say(check, "notArea");
  else if (i.area === "unset") say(check, "noAreas");

  if (i.days !== null && i.days >= ROOMY_DAYS) good.push({ key: "time", n: i.days });
  if (i.days !== null && i.days >= 0 && i.days <= SHORT_DAYS) check.push({ key: "shortTime", n: i.days });

  if (i.check) {
    if (i.check.setAside.trim()) say(check, "setAside", i.check.setAside);
    if (i.check.siteVisit.status === "mandatory") say(check, "siteVisit", i.check.siteVisit.detail);
    if (i.check.bonding.status === "required") say(check, "bonding", i.check.bonding.detail);
    if (i.check.securityClearance.status === "required") say(check, "securityClearance", i.check.securityClearance.detail);
  }

  if (i.insurance) say(good, "insurance");
  else say(check, "noInsurance");
  if (i.workersComp === true) say(good, "workersComp");
  else if (i.workersComp === false) say(check, "noWorkersComp");

  if (i.projects > 0) good.push({ key: "projects", n: i.projects });
  else say(check, "noProjects");
  if (i.references > 0) good.push({ key: "references", n: i.references });

  if (i.frenchDocuments) say(check, "french");
  for (const w of i.check?.watchOuts ?? []) if (w.trim()) say(check, "watch", w);
  return { good, check };
}
