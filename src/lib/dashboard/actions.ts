"use server";

import { redirect } from "next/navigation";
import { companyEditorGate } from "@/lib/onboarding/set-up";
import { RFPS_TAG } from "@/lib/supabase/public-cache";
import { revalidatePath, revalidateTag } from "next/cache";
import { headers } from "next/headers";
import { after } from "next/server";
import { nativeTownPageFor, postNativeTown } from "@/lib/town-jobs/native-post";
import { finishTownPost, townPageFor, type TownPage } from "@/lib/town-jobs/server";
import { parseTownPostFields, townPostColumns, type TownPostFields } from "@/lib/town-jobs/post";
import { TOWN_SOURCE } from "@/lib/town-jobs/rules";
import { createClient } from "@/lib/supabase/server";
import { isServiceConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { createServiceClient } from "@/lib/supabase/service";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { postVpsRfp } from "@/lib/d1/vps-rfp-post";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { closeVpsRfp } from "@/lib/d1/vps-rfp-close";
import { readVpsCompanySelections, updateVpsCompanyProfile } from "@/lib/d1/vps-company-profile";
import { isSchemaMissing } from "@/lib/projects/compat";
import { pendingReviewCount } from "@/lib/pm-jobs/server";
import { getSession, type SessionContext } from "@/lib/access/access";
import { isUsState } from "@/lib/geo";
import { companyProfileSchema, rfpPostSchema } from "@/lib/validations";
import { sendAdminListingRejected, sendAdminNewRfp } from "@/lib/email/send";
import {
  GC_PACKAGE,
  GC_UNAVAILABLE_MESSAGE,
  gcPackageTitle,
  isGcSchemaMissingError,
  parseAwardRef,
} from "@/lib/gc/packages";
import { getLinkableAward } from "@/lib/gc/data";
import { linkRetenderRfp } from "@/lib/contracts/server";
import type { ActionState } from "@/lib/auth/actions";
import { getDictionary } from "@/i18n/dictionaries";
import { logAudit } from "@/lib/audit";
import { EVENT, trackEvent } from "@/lib/analytics";
import { profileStatusPatch, reviewChanges } from "@/lib/organizations/profile-review";
import { screenOrganization, recordOrgRisk } from "@/lib/spam/server";
import { purgeOutCache } from "@/lib/links/data";
import { websiteDomain } from "@/lib/badge/install";
import { FINISH_PATH, isListingStep, patchChanges, stepPatch, stepsFor } from "@/lib/organizations/listing-steps";
import { INSURED } from "@/lib/organizations/insurance";
import { DEFAULT_LOCALE, isEnabledLocale, localizePath, splitLocale, type Locale } from "@/i18n/config";

/**
 * The language to answer in: a hidden `lang` field if the form sends one
 * (<input type="hidden" name="lang" value={useLang()} />), otherwise the page
 * the form was posted from (Referer, e.g. /fr/dashboard/company). English
 * when neither says otherwise, so English messages never change.
 */
async function actionLang(formData: FormData): Promise<Locale> {
  const field = formData.get("lang");
  if (isEnabledLocale(field)) return field;
  const referer = (await headers()).get("referer");
  if (referer) {
    try {
      const { lang } = splitLocale(new URL(referer).pathname);
      if (isEnabledLocale(lang)) return lang;
    } catch {
      // Not a URL; fall through to English.
    }
  }
  return DEFAULT_LOCALE;
}

function messagesFor(lang: Locale) {
  return getDictionary(lang).dash.actions;
}

/** What a save led to. A suspended company is in no review queue, so it is only told that it is saved. */
function savedMessage(t: ReturnType<typeof messagesFor>, status: string): string {
  return status === "approved" ? t.savedLive : status === "suspended" ? t.savedOnly : t.saved;
}

/** A zod message from src/lib/validations.ts in the form's language (unknown ones stay as they are). */
function validationMessage(lang: Locale, message: string | undefined, fallback: string): string {
  if (!message) return fallback;
  return messagesFor(lang).validation[message] ?? message;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "rfp";
}

function completion(fields: Record<string, unknown>, cats: number, regs: number): number {
  const checks = [
    Boolean(fields.shortDescription),
    Boolean(fields.fullDescription),
    Boolean(fields.website),
    Boolean(fields.phone),
    Boolean(fields.city),
    Boolean(fields.insuranceStatus),
    cats > 0,
    regs > 0,
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

/**
 * Our own Supabase logos bucket, or null (including empty/cleared). Prevents
 * URL injection from a malicious client.
 */
function ownLogoUrl(raw: string): string | null {
  const url = raw.trim();
  if (!url) return null;
  try {
    const supabaseHost = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
    const parsed = new URL(url);
    if (
      parsed.protocol === "https:" &&
      parsed.host === supabaseHost &&
      parsed.pathname.includes("/storage/v1/object/public/logos/")
    ) {
      return url;
    }
  } catch {
    // Not a URL; treated as no logo.
  }
  return null;
}

type OrganizationRow = NonNullable<SessionContext["organization"]>;

/**
 * Everything a company's own edit sets off, for the full form and the
 * one-question flow alike. Earn the link + spam check (lib/links, lib/spam). A
 * new website domain starts the badge check over (the old install was on
 * another site), and the click-out cache forgets the old address. A changed
 * name, website or email on a directory listing is screened again: a blocked
 * domain or a very high score takes the listing page down (rejected); a score
 * of 3 to 5 flags it for the admin queue and, if it was live, keeps it live but
 * nofollow/noindex.
 */
async function afterProfileEdit(
  session: SessionContext,
  before: OrganizationRow,
  patch: Partial<OrganizationRow>,
  nextStatus: ReturnType<typeof profileStatusPatch>,
): Promise<void> {
  const orgId = before.id;
  const merged = { ...before, ...patch };
  if (isServiceConfigured()) {
    const service = createServiceClient();
    if (websiteDomain(before.website) !== websiteDomain(merged.website)) {
      await service.from("organizations").update({ link_badge: false, link_earned_at: null }).eq("id", orgId);
    }
    purgeOutCache();
    const listing = before.organization_type === "trade_company" || before.organization_type === "supplier";
    const trustChanged = reviewChanges(before, patch).some((c) => c.field === "name" || c.field === "website" || c.field === "email");
    if (listing && (trustChanged || before.profile_status !== "approved")) {
      const risk = await screenOrganization(service, {
        organizationId: orgId,
        name: merged.name,
        website: merged.website,
        email: merged.email,
        accountEmail: session.profile.email,
        phone: merged.phone,
        shortDescription: merged.short_description,
        fullDescription: merged.full_description,
        city: merged.city,
        province: merged.province,
        country: before.country,
        userId: session.userId,
      }).catch(() => null);
      if (risk && !risk.skipped) {
        const goesPending = (nextStatus ?? before.profile_status) !== "approved";
        await recordOrgRisk(service, orgId, risk, "profile_edit", risk.hold && goesPending);
        if (risk.reject) {
          await service.from("organizations").update({ profile_status: "rejected" }).eq("id", orgId);
          await logAudit({ actorUserId: session.userId, action: "organization.spam_rejected", entityType: "organization", entityId: orgId, metadata: { score: risk.score, reasons: risk.reasons.map((r) => r.detail) } });
          await sendAdminListingRejected({ name: merged.name, website: merged.website, email: merged.email, score: risk.score, reasons: risk.reasons.map((r) => r.detail) }).catch(() => undefined);
        } else if (risk.hold) {
          await logAudit({ actorUserId: session.userId, action: "organization.spam_held", entityType: "organization", entityId: orgId, metadata: { score: risk.score, reasons: risk.reasons.map((r) => r.detail) } });
        }
      }
    }
  }

  if (before.profile_status === "approved") {
    // One audit entry per flagged edit (the trigger keeps the running diff).
    const changes = reviewChanges(before, patch);
    if (changes.length) {
      await logAudit({
        actorUserId: session.userId,
        action: "organization.profile_edited",
        entityType: "organization",
        entityId: orgId,
        metadata: { changes },
      });
    }
  }
}

export async function updateCompanyProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = await actionLang(formData);
  const t = messagesFor(lang);
  const native = isVpsLiveCustomerAuth();
  if (!native && !isSupabaseConfigured()) return { error: t.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));
  // No company to save into: finish set-up (it creates one) rather than an error they can't act on.
  if (!session.organization) {
    if (companyEditorGate(session) === "onboarding") redirect(localizePath("/onboarding", lang));
    return { error: t.noOrg };
  }

  const categories = formData.getAll("categories").map(String);
  const regions = formData.getAll("regions").map(String);
  const propertyTypes = formData.getAll("propertyTypes").map(String);

  const parsed = companyProfileSchema.safeParse({
    name: formData.get("name"),
    website: formData.get("website") ?? "",
    phone: formData.get("phone") ?? "",
    email: formData.get("email"),
    addressLine1: formData.get("addressLine1") ?? "",
    city: formData.get("city") ?? "",
    province: formData.get("province") ?? "",
    postalCode: formData.get("postalCode") ?? "",
    shortDescription: formData.get("shortDescription") ?? "",
    fullDescription: formData.get("fullDescription") ?? "",
    yearsInBusiness: formData.get("yearsInBusiness") || undefined,
    employeeCountRange: formData.get("employeeCountRange") ?? "",
    insuranceStatus: formData.get("insuranceStatus") ?? "",
    insurancePolicyNumber: native ? formData.get("insurancePolicyNumber") ?? undefined : undefined,
    removeInsuranceLine: native && formData.get("removeInsuranceLine") === "on",
    wsibStatus: formData.get("wsibStatus") ?? "",
    emergencyService: formData.get("emergencyService") === "on",
    publicContactVisibility: (formData.get("publicContactVisibility") as string) ?? "request_intro",
    categories,
    regions,
    propertyTypes,
  });
  if (!parsed.success) return { error: validationMessage(lang, parsed.error.issues[0]?.message, t.checkForm) };
  const d = parsed.data;

  const orgId = session.organization.id;
  const score = completion(d, categories.length, regions.length);
  if (native) {
    try {
      const result = await updateVpsCompanyProfile(session, d, formData.get("logoUrl")?.toString().trim() ?? null, score);
      purgeOutCache();
      revalidatePath("/dashboard/company");
      if (result.rejected) {
        const { score, reasons } = result.rejected;
        after(async () => {
          await sendAdminListingRejected({ name: d.name, website: d.website ?? null, email: d.email,
            score, reasons: reasons.map(reason => reason.detail) }).catch(() => undefined);
        });
      }
      return { success: savedMessage(t, result.status) };
    } catch {
      return { error: t.saveFailed };
    }
  }
  const supabase = await createClient();

  const logoUrl = ownLogoUrl(formData.get("logoUrl")?.toString() ?? "");

  // Approved stays approved: an edit no longer takes a company out of the
  // directory, PM job alerts or free responses. Trust-field edits are flagged
  // for an admin's look by the database (lib/organizations/profile-review).
  // Draft, pending and rejected companies go to pending_review as before and a
  // suspended one stays suspended, so an edit never approves anyone.
  const before = session.organization;
  const nextStatus = profileStatusPatch(before.profile_status);
  const patch = {
    name: d.name,
    website: d.website || null,
    phone: d.phone || null,
    email: d.email,
    address_line_1: d.addressLine1 || null,
    city: d.city || null,
    province: d.province || null,
    // Country-first: keep the country in step with the province/state.
    ...(d.province ? { country: isUsState(d.province) ? "United States" : "Canada" } : {}),
    postal_code: d.postalCode || null,
    short_description: d.shortDescription || null,
    full_description: d.fullDescription || null,
    years_in_business: d.yearsInBusiness ?? null,
    employee_count_range: d.employeeCountRange || null,
    insurance_status: d.insuranceStatus || null,
    wsib_status: d.wsibStatus || null,
    emergency_service: d.emergencyService ?? false,
    public_contact_visibility: d.publicContactVisibility,
    logo_url: logoUrl,
    profile_completion_score: score,
    ...(nextStatus ? { profile_status: nextStatus } : {}),
  };
  const { error } = await supabase.from("organizations").update(patch).eq("id", orgId);
  if (error) return { error: t.saveFailed };

  await afterProfileEdit(session, before, patch, nextStatus);

  // Replace taxonomy links.
  const [{ data: catRows }, { data: regRows }, { data: ptRows }] = await Promise.all([
    supabase.from("trade_categories").select("id,slug").in("slug", categories.length ? categories : ["__"]),
    supabase.from("regions").select("id,slug").in("slug", regions.length ? regions : ["__"]),
    supabase.from("property_types").select("id,slug").in("slug", propertyTypes.length ? propertyTypes : ["__"]),
  ]);
  await Promise.all([
    supabase.from("organization_categories").delete().eq("organization_id", orgId),
    supabase.from("organization_regions").delete().eq("organization_id", orgId),
    supabase.from("organization_property_types").delete().eq("organization_id", orgId),
  ]);
  if (catRows?.length)
    await supabase.from("organization_categories").insert(catRows.map((c: { id: string }) => ({ organization_id: orgId, category_id: c.id })));
  if (regRows?.length)
    await supabase.from("organization_regions").insert(regRows.map((r: { id: string }) => ({ organization_id: orgId, region_id: r.id })));
  if (ptRows?.length)
    await supabase.from("organization_property_types").insert(ptRows.map((p: { id: string }) => ({ organization_id: orgId, property_type_id: p.id })));

  revalidatePath("/dashboard/company");
  return { success: savedMessage(t, nextStatus ?? before.profile_status) };
}

/**
 * One answer from "Finish your listing" (/dashboard/company/finish): writes only
 * that column, runs the same after-edit checks as the full form, and moves on to
 * the next thing missing. Categories and regions aren't touched. An answer that
 * changes nothing writes nothing, so it can't send a listing back for review.
 */
export async function saveListingStepAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = await actionLang(formData);
  const t = messagesFor(lang);
  const native = isVpsLiveCustomerAuth();
  if (!native && !isSupabaseConfigured()) return { error: t.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));
  if (!session.organization) {
    if (companyEditorGate(session) === "onboarding") redirect(localizePath("/onboarding", lang));
    return { error: t.noOrg };
  }
  const step = formData.get("step");
  if (!isListingStep(step) || !stepsFor(session.organization).includes(step)) return { error: t.checkForm };

  const logo = formData.get("logoUrl")?.toString().trim() ?? null;
  const value = formData.get("value")?.toString().trim() ?? "";
  const raw = step !== "logo" ? value : native ? logo ?? "" : ownLogoUrl(logo ?? "") ?? "";
  const answer = stepPatch(step, raw);
  if (answer.error) return { error: getDictionary(lang).dashClient.finish.errors[answer.error] };

  const before = session.organization;
  if (native) {
    const onward = localizePath(`${FINISH_PATH}?after=${step}`, lang);
    if (!answer.patch || (step === "logo" && logo === null)) redirect(onward);
    const policy = companyProfileSchema.shape.insurancePolicyNumber.safeParse(step === "insurance" ? value : undefined);
    if (!policy.success) return { error: getDictionary(lang).dashClient.finish.errors.tooLong };
    try {
      const { categories, regions, insurancePolicyNumber } = await readVpsCompanySelections(session);
      if (step === "insurance" ? policy.data !== insurancePolicyNumber : patchChanges(before, answer.patch)) {
        const merged = { ...before, ...answer.patch };
        const data = {
          name: before.name, website: merged.website ?? undefined, email: before.email ?? session.profile.email,
          phone: merged.phone ?? undefined, city: merged.city ?? undefined, province: before.province ?? undefined,
          shortDescription: merged.short_description ?? undefined, fullDescription: merged.full_description ?? undefined,
          employeeCountRange: merged.employee_count_range ?? undefined, wsibStatus: merged.wsib_status ?? undefined,
          insuranceStatus: policy.data ? INSURED : before.insurance_status ?? undefined, insurancePolicyNumber: policy.data,
          publicContactVisibility: before.public_contact_visibility, categories, regions,
        };
        const result = await updateVpsCompanyProfile(session, data, logo, completion(data, categories.length, regions.length), undefined, step);
        purgeOutCache();
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/company");
        if (result.rejected) {
          const { score, reasons } = result.rejected;
          after(async () => {
            await sendAdminListingRejected({ name: data.name, website: data.website ?? null, email: data.email,
              score, reasons: reasons.map(reason => reason.detail) }).catch(() => undefined);
          });
        }
      }
    } catch {
      return { error: t.saveFailed };
    }
    redirect(onward);
  }
  if (answer.patch && patchChanges(before, answer.patch)) {
    const supabase = await createClient();
    const merged = { ...before, ...answer.patch };
    const [cats, regs] = await Promise.all([
      supabase.from("organization_categories").select("category_id", { count: "exact", head: true }).eq("organization_id", before.id),
      supabase.from("organization_regions").select("region_id", { count: "exact", head: true }).eq("organization_id", before.id),
    ]);
    const nextStatus = profileStatusPatch(before.profile_status);
    const patch = {
      ...answer.patch,
      profile_completion_score: completion(
        {
          shortDescription: merged.short_description,
          fullDescription: merged.full_description,
          website: merged.website,
          phone: merged.phone,
          city: merged.city,
          insuranceStatus: merged.insurance_status,
        },
        cats.count ?? 0,
        regs.count ?? 0,
      ),
      ...(nextStatus ? { profile_status: nextStatus } : {}),
    };
    const { error } = await supabase.from("organizations").update(patch).eq("id", before.id);
    if (error) return { error: t.saveFailed };
    await afterProfileEdit(session, before, patch as Partial<OrganizationRow>, nextStatus);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/company");
  }

  redirect(localizePath(`${FINISH_PATH}?after=${step}`, lang));
}

/**
 * Close an RFP — either as "awarded" (the PM picked a winner) or as "closed"
 * (cancelled / no award). Public detail page shows the appropriate badge.
 * Referral rewards are off (Dec 15, 2026), so an award pays no referral fee.
 *
 * Future v2: capture awarded-to org id, dollar amount and
 * deadline-to-completion. v1 = status flip + closed_at.
 */
export async function closeRfpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = await actionLang(formData);
  const t = messagesFor(lang);
  const native = isVpsLiveCustomerAuth();
  if (!native && !isSupabaseConfigured()) return { error: t.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));

  const rfpId = formData.get("rfpId")?.toString();
  const outcome = formData.get("outcome")?.toString();
  if (!rfpId || (outcome !== "awarded" && outcome !== "closed" && outcome !== "expired")) {
    return { error: t.invalidOutcome };
  }

  if (native) {
    const closed = await closeVpsRfp(session.userId, rfpId, outcome).catch(() => "failed");
    if (closed === "not_found") return { error: t.rfpNotFound };
    if (closed === "not_owner") return { error: t.notOwner };
    if (closed === "closed") return { error: t.notActive };
    if (closed !== "ok") return { error: t.closeFailed };
  } else {
    const supabase = await createClient();
    // RLS enforces that only the posting PM (or admin) can update — but we also
    // double-check ownership to fail fast with a friendly error.
    const { data: rfp } = await supabase
      .from("rfp_posts")
      .select("id,posted_by_user_id,status")
      .eq("id", rfpId)
      .maybeSingle<{ id: string; posted_by_user_id: string | null; status: string }>();
    if (!rfp) return { error: t.rfpNotFound };
    if (rfp.posted_by_user_id !== session.userId && session.profile.primary_role !== "admin" && session.profile.primary_role !== "super_admin") {
      return { error: t.notOwner };
    }
    if (
      rfp.status === "awarded" ||
      rfp.status === "closed" ||
      rfp.status === "expired" ||
      rfp.status === "archived"
    ) {
      return { error: t.notActive };
    }

    const { error } = await supabase
      .from("rfp_posts")
      .update({
        status: outcome,
        closed_at: new Date().toISOString(),
      })
      .eq("id", rfpId);
    if (error) return { error: t.closeFailed };
  }

  revalidatePath("/rfps");
  revalidatePath("/pm-dashboard/rfps");
  return {
    success:
      outcome === "awarded"
        ? t.awarded
        : outcome === "expired"
          ? t.expired
          : t.closed,
  };
}

/**
 * A GC sub-trade package (the form sends kind=gc) is a regular RFP row with
 * source_type 'gc_package', titled from the trade + project. Returns null for
 * a regular RFP.
 */
async function gcPackageFields(
  supabase: Awaited<ReturnType<typeof createClient>> | null,
  formData: FormData,
  categories: string[],
  t: ReturnType<typeof messagesFor>,
): Promise<null | { error: string } | { title: string; gcProjectName: string; awardedRfpId: string | null }> {
  if (formData.get("kind") !== "gc") return null;
  const project = String(formData.get("gcProjectName") ?? "").trim().replace(/\s+/g, " ").slice(0, 160);
  if (!project) return { error: t.gcProject };
  if (!categories.length) return { error: t.gcTrade };
  const relatedInput = formData.get("relatedContract")?.toString().trim() ?? "";
  const [cat, award] = await Promise.all([
    supabase ? supabase.from("trade_categories").select("name").eq("slug", categories[0]).maybeSingle<{ name: string }>().then((r) => r.data)
      : vpsAppDatabase().prepare("SELECT name FROM trade_categories WHERE slug=?").bind(categories[0]).first<{ name:string }>(),
    getLinkableAward(parseAwardRef(relatedInput)),
  ]);
  if (!cat) return { error: t.gcTrade };
  if (relatedInput && !award) {
    return { error: t.gcBadLink };
  }
  return { title: gcPackageTitle(cat.name, project), gcProjectName: project, awardedRfpId: award?.id ?? null };
}

export async function createRfpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = await actionLang(formData);
  const t = messagesFor(lang);
  const native = isVpsLiveCustomerAuth();
  if (!native && !isSupabaseConfigured()) return { error: t.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));

  const categories = formData.getAll("categories").map(String);
  if (native && (formData.get("contractId") ||
      formData.getAll("photoUrls").some(Boolean))) {
    return { error: t.createFailed };
  }
  const supabase = native ? null : await createClient();
  const gc = await gcPackageFields(supabase,formData,categories,t).catch(() => ({ error:t.createFailed }));
  if (gc && "error" in gc) return { error: gc.error };
  // A public buyer (a town) posts as its page (lib/town-jobs). A mirror of a
  // formal tender has no scope of its own: its summary stands in for it.
  const isTown = session.profile.primary_role === "public_buyer";
  const mirror = isTown && formData.get("postKind") === "tender_mirror";
  const parsed = rfpPostSchema.safeParse({
    title: gc ? gc.title : formData.get("title"),
    summary: formData.get("summary"),
    scope: mirror ? String(formData.get("scope") ?? "").trim() || formData.get("summary") : formData.get("scope"),
    requirements: formData.get("requirements") ?? "",
    categories,
    propertyType: formData.get("propertyType") || undefined,
    regionSlug: formData.get("regionSlug"),
    city: formData.get("city") ?? "",
    province: formData.get("province") ?? "",
    budgetMin: formData.get("budgetMin") || undefined,
    budgetMax: formData.get("budgetMax") || undefined,
    budgetPublic: formData.get("budgetPublic") === "on",
    deadline: formData.get("deadline"),
    submissionInstructions: formData.get("submissionInstructions") ?? "",
    contactVisibility: (formData.get("contactVisibility") as string) ?? "pmrfp_mediated",
    contactName: formData.get("contactName") ?? "",
    contactEmail: formData.get("contactEmail") ?? "",
    contactPhone: formData.get("contactPhone") ?? "",
    acceptTerms: formData.get("acceptTerms") === "on",
  });
  if (!parsed.success) return { error: validationMessage(lang, parsed.error.issues[0]?.message, t.requiredFields) };
  const d = parsed.data;

  const slug = `${slugify(d.title)}-${Math.random().toString(36).slice(2, 6)}`;
  if (native && isTown) {
    const te = getDictionary(lang).townJobs.post.errors;
    const org = session.organization;
    if (!org || org.organization_type !== "public_buyer") return { error: te.noPage };
    const page = await nativeTownPageFor(org.id,session.userId).catch(() => null);
    if (!page) return { error: te.noPage };
    const fields = parseTownPostFields(formData,d.deadline.toISOString().slice(0,10));
    if (!fields.ok) return { error: te[fields.error] };
    const done = await postNativeTown(session.userId,org.id,lang,slug,d,page,fields.fields,
      { postedBy:org.name,schedule:task => after(() => task().catch(() => undefined)) }).catch(() => null);
    if (!done) return { error:te.unavailable };
    const actor = { userId:session.userId,role:session.profile.primary_role };
    await trackEvent(EVENT.RFP_POSTED,{kind:"town",post_kind:fields.fields.postKind},actor);
    if (fields.fields.postKind==="quote_request") {
      await trackEvent(EVENT.QUOTE_REQUEST_POSTED,{kind:"town",sealed:fields.fields.sealed},actor);
    }
    revalidatePath("/buyer-dashboard");
    revalidatePath("/buyer-dashboard/jobs");
    revalidatePath(`/buyers/${page.buyerKey}`);
    revalidatePath("/rfps");
    revalidateTag(RFPS_TAG,{expire:0});
    redirect(localizePath(`/buyer-dashboard/jobs/${done.id}?posted=${done.status === "published" ? "live" : "review"}&alerts=${done.alerts}&n=${done.wouldEmail}`,lang));
  }
  if (native) {
    const db = vpsAppDatabase();
    try {
      await postVpsRfp(session.userId,session.organization?.id ?? null,slug,lang,d,db,gc ?? undefined);
    } catch {
      return { error: t.createFailed };
    }
    await trackEvent(EVENT.RFP_POSTED,{kind:gc ? "gc_package" : "pm",post_kind:null},
      {userId:session.userId,role:session.profile.primary_role});
    const pending = await db.prepare("SELECT count(*) AS count FROM rfp_posts WHERE status='pending_review'")
      .first<{ count: number }>().catch(() => null);
    await sendAdminNewRfp({ title: d.title, postedBy: session.organization?.name, region: d.regionSlug,
      category: categories.join(", ") || null, kind: gc ? GC_PACKAGE : "property_manager_direct", pending: pending?.count ?? null });
    revalidatePath("/pm-dashboard/rfps");
    redirect(localizePath("/pm-dashboard/rfps?posted=1", lang));
  }
  if (!supabase) return { error: t.createFailed };

  // The town's page (verified: it goes live at once; claimed: PMRFP reviews it) and its extra fields.
  let town: { page: TownPage; fields: TownPostFields; organizationId: string } | null = null;
  if (isTown) {
    const te = getDictionary(lang).townJobs.post.errors;
    if (!session.organization || session.organization.organization_type !== "public_buyer" || !isServiceConfigured()) return { error: te.noPage };
    const page = await townPageFor(createServiceClient(), session.organization.id, session.userId);
    if (!page) return { error: te.noPage };
    const f = parseTownPostFields(formData, d.deadline.toISOString().slice(0, 10));
    if (!f.ok) return { error: te[f.error] };
    town = { page, fields: f.fields, organizationId: session.organization.id };
  }

  const [{ data: region }, { data: pt }] = await Promise.all([
    supabase.from("regions").select("id").eq("slug", d.regionSlug).maybeSingle<{ id: string }>(),
    d.propertyType
      ? supabase.from("property_types").select("id").eq("slug", d.propertyType).maybeSingle<{ id: string }>()
      : Promise.resolve({ data: null }),
  ]);

  const insertRow = {
      title: d.title,
      slug,
      summary: d.summary,
      scope: d.scope,
      requirements: d.requirements || null,
      property_type_id: pt?.id ?? null,
      region_id: region?.id ?? null,
      city: d.city || null,
      province: d.province || null,
      budget_min: d.budgetMin ?? null,
      budget_max: d.budgetMax ?? null,
      budget_public: d.budgetPublic ?? false,
      deadline: d.deadline.toISOString().slice(0, 10),
      submission_instructions: d.submissionInstructions || null,
      contact_visibility: d.contactVisibility,
      contact_name: d.contactName || null,
      contact_email: d.contactEmail || null,
      contact_phone: d.contactPhone || null,
      posted_by_user_id: session.userId,
      posted_by_organization_id: session.organization?.id ?? null,
      source_type: town
        ? TOWN_SOURCE
        : gc
          ? GC_PACKAGE
          : session.profile.primary_role === "admin" || session.profile.primary_role === "super_admin"
            ? "admin_seeded"
            : "property_manager_direct",
      ...(gc ? { gc_project_name: gc.gcProjectName, awarded_rfp_id: gc.awardedRfpId } : {}),
      ...(town ? townPostColumns(town.fields, town.page) : {}),
      status: "pending_review",
  };
  const insert = (row: Record<string, unknown>) => supabase.from("rfp_posts").insert(row).select("id").single<{ id: string }>();
  // The poster's language, for the emails about this listing (migration 20261021000020; older databases skip it).
  let { data: rfp, error } = await insert({ ...insertRow, poster_lang: lang });
  if (error && isSchemaMissing(error)) ({ data: rfp, error } = await insert(insertRow));
  if (error || !rfp) {
    // Before the towns migration (20261021000060) runs, say so plainly.
    if (town) return { error: getDictionary(lang).townJobs.post.errors.unavailable };
    // Before the GC-package migration runs, say so plainly instead of failing vaguely.
    const unavailable = lang === DEFAULT_LOCALE ? GC_UNAVAILABLE_MESSAGE : t.gcUnavailable;
    return { error: gc && isGcSchemaMissingError(error) ? unavailable : t.createFailed };
  }

  // First-party funnel (site_events): a PM, GC or town posted a job.
  const poster = { userId: session.userId, role: session.profile.primary_role };
  await trackEvent(EVENT.RFP_POSTED, { kind: town ? "town" : gc ? "gc_package" : "pm", post_kind: town?.fields.postKind ?? null }, poster);
  if (town?.fields.postKind === "quote_request") await trackEvent(EVENT.QUOTE_REQUEST_POSTED, { kind: "town", sealed: town.fields.sealed }, poster);

  const { data: catRows } = await supabase.from("trade_categories").select("id,slug").in("slug", categories);
  if (catRows?.length)
    await supabase.from("rfp_categories").insert(catRows.map((c: { id: string }) => ({ rfp_id: rfp.id, category_id: c.id })));

  // Persist photo URLs (uploaded client-side to rfp-photos public bucket) as
  // rfp_documents rows with visibility='public'. Only accept HTTPS URLs that
  // point at the project's own Supabase storage to avoid arbitrary-URL injection.
  const photoUrls = formData
    .getAll("photoUrls")
    .map(String)
    .filter((u) => u && typeof u === "string");
  if (photoUrls.length) {
    const supabaseHost = (() => {
      try {
        return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host;
      } catch {
        return "";
      }
    })();
    const safePhotos = photoUrls
      .slice(0, 12) // hard cap
      .filter((u) => {
        try {
          const parsed = new URL(u);
          return parsed.protocol === "https:" && parsed.host === supabaseHost && parsed.pathname.includes("/rfp-photos/");
        } catch {
          return false;
        }
      });
    if (safePhotos.length) {
      const rows = safePhotos.map((url) => {
        // Storage path is everything after `/object/public/rfp-photos/` — used
        // for later admin/owner deletion via the storage API.
        const m = url.match(/\/object\/public\/rfp-photos\/(.+)$/);
        const file_path = m ? m[1] : null;
        const file_name = file_path ? file_path.split("/").pop() ?? null : null;
        return {
          rfp_id: rfp.id,
          file_url: url,
          file_path,
          file_name,
          file_type: "image/*",
          visibility: "public" as const,
        };
      });
      await supabase.from("rfp_documents").insert(rows);
    }
  }

  // A town's job: a verified town goes live now (alerts after the response), anyone else waits for review.
  if (town) {
    const done = await finishTownPost(createServiceClient(), {
      rfpId: rfp.id,
      page: town.page,
      organizationId: town.organizationId,
      actorUserId: session.userId,
      title: d.title,
      slug,
      postKind: town.fields.postKind,
      sealed: town.fields.sealed,
      postedBy: session.organization?.name ?? null,
      region: d.regionSlug,
      categories: categories.join(", "),
      schedule: (task) => after(task),
    });
    revalidatePath("/buyer-dashboard");
    revalidatePath("/buyer-dashboard/jobs");
    // The town's page and widget list its own posts (lib/town-jobs/merge).
    revalidatePath(`/buyers/${town.page.buyerKey}`);
    redirect(localizePath(`/buyer-dashboard/jobs/${rfp.id}?posted=${done.status === "published" ? "live" : "review"}&alerts=${done.alerts}&n=${done.wouldEmail}`, lang));
  }

  // Re-tendered from the contract renewal calendar: the contract shows this RFP.
  await linkRetenderRfp(supabase, formData.get("contractId"), rfp.id);

  // Admin heads-up (ADMIN_NOTIFICATION_EMAIL, else info@pmrfp.com), with how many are now waiting.
  const pending = isServiceConfigured() ? await pendingReviewCount(createServiceClient()).catch(() => null) : null;
  await sendAdminNewRfp({
    title: d.title,
    postedBy: session.organization?.name,
    region: d.regionSlug,
    category: categories.join(", ") || null,
    kind: gc ? GC_PACKAGE : "property_manager_direct",
    pending,
  });

  redirect(localizePath("/pm-dashboard/rfps?posted=1", lang));
}
