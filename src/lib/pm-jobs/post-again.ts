/**
 * "Post again": a manager's past RFP → the new-RFP form's defaults. Pure,
 * shared by the server read and the tests.
 *
 * Everything about the job is copied (wording, trades, place, budget, how
 * to respond, contact). Nothing about its timing is: the deadline is left
 * blank so the manager has to set a new one. Opening the form writes
 * nothing; the copy only becomes a new RFP when the manager submits it.
 */

import { GC_PACKAGE } from "@/lib/gc/packages";

/** The stored RFP, with its region, property type and trades as slugs. */
export interface PostAgainSource {
  title: string;
  summary: string | null;
  scope: string | null;
  requirements: string | null;
  submission_instructions: string | null;
  city: string | null;
  province: string | null;
  budget_min: number | string | null;
  budget_max: number | string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  contact_visibility: string | null;
  region_slug: string | null;
  property_type_slug: string | null;
  categories: string[];
}

/** What the RFP form takes (components/forms/rfp-post-form RfpPostDefaults, the fields this sets). */
export interface PostAgainPrefill {
  title: string;
  summary: string;
  scope: string;
  requirements?: string;
  categories: string[];
  propertyType?: string;
  regionSlug?: string;
  city?: string;
  province?: string;
  budgetMin?: number;
  budgetMax?: number;
  submissionInstructions?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  contactVisibility?: string;
  /** Shown above the form: where the wording came from, and that the dates are blank. */
  retenderNotice: string;
}

/** The choices the form offers today; a slug that has since been retired is dropped. */
export interface PostAgainChoices {
  categories: readonly { slug: string }[];
  regions: readonly { slug: string }[];
  propertyTypes: readonly { slug: string }[];
}

// Same three values the form offers (lib/validations rfpPostSchema.contactVisibility).
const CONTACT_VISIBILITY = new Set(["public_contact", "pmrfp_mediated", "anonymous_until_interest_approved"]);

const text = (v: string | null | undefined) => v?.trim() ?? "";
const amount = (v: number | string | null) => {
  const n = v == null || v === "" ? NaN : Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

/** Sub-trade packages have their own form; only plain RFPs can be posted again from here. */
export function canPostAgain(row: { source_type?: string | null }): boolean {
  return row.source_type !== GC_PACKAGE;
}

export function buildPostAgainPrefill(source: PostAgainSource, choices: PostAgainChoices, notice: string): PostAgainPrefill {
  const has = (list: readonly { slug: string }[], slug: string | null) => !!slug && list.some((x) => x.slug === slug);
  const out: PostAgainPrefill = {
    title: text(source.title).slice(0, 200),
    summary: text(source.summary),
    scope: text(source.scope),
    categories: [...new Set(source.categories)].filter((slug) => has(choices.categories, slug)),
    retenderNotice: notice.replace("{title}", text(source.title)),
  };
  if (text(source.requirements)) out.requirements = text(source.requirements);
  if (text(source.submission_instructions)) out.submissionInstructions = text(source.submission_instructions);
  if (has(choices.propertyTypes, source.property_type_slug)) out.propertyType = source.property_type_slug as string;
  if (has(choices.regions, source.region_slug)) out.regionSlug = source.region_slug as string;
  if (text(source.city)) out.city = text(source.city);
  if (text(source.province)) out.province = text(source.province);
  const min = amount(source.budget_min);
  const max = amount(source.budget_max);
  if (min) out.budgetMin = min;
  if (max) out.budgetMax = max;
  if (text(source.contact_name)) out.contactName = text(source.contact_name);
  if (text(source.contact_email)) out.contactEmail = text(source.contact_email);
  if (text(source.contact_phone)) out.contactPhone = text(source.contact_phone);
  if (source.contact_visibility && CONTACT_VISIBILITY.has(source.contact_visibility)) out.contactVisibility = source.contact_visibility;
  return out;
}
