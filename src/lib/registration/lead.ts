import { escHtml } from "@/lib/email/parts";
import { validPersonName } from "./person-name";

/**
 * Who signed up, in one shape for the admin email, the admin record page and
 * (later) the CRM. Built only from stored or just-submitted values: nothing
 * here guesses a name from an email address or invents a missing field.
 */
export interface LeadRecord {
  userId: string;
  email: string;
  /** true = confirmed by the auth provider; false = not yet; null = unknown. */
  emailVerified: boolean | null;
  fullName: string | null;
  role: string;
  /** Buyers only: what kind of organization (lib/auth/org-kind). */
  buyerKind: "builder" | "landlord" | null;
  company: string | null;
  /** First entry is the primary one. */
  categories: { slug: string; name: string }[];
  regions: { slug: string; name: string }[];
  city: string | null;
  province: string | null;
  country: string | null;
  website: string | null;
  phone: string | null;
  /** The listing's profile_status after the spam check; null when there is no listing. */
  listingStatus: string | null;
  /** Readable first-touch channel (lib/attribution/channel), when known. */
  source: string | null;
  /** Marketing email permission; null = not known here. */
  marketingConsent: boolean | null;
  method: "email" | "google" | null;
  onboardingCompleted: boolean;
}

export type LeadStage = "qualified" | "review" | "pending" | "not_applicable";
export type MissingField = "verified_email" | "name" | "onboarding" | "company" | "category" | "region" | "province";

export interface Qualification {
  stage: LeadStage;
  missing: MissingField[];
}

const LISTING_ROLES = new Set(["trade", "supplier"]);
const BUYER_ROLES = new Set(["property_manager", "real_estate_agent"]);

/**
 * Qualified = verified email + a person's name + onboarding done + the
 * role's own facts (listing roles: company, a category and a region; buyers:
 * a company, or a landlord's own name, and a province) + not held by the
 * spam check. Accounts that are not business leads (browsing, job seekers,
 * public buyers) are "not_applicable". Objective is not part of the rule yet:
 * there is nowhere to store it (docs/registration/proposals).
 */
export function qualifyLead(lead: LeadRecord): Qualification {
  const listing = LISTING_ROLES.has(lead.role);
  const buyer = BUYER_ROLES.has(lead.role);
  if (!listing && !buyer) return { stage: "not_applicable", missing: [] };
  const missing: MissingField[] = [];
  if (lead.emailVerified !== true) missing.push("verified_email");
  if (!validPersonName(lead.fullName)) missing.push("name");
  if (!lead.onboardingCompleted) missing.push("onboarding");
  const company = present(lead.company);
  if (listing) {
    if (!company) missing.push("company");
    if (!lead.categories.length) missing.push("category");
    if (!lead.regions.length) missing.push("region");
  } else {
    if (!company && lead.buyerKind !== "landlord") missing.push("company");
    if (!present(lead.province)) missing.push("province");
  }
  if (missing.length) return { stage: "pending", missing };
  if (listing && lead.listingStatus && lead.listingStatus !== "approved") return { stage: "review", missing };
  return { stage: "qualified", missing };
}

export function roleLabel(role: string, buyerKind: LeadRecord["buyerKind"]): string {
  if (role === "property_manager") return buyerKind === "builder" ? "General contractor" : buyerKind === "landlord" ? "Landlord" : "Property manager";
  return ({
    trade: "Trade contractor",
    supplier: "Supplier",
    real_estate_agent: "Real estate agent",
    talent: "Tradesperson (jobs)",
    visitor: "Browsing only",
    public_buyer: "Public buyer",
  } as Record<string, string>)[role] ?? "Other";
}

const MISSING_LABEL: Record<MissingField, string> = {
  verified_email: "email not verified",
  name: "person's name",
  onboarding: "account setup not finished",
  company: "company name",
  category: "trade or product category",
  region: "service region",
  province: "province or state",
};

export function missingLabel(field: MissingField): string {
  return MISSING_LABEL[field];
}

const LISTING_LABEL: Record<string, string> = {
  approved: "Live in the directory",
  pending_review: "Held by the spam check for review",
  rejected: "Rejected by the spam check",
};

export interface LeadEmail {
  subject: string;
  /** Plain-text part: the same facts as the HTML. */
  text: string;
  /** Inner HTML (no layout, no button): send.ts wraps it. */
  bodyHtml: string;
  title: string;
  link: string;
  cta: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The admin record for one account, or the pending list when the id is unknown or malformed. */
export function adminLeadLink(base: string, userId: string | null | undefined): string {
  const root = base.replace(/\/+$/, "");
  return userId && UUID.test(userId) ? `${root}/admin/users/${userId.toLowerCase()}` : `${root}/admin/users?stage=pending`;
}

function present(value: string | null | undefined): string | null {
  const v = typeof value === "string" ? oneLine(value) : "";
  return v ? v : null;
}

/** No line breaks or control characters, capped: safe in a subject and in a text row. */
function oneLine(value: string, max = 200): string {
  const flat = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(flat);
  return chars.length > max ? chars.slice(0, max - 1).join("") + "…" : flat;
}

function place(lead: LeadRecord): string | null {
  const parts = [present(lead.city), present(lead.province)].filter(Boolean);
  return parts.length ? parts.join(", ") : null;
}

function market(lead: LeadRecord): string {
  return place(lead) ?? present(lead.regions[0]?.name) ?? "Market not given";
}

export interface LeadFacts {
  /** "Name — Company". */
  who: string;
  /** "Role • first categories". */
  what: string;
  rows: [string, string][];
  /** "Profile: … | Email: … | Stage: …". */
  status: string;
  headline: string;
  subject: string;
}

const STAGE_LABEL: Record<LeadStage, string> = {
  qualified: "Qualified",
  review: "Needs review",
  pending: "Pending",
  not_applicable: "Not a business lead",
};

export function stageLabel(stage: LeadStage): string {
  return STAGE_LABEL[stage];
}

/**
 * The one view model behind the admin email (subject, text part, HTML part)
 * and the admin record page. Values are plain text, flattened to one line
 * and capped; the HTML renderers escape them.
 */
export function leadFacts(lead: LeadRecord, q: Qualification): LeadFacts {
  const label = roleLabel(lead.role, lead.buyerKind);
  const supplier = lead.role === "supplier";
  const name = present(lead.fullName) ? oneLine(lead.fullName!) : null;
  const company = present(lead.company);
  // No category is stored as "primary" yet (docs/registration/proposals), so all are listed in taxonomy order.
  const categories = lead.categories.map((c) => oneLine(c.name || c.slug));
  const primary = categories.length > 1 ? `${categories[0]} +${categories.length - 1}` : categories[0];
  const verified = lead.emailVerified === true ? "verified" : lead.emailVerified === false ? "not verified" : "verification unknown";

  const rows: [string, string][] = [
    ["Name", name ?? "Not provided"],
    ["Company", company ?? (lead.buyerKind === "landlord" ? "Independent owner" : "Not provided")],
    ["Email", `${oneLine(lead.email)} (${verified})`],
    ["Signed up as", label],
  ];
  if (LISTING_ROLES.has(lead.role)) {
    rows.push([supplier ? "Product categories" : "Trades", categories.length ? categories.join(", ") : "Not provided"]);
    rows.push([supplier ? "Sales markets" : "Service regions", lead.regions.length ? lead.regions.map((r) => oneLine(r.name || r.slug)).join(", ") : "Not provided"]);
  }
  const where = [place(lead), present(lead.country)].filter(Boolean).join(", ");
  if (where) rows.push(["Location", where]);
  if (present(lead.phone)) rows.push(["Phone", oneLine(lead.phone!)]);
  if (present(lead.website)) rows.push(["Website", oneLine(lead.website!)]);
  rows.push(["Objective", "Not collected yet"]);
  if (lead.listingStatus) rows.push(["Listing", LISTING_LABEL[lead.listingStatus] ?? oneLine(lead.listingStatus)]);
  if (present(lead.source)) rows.push(["Source", oneLine(lead.source!)]);
  if (lead.marketingConsent !== null) rows.push(["Marketing permission", lead.marketingConsent ? "Granted" : "Not granted"]);
  if (lead.method) rows.push(["Sign-up method", lead.method === "google" ? "Google" : "Email"]);
  if (q.missing.length) rows.push(["Missing", q.missing.map(missingLabel).join("; ")]);

  const kind = supplier ? "supplier" : lead.role === "trade" ? "trade lead" : `${label.toLowerCase()} lead`;
  const headline = q.stage === "qualified" ? `New qualified ${kind}`
    : q.stage === "review" ? "Lead needs review"
    : "Registration pending";
  const subjectFacts = q.stage === "pending"
    ? [label, lead.emailVerified === true ? "Profile incomplete" : "Email not verified"]
    : [label === "Trade contractor" || supplier ? primary ?? label : label, market(lead)];
  const subject = oneLine(`[PMRFP] ${headline} | ${subjectFacts.join(" | ")}`, 180);

  const who = [name ?? "Name not provided", company].filter(Boolean).join(" — ");
  const what = [label, categories.slice(0, 3).join(", ")].filter(Boolean).join(" • ");
  const status = [
    `Profile: ${q.missing.some((m) => m !== "verified_email") ? "Incomplete" : "Complete"}`,
    `Email: ${lead.emailVerified === true ? "Verified" : lead.emailVerified === false ? "Not verified" : "Unknown"}`,
    `Stage: ${stageLabel(q.stage)}`,
  ].join(" | ");
  return { who, what, rows, status, headline, subject };
}

/**
 * The admin email for one account: the subject, the text part and the HTML
 * part all come from leadFacts, and every value a user typed is escaped in
 * the HTML and flattened in the text.
 */
export function leadEmail(lead: LeadRecord, q: Qualification, base: string): LeadEmail {
  const { who, what, rows, status, headline, subject } = leadFacts(lead, q);
  const link = adminLeadLink(base, lead.userId);
  const cta = q.stage === "pending" ? "Open pending registration" : "Open this lead";

  const text = [who, what, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", status, "", `${cta}: ${link}`].join("\n");
  const bodyHtml = `<p style="margin:0 0 4px 0;font-size:18px;color:#0F172A"><strong>${escHtml(who)}</strong></p>
<p style="margin:0 0 16px 0">${escHtml(what)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:100%">
${rows.map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;vertical-align:top;white-space:nowrap;color:#64748B">${escHtml(k)}</td><td style="padding:4px 0;color:#0F172A">${escHtml(v)}</td></tr>`).join("\n")}
</table>
<p style="margin:16px 0 0 0;font-size:14px">${escHtml(status)}</p>`;

  return { subject, text, bodyHtml, title: headline, link, cta };
}
