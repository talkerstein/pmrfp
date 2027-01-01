"use server";

import { usesD1CustomerAuth, isIsolatedD1Staging, isVpsLiveCustomerAuth, isVpsNativeAccountRecovery, isVpsNativeAccountSignup, stagingEmail } from "@/lib/d1/staging-config";
import { checkStagingRateLimit, stagingClientIp } from "@/lib/d1/staging-rate-limit";
import { accountRecoveryTurnstileAction, accountSignupResendTurnstileAction, accountSignupTurnstileAction, customerLoginLinkTurnstileAction, customerTurnstileAction } from "@/lib/d1/staging-turnstile";
import { redirect } from "next/navigation";
import { FREE_MONTH_PATH, freeMonthOpen } from "@/lib/billing/free-month";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { ACCOUNT_COOKIE } from "@/lib/visitor-geo";
import { isUsState } from "@/lib/geo";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { getSession, roleHome } from "@/lib/access/access";
import { buyerTags, isCheckViolation, parseBuyerKind } from "@/lib/auth/org-kind";
import { safeNextPath } from "@/lib/auth/next";
import {
  canaryCookie, canaryCookieOptions, canaryPath, cloudflareCanaryConfig, cloudflareCanarySignIn, isCloudflareCanaryEmail,
} from "@/lib/auth/cloudflare-canary";
import { DEFAULT_SIGNUP_ROLE, onboardingPath, parseRoleChoice, resolveRolePick } from "@/lib/auth/oauth";
import {
  companyProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  signInSchema,
  signUpSchema,
  nativeSignUpSchema,
} from "@/lib/validations";
import { sendAdminListingRejected, sendAdminNewSignup, sendWelcomeEmail } from "@/lib/email/send";
import { queueLeadAlert } from "@/lib/registration/notify";
import { personNameSchema } from "@/lib/registration/person-name";
import { screenOrganization, recordOrgRisk } from "@/lib/spam/server";
import { statusFromRisk } from "@/lib/spam/org-risk";
import { lifecycleEnabled } from "@/lib/lifecycle/config";
import { EVENT, trackEvent } from "@/lib/analytics";
import { checkEmailPath } from "@/lib/auth/check-email";
import { setUpPath } from "@/lib/onboarding/set-up";
import { UUID } from "@/lib/d1/contracts";
import { checkRateLimitByIp } from "@/lib/rate-limit";
import { syncPmrfpUserToGhl } from "@/lib/ghl/sync";
import { queueGhlLeadSync, queueGhlSignupSync } from "@/lib/ghl/lead-sync";
import { gcFormPath, parseAwardRef } from "@/lib/gc/packages";
import { parsePrefSlugs } from "@/lib/auth/signup-prefs";
import { FRESH_SIGNUP_MS, recordSignupAttribution, recordSignupAttributionForEmail } from "@/lib/attribution/record";
import { recordOnboardingStep } from "@/lib/onboarding/progress";
import { errorDetail } from "@/lib/onboarding/steps";
import { linkDigestSubscriber } from "@/lib/digest/link";
import { subscribeMemberToDigest } from "@/lib/digest/member";
import { weeklyEmailTicked } from "@/lib/digest/config";
import { magicLinkRedirect, parseSignupMethod } from "@/lib/auth/magic-link";
import { SIGNUP_INTENT_COOKIE } from "@/lib/auth/signup-intent";
import { marketingTicked } from "@/lib/consent/email";
import { normalizeWebsite } from "@/lib/auth/website";
import { recordEmailConsent, recordEmailConsentForEmail } from "@/lib/consent/record";
import { DEFAULT_LOCALE, isEnabledLocale, localizePath, type Locale } from "@/i18n/config";
import { cleanEmail } from "@/lib/dedupe/email";
import { existingAccountFor, existingAccountPath } from "@/lib/dedupe/signup";
import { findCompanyMatches } from "@/lib/dedupe/lookup";
import { isMissingRelation, orderedPair } from "@/lib/dedupe/review";
import type { MatchReason } from "@/lib/dedupe/company";
import { logAudit } from "@/lib/audit";
import { getDictionary } from "@/i18n/dictionaries";
import type { AccountEmailKind } from "@/lib/auth/account-email-label";
import { accountEmail } from "@/lib/auth/account-email";
import { SIGNUP_LINK_MINUTES } from "@/lib/auth/signup-link-expiry";
import { fmt } from "@/i18n/format";
import { suggestEmailFix } from "@/lib/auth/email-typo";

async function authIp(): Promise<string> {
  const h = await headers();
  return (
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    h.get("cf-connecting-ip") ||
    "unknown"
  );
}

/** An existing listing that looks like the one being created (onboarding). */
export interface DuplicateCompanyView {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  province: string | null;
  /** Public in the directory (so "View listing" can link to it). */
  listed: boolean;
  reasons: MatchReason[];
}

export interface ActionState {
  error?: string;
  /** Sign-up: the error is about this field, so the form goes back to it. */
  field?: "email";
  success?: string;
  stagingSignedIn?: true;
  customerStagingPath?: string;
  /** Onboarding: "This company may already be on PMRFP". */
  duplicates?: DuplicateCompanyView[];
  /** Onboarding: the submitted fields, replayed by "It's a different company". */
  echo?: [string, string][];
  /** The emailed sign-up link no longer works (expired, used or replaced): offer a new one. */
  linkExpired?: true;
}

/** The submitted fields minus Next's own and the acknowledgement, to resubmit as hidden inputs. */
function formEcho(formData: FormData): [string, string][] {
  const out: [string, string][] = [];
  for (const [k, v] of formData.entries()) {
    if (k.startsWith("$") || k === "dup_ack" || typeof v !== "string") continue;
    out.push([k, v.slice(0, 2000)]);
  }
  return out.slice(0, 400);
}

/**
 * They said "It's a different company": the new listing is created, and each
 * pair goes to /admin/duplicates for a second look. Never blocks onboarding.
 */
async function flagDifferentCompany(newOrgId: string, otherIds: string[], userId: string): Promise<void> {
  if (!isServiceConfigured()) return;
  const rows = otherIds
    .filter((id) => id !== newOrgId)
    .map((id) => {
      const [a_id, b_id] = orderedPair(newOrgId, id);
      return { kind: "company", a_id, b_id, status: "open", source: "onboarding", note: "The new member said it's a different company." };
    });
  if (!rows.length) return;
  const { error } = await createServiceClient()
    .from("duplicate_reviews")
    .upsert(rows, { onConflict: "kind,a_id,b_id", ignoreDuplicates: true });
  if (error && !isMissingRelation(error)) console.error("[dedupe:flag]", error.message);
  await logAudit({ actorUserId: userId, action: "company.duplicate_acknowledged", entityType: "organization", entityId: newOrgId, metadata: { similarTo: otherIds } });
}

/**
 * The language of the form that was submitted (a hidden "lang" input from
 * useLang()). Picks the messages returned to it and keeps redirects in that
 * language. Missing or unknown: English, exactly as before.
 */
function formLang(formData: FormData): Locale {
  const v = formData.get("lang");
  return isEnabledLocale(v) ? v : DEFAULT_LOCALE;
}

function messages(lang: Locale) {
  return getDictionary(lang).auth.actions;
}

/**
 * A message we don't write ourselves (a zod schema in lib/validations, or
 * Supabase Auth), in the form's language. English passes through untouched;
 * other languages look the English text up in the auth dictionary and use
 * `fallback` when it isn't there.
 */
function translated(group: "validation" | "upstream", message: string | undefined, lang: Locale, fallback: string): string {
  if (!message) return fallback;
  if (lang === DEFAULT_LOCALE) return message;
  const en: Record<string, string> = messages(DEFAULT_LOCALE)[group];
  const key = Object.keys(en).find((k) => en[k] === message);
  const local: Record<string, string> = messages(lang)[group];
  return key ? local[key] : fallback;
}

/** What the onboarding form says about email: the notice (service) always, the optional box (marketing) only if ticked. */
async function recordOnboardingConsent(userId: string, formData: FormData, lang: Locale): Promise<void> {
  await recordEmailConsent(userId, "service", "onboarding", lang);
  if (marketingTicked(formData.get("marketing"))) await recordEmailConsent(userId, "marketing", "onboarding", lang);
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60) || "company";
}

async function sendNativeAccountLink(
  kind: AccountEmailKind, email: string, token: string, lang: Locale, next?: string | null,
) {
  const { sendHostingerMail } = await import("@/lib/email/smtp");
  const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "");
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Invalid account origin");
  const url = new URL(localizePath(kind === "signin" ? "/sign-in" : "/reset-password", lang), origin);
  if (kind === "signup") {
    url.searchParams.set("flow", "signup");
    if (next) url.searchParams.set("next", next);
  }
  if (kind === "signin") {
    url.searchParams.set("link", "complete");
    if (next) url.searchParams.set("next", next);
  }
  url.hash = token;
  const { subject, html, text } = accountEmail(kind, { url: url.href, lang, email });
  await sendHostingerMail({ to: email, subject, html, text });
}

export async function signUpAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (await checkRateLimitByIp(await authIp(), "auth")) {
    return { error: m.rateLimit };
  }
  // "link": passwordless (Supabase emails a sign-in link). Older forms send no method: password.
  const method = parseSignupMethod(formData.get("method"));
  const nativeSignup = isVpsNativeAccountSignup();
  const parsed = (nativeSignup ? nativeSignUpSchema : signUpSchema).safeParse({
    fullName: formData.get("fullName") ?? "",
    email: cleanEmail(String(formData.get("email") ?? "")),
    password: method === "link" ? undefined : (formData.get("password") ?? undefined),
    role: formData.get("role"),
    company_website: formData.get("company_website") ?? "",
  });
  if (!parsed.success) {
    return { error: translated("validation", parsed.error.issues[0]?.message, lang, m.checkDetails) };
  }
  if (method === "password" && !parsed.data.password) {
    return { error: translated("validation", "Password must be at least 8 characters", lang, m.checkDetails) };
  }
  if (parsed.data.company_website) return { success: m.thanks }; // honeypot
  // "gnail.com": the sign-up link would go nowhere. Ask before sending (lib/auth/email-typo).
  const meant = suggestEmailFix(parsed.data.email);
  if (meant) return { error: fmt(m.emailTypo, { email: meant }), field: "email" };
  if (nativeSignup) {
    const ip = stagingClientIp(await headers());
    const limit = await checkStagingRateLimit("auth-ip", ip);
    if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.signUpFailed };
    const { verifyStagingTurnstile } = await import("@/lib/d1/staging-turnstile-server");
    if (!await verifyStagingTurnstile(formData.get("cf-turnstile-response"), ip, accountSignupTurnstileAction)) {
      return { error: m.checkDetails };
    }
    const { email, fullName, role } = parsed.data;
    const next = safeNextPath(formData.get("next")?.toString());
    const plan = formData.get("plan") === "pro" ? "pro" : null;
    // Submitted, valid and past Turnstile: the same event as the Supabase path below.
    // The live path always emails a link, whatever the form said.
    await trackEvent(EVENT.SIGNUP_STARTED, { role, method: "link", plan, hasNext: !!next });
    const accountLimit = await checkStagingRateLimit("auth-account", email);
    if (accountLimit.status === 503) return { error: m.signUpFailed };
    if (accountLimit.status === 204) {
      const session = await import("@/lib/d1/customer-staging-session");
      const orgKind = role === "property_manager" ? parseBuyerKind(formData.get("orgKind")) : null;
      let token: string | null;
      try {
        token = await session.requestCustomerStagingSignup({ email, fullName, role, lang, preferences: {
          org_kind: orgKind,
          gc_award: orgKind === "builder" ? parseAwardRef(formData.get("award")?.toString()) : null,
          pref_company: String(formData.get("pref_company") ?? "").trim().slice(0, 120),
          pref_categories: parsePrefSlugs(formData.getAll("pref_categories")),
          pref_regions: parsePrefSlugs(formData.getAll("pref_regions")),
          ref: await (await import("@/lib/referrals/credit")).referralCookieValue(),
        } });
      } catch {
        // Before Dec 22 this also went on to "check your email", and the person waited for nothing.
        console.error("[account signup] Account service unavailable");
        return { error: m.signUpFailed };
      }
      try {
        if (token) {
          await sendNativeAccountLink("signup", email, token, lang, next);
          // The Supabase path below does the same inline (GHL, after the response).
          queueGhlSignupSync({ email, fullName, role, buyerKind: orgKind });
        } else {
          // No sign-up link: the address already has an account. It gets a sign-in
          // link instead, as the Supabase path below does, and the page is the same
          // either way, so it can't be used to find out who is a member.
          const signIn = await session.requestVpsCustomerLoginLink(email, await session.bindVpsCustomerLoginLink());
          if (signIn) await sendNativeAccountLink("signin", email, signIn, lang, next);
        }
      } catch {
        // Mostly info@pmrfp.com's daily sending limit (lib/email/smtp). Say so instead of
        // "check your email": nothing is on its way, and a later try or Google works.
        console.error("[account signup] Link email not sent");
        return { error: m.emailNotSent };
      }
    }
    // The address goes to the check-email page in a short-lived cookie, never in the URL (lib/auth/check-email).
    redirect(localizePath(await checkEmailPath(email, { role, method: "link", plan, next }), lang));
  }
  // The form was submitted and passed validation (signup_viewed is the page opening; lib/tracking/events).
  await trackEvent(EVENT.SIGNUP_STARTED, { role: parsed.data.role, method, plan: formData.get("plan") === "pro" ? "pro" : null, hasNext: !!safeNextPath(formData.get("next")?.toString()) });
  if (!isSupabaseConfigured()) return { error: m.demo };

  // One account per mailbox (lib/dedupe): an address that already has an
  // account (same normalized email: case, Gmail dots and +tags) goes to sign
  // in instead of creating a second one, whichever method it used.
  const existing = await existingAccountFor(parsed.data.email);
  if (existing) {
    await logAudit({ actorUserId: null, action: "signup.duplicate_blocked", entityType: "user", entityId: existing.id, metadata: { method } });
    redirect(localizePath(existingAccountPath(safeNextPath(formData.get("next")?.toString())), lang));
  }

  // General contractors sign up as buyers (primary_role property_manager, so
  // they post exactly like a PM) and get a 'builder' organization at
  // onboarding. The intent + award ride in auth metadata so they survive the
  // email-confirmation round trip.
  const buyerKind = parsed.data.role === "property_manager" ? parseBuyerKind(formData.get("orgKind")) : null;
  const isGc = buyerKind === "builder";
  const isLandlord = buyerKind === "landlord";
  const gcAward = isGc ? parseAwardRef(formData.get("award")?.toString()) : null;
  // Tradespeople looking for work skip company onboarding: straight to their profile.
  const isTalent = parsed.data.role === "talent";
  // Trades / regions picked on the sign-up page: a pre-selection for onboarding.
  const prefCategories = parsePrefSlugs(formData.getAll("pref_categories"));
  const prefRegions = parsePrefSlugs(formData.getAll("pref_regions"));
  const prefCompany = String(formData.get("pref_company") ?? "").trim().slice(0, 120);
  // Chose Trade Pro on the sign-up page: the confirmation page offers checkout.
  const wantsPro = formData.get("plan") === "pro";

  const supabase = await createClient();
  const metadata = {
    full_name: parsed.data.fullName ?? "",
    primary_role: parsed.data.role,
    ...(isGc ? { org_kind: "builder", ...(gcAward ? { gc_award: gcAward } : {}) } : {}),
    ...(isLandlord ? { org_kind: "landlord" } : {}),
    ...(prefCategories.length ? { pref_categories: prefCategories } : {}),
    ...(prefRegions.length ? { pref_regions: prefRegions } : {}),
    ...(prefCompany ? { pref_company: prefCompany } : {}),
  };
  const next = safeNextPath(formData.get("next")?.toString());
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";

  if (method === "link") {
    // Passwordless: Supabase creates the account (same metadata, same
    // handle_new_user trigger) and emails one link; an existing address just
    // gets a sign-in link, so the answer never reveals who has an account.
    const linkNext = isTalent ? "/talent/edit" : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.data.email,
      options: { shouldCreateUser: true, data: metadata, emailRedirectTo: magicLinkRedirect(siteUrl, linkNext, lang) },
    });
    if (error) {
      console.error("[signUp:link]", error.message);
      return { error: m.signUpFailed };
    }
    // Where they came from, recorded now (this browser has the first-touch
    // cookie; the emailed link may be opened on another device). Supabase
    // returns no user id for OTP, so the fresh account is found by email.
    await recordSignupAttributionForEmail({ email: parsed.data.email, method: "magic_link", role: parsed.data.role, lang });
    await recordEmailConsentForEmail(parsed.data.email, "service", "signup_form", lang);
    await trackEvent(EVENT.SIGNUP_COMPLETED, { role: parsed.data.role, hasNext: !!next, gc: isGc, landlord: isLandlord, method: "link" });
    await sendAdminNewSignup({ email: parsed.data.email, name: parsed.data.fullName ?? "", role: parsed.data.role, method: "email", gc: isGc, landlord: isLandlord });
    await syncPmrfpUserToGhl({
      email: parsed.data.email,
      fullName: parsed.data.fullName ?? "",
      role: parsed.data.role,
      subscriptionStatus: "none",
    }, { extraTags: buyerTags("pmrfp-signup", buyerKind) });
    const done = await checkEmailPath(parsed.data.email, {
      role: isGc ? "general_contractor" : isLandlord ? "landlord" : parsed.data.role, method: "link", plan: wantsPro ? "pro" : null, next,
    });
    (await cookies()).delete(SIGNUP_INTENT_COOKIE);
    redirect(localizePath(done, lang));
  }

  // The confirmation link comes back through /auth/callback, like the emailed
  // sign-in link, carrying `next` (a plan chosen on the way in, a town to
  // follow). It used to land on /onboarding with nothing but the code, so
  // the checkout someone had asked for was forgotten.
  const confirmNext = isTalent ? "/talent/edit" : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password!,
    options: {
      data: metadata,
      emailRedirectTo: magicLinkRedirect(siteUrl, confirmNext, lang),
    },
  });
  if (error) {
    // Avoid leaking whether an email is already registered (account enumeration).
    console.error("[signUp]", error.message);
    return { error: m.signUpFailed };
  }
  // Where they came from (first-touch cookie). Skipped when Supabase hides an
  // existing account behind a placeholder user (no identities).
  const newUserId = data.user?.id && (data.user.identities?.length ?? 1) > 0 ? data.user.id : null;
  if (newUserId) {
    await recordSignupAttribution({ userId: newUserId, method: "password", role: parsed.data.role, lang });
    await recordEmailConsent(newUserId, "service", "signup_form", lang);
  }
  // No welcome email here: it goes out once onboarding completes.
  await trackEvent(EVENT.SIGNUP_COMPLETED, { role: parsed.data.role, hasNext: !!next, gc: isGc, landlord: isLandlord, method: "password" }, { userId: newUserId });
  // A repeat sign-up with a known email (Supabase's placeholder user) is not a new registration.
  if (newUserId) await sendAdminNewSignup({ email: parsed.data.email, name: parsed.data.fullName, role: parsed.data.role, method: "email", gc: isGc, landlord: isLandlord, userId: newUserId });
  // Fire-and-forget GHL sync; no-ops if GHL_API_KEY unset.
  await syncPmrfpUserToGhl({
    email: parsed.data.email,
    fullName: parsed.data.fullName,
    role: parsed.data.role,
    subscriptionStatus: "none",
  }, { extraTags: buyerTags("pmrfp-signup", buyerKind) });
  // Email confirmation required → no session yet. Land on an explanation page
  // instead of silently bouncing /onboarding → /sign-in (a dead end for
  // invited trades). The confirmation link itself carries them to /onboarding.
  (await cookies()).delete(SIGNUP_INTENT_COOKIE);
  if (!data.session) {
    const done = await checkEmailPath(parsed.data.email, {
      role: isGc ? "general_contractor" : isLandlord ? "landlord" : parsed.data.role, method: "password", plan: wantsPro ? "pro" : null, next,
    });
    redirect(localizePath(done, lang));
  }
  if (isTalent) redirect(localizePath("/talent/edit", lang));
  redirect(localizePath(next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding", lang));
}

export async function signInAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  const live = isVpsLiveCustomerAuth();
  const protectedLogin = live || isIsolatedD1Staging();
  const stagingIp = protectedLogin ? stagingClientIp(await headers()) : null;
  if (protectedLogin) {
    const limit = await checkStagingRateLimit("auth-ip", stagingIp);
    if (limit.status === 429) return { error: m.rateLimit };
    if (limit.status === 503) return { error: "Sign-in is temporarily unavailable. Please retry." };
  } else if (await checkRateLimitByIp(await authIp(), "auth")) {
    return { error: m.rateLimit };
  }
  const parsed = signInSchema.safeParse({
    email: cleanEmail(String(formData.get("email") ?? "")),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: m.enterEmailPassword };
  if (protectedLogin) {
    const { verifyStagingTurnstile } = await import("@/lib/d1/staging-turnstile-server");
    if (!await verifyStagingTurnstile(formData.get("cf-turnstile-response"), stagingIp, live ? customerTurnstileAction : undefined)) {
      return { error: "Complete the security check and try again." };
    }
    const customerMode = usesD1CustomerAuth();
    if (customerMode || parsed.data.email === stagingEmail) {
      const limit = await checkStagingRateLimit("auth-account", parsed.data.email);
      if (limit.status === 429) return { error: m.rateLimit };
      if (limit.status === 503) return { error: "Sign-in is temporarily unavailable. Please retry." };
    }
    if (customerMode) {
      const { signInCustomerStaging } = await import("@/lib/d1/customer-staging-session");
      const session = await signInCustomerStaging(parsed.data.email, parsed.data.password);
      if (!session) return { error: translated("upstream", "Invalid login credentials", lang, m.enterEmailPassword) };
      const next = safeNextPath(formData.get("next")?.toString());
      const path = session.profile.onboarding_completed ? next ?? roleHome(session.profile.primary_role)
        : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
      if (live) {
        const age = Date.now() - Date.parse(session.profile.created_at);
        if (age >= 0 && age <= FRESH_SIGNUP_MS) after(() => recordSignupAttribution({
          userId: session.userId, orgId: session.organization?.id, role: session.profile.primary_role,
          method: "password", lang, signedUpAt: session.profile.created_at,
        }));
        redirect(localizePath(path, lang));
      }
      return { stagingSignedIn: true, customerStagingPath: path };
    }
    const { signInToStaging } = await import("@/lib/d1/staging-session");
    if (!await signInToStaging(parsed.data.email, parsed.data.password)) {
      return { error: translated("upstream", "Invalid login credentials", lang, m.enterEmailPassword) };
    }
    return { stagingSignedIn: true };
  }
  const canary = isCloudflareCanaryEmail(parsed.data.email) && cloudflareCanaryConfig();
  if (canary) {
    const token = await cloudflareCanarySignIn(canary, parsed.data);
    if (!token) return { error: translated("upstream", "Invalid login credentials", lang, m.enterEmailPassword) };
    (await cookies()).set(canaryCookie, token, {
      ...canaryCookieOptions,
      maxAge: Math.min(900, Math.max(0, Math.floor((canary.until - Date.now()) / 1000))),
    });
    redirect(canaryPath);
  }
  if (!isSupabaseConfigured()) return { error: m.demo };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: translated("upstream", error.message, lang, error.message) };

  const session = await getSession();
  const next = safeNextPath(formData.get("next")?.toString());
  await trackEvent(EVENT.SIGNIN_COMPLETED, { hasNext: !!next });
  if (session && !session.profile.onboarding_completed) {
    redirect(localizePath(next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding", lang));
  }
  if (next) redirect(localizePath(next, lang));
  redirect(localizePath(session ? roleHome(session.profile.primary_role) : "/dashboard", lang));
}

/**
 * "Email me a sign-in link" (passwordless sign-in). Never creates an
 * account here, and answers the same whether or not the address has one.
 */
export async function signInLinkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (isVpsLiveCustomerAuth()) {
    const ip = stagingClientIp(await headers());
    if ((await checkStagingRateLimit("auth-ip", ip)).status !== 204) return { error: m.rateLimit };
    const parsed = forgotPasswordSchema.safeParse({ email: cleanEmail(String(formData.get("email") ?? "")) });
    if (!parsed.success) return { error: m.enterValidEmail };
    const { verifyStagingTurnstile } = await import("@/lib/d1/staging-turnstile-server");
    if (!await verifyStagingTurnstile(formData.get("cf-turnstile-response"), ip, customerLoginLinkTurnstileAction)) {
      return { error: "Complete the security check and try again." };
    }
    if ((await checkStagingRateLimit("auth-account", parsed.data.email)).status !== 204) return { success: m.linkSent };
    const { bindVpsCustomerLoginLink, requestVpsCustomerLoginLink } = await import("@/lib/d1/customer-staging-session");
    const proof = await bindVpsCustomerLoginLink();
    const next = safeNextPath(formData.get("next")?.toString());
    after(async () => {
      try {
        const token = await requestVpsCustomerLoginLink(parsed.data.email, proof);
        if (token) await sendNativeAccountLink("signin", parsed.data.email, token, lang, next);
      } catch {
        console.warn("[auth] Native sign-in link unavailable");
      }
    });
    return { success: m.linkSent };
  }
  if (await checkRateLimitByIp(await authIp(), "auth")) {
    return { error: m.rateLimit };
  }
  const parsed = forgotPasswordSchema.safeParse({ email: cleanEmail(String(formData.get("email") ?? "")) });
  if (!parsed.success) return { error: m.enterValidEmail };
  if (!isSupabaseConfigured()) return { error: m.demo };
  const next = safeNextPath(formData.get("next")?.toString());
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false, emailRedirectTo: magicLinkRedirect(process.env.NEXT_PUBLIC_SITE_URL ?? "", next, lang) },
  });
  // "No such user" is expected for unknown addresses: same answer either way.
  if (error) console.info("[signInLink]", error.message);
  return { success: m.linkSent };
}

export async function finishNativeSignInLink(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  const token = formData.get("token");
  const invalid = { error: getDictionary(lang).auth.signIn.linkError };
  if (!isVpsLiveCustomerAuth() || typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return invalid;
  if ((await checkStagingRateLimit("auth-ip", stagingClientIp(await headers()))).status !== 204) return { error: m.rateLimit };
  const { finishVpsCustomerLoginLink } = await import("@/lib/d1/customer-staging-session");
  const session = await finishVpsCustomerLoginLink(token);
  if (!session) return invalid;
  const next = safeNextPath(formData.get("next")?.toString());
  const path = session.profile.onboarding_completed ? next ?? roleHome(session.profile.primary_role)
    : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
  redirect(localizePath(path, lang));
}

/**
 * "Send the link again" on the check-your-email screen. The same answer
 * whether or not the address has an account, so it can't be used to find
 * out who is a member. The new link goes through the same callback and
 * carries the same `next`, so a plan or a town picked at sign-up survives.
 * The screen enforces the cooldown (lib/auth/resend); Supabase enforces its own.
 */
export async function resendSignupLinkAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (await checkRateLimitByIp(await authIp(), "auth")) {
    return { error: m.rateLimit };
  }
  const parsed = forgotPasswordSchema.safeParse({ email: cleanEmail(String(formData.get("email") ?? "")) });
  if (!parsed.success) return { error: m.enterValidEmail };
  const next = safeNextPath(formData.get("next")?.toString());
  if (isVpsNativeAccountSignup()) {
    const ip = stagingClientIp(await headers());
    const limit = await checkStagingRateLimit("auth-ip", ip);
    if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.signUpFailed };
    const { verifyStagingTurnstile } = await import("@/lib/d1/staging-turnstile-server");
    if (!await verifyStagingTurnstile(formData.get("cf-turnstile-response"), ip, accountSignupResendTurnstileAction)) {
      return { error: m.checkDetails };
    }
    const accountLimit = await checkStagingRateLimit("auth-account", parsed.data.email);
    if (accountLimit.status === 503) return { error: m.signUpFailed };
    if (accountLimit.status === 204) {
      try {
        const { resendCustomerStagingSignup } = await import("@/lib/d1/customer-staging-session");
        const token = await resendCustomerStagingSignup(parsed.data.email);
        if (token) await sendNativeAccountLink("signup", parsed.data.email, token, lang, next);
      } catch {
        console.error("[account signup resend] Request or delivery unavailable");
      }
    }
    return { success: m.linkSent };
  }
  if (!isSupabaseConfigured()) return { error: m.demo };
  const linkNext = formData.get("role") === "talent" ? "/talent/edit" : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
  const supabase = await createClient();
  // signInWithOtp, not auth.resend(): only it carries the PKCE challenge the callback needs.
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: { shouldCreateUser: false, emailRedirectTo: magicLinkRedirect(process.env.NEXT_PUBLIC_SITE_URL ?? "", linkNext, lang) },
  });
  if (error) console.info("[resendSignupLink]", error.message);
  return { success: m.linkSent };
}

/**
 * "Send me a new link" on a sign-up link that no longer works (live site only).
 * Nothing to type: the old link names the sign-up, and the new link goes only to
 * the address it was made for, never back to this page. The old link stops
 * working, so a link renews itself once, and at most once a minute. No
 * Turnstile here, unlike the resend: that one takes any address, this one only
 * reaches the person the link was sent to.
 */
export async function relinkSignupAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (await checkRateLimitByIp(await authIp(), "auth")) return { error: m.rateLimit };
  if (!isVpsNativeAccountSignup()) return { error: m.signUpFailed };
  const limit = await checkStagingRateLimit("auth-ip", stagingClientIp(await headers()));
  if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.signUpFailed };
  const token = formData.get("resetToken");
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return { error: m.checkDetails };
  const next = safeNextPath(formData.get("next")?.toString());
  try {
    const { relinkCustomerStagingSignup } = await import("@/lib/d1/customer-staging-session");
    const renewed = await relinkCustomerStagingSignup(token);
    if (!renewed) return { error: m.newLinkFailed };
    await sendNativeAccountLink("signup", renewed.email, renewed.token, lang, next);
  } catch {
    console.error("[account signup relink] Request or delivery unavailable");
    return { error: m.signUpFailed };
  }
  return { success: fmt(m.newLinkSent, { minutes: SIGNUP_LINK_MINUTES }) };
}

/** `next` in the form: a page of ours to go on to, for someone who only wants another login there. */
export async function signOutAction(formData?: FormData): Promise<void> {
  if (usesD1CustomerAuth()) await (await import("@/lib/d1/customer-staging-session")).signOutCustomerStaging();
  else if (isIsolatedD1Staging()) await (await import("@/lib/d1/staging-session")).signOutOfStaging();
  else if (isSupabaseConfigured()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  // The company's country stops ruling public pages once signed out.
  (await cookies()).delete(ACCOUNT_COOKIE);
  redirect(safeNextPath(formData?.get("next")?.toString()) ?? "/");
}

export async function forgotPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (await checkRateLimitByIp(await authIp(), "auth")) {
    return { error: m.rateLimit };
  }
  const parsed = forgotPasswordSchema.safeParse({ email: cleanEmail(String(formData.get("email") ?? "")) });
  if (!parsed.success) return { error: m.enterValidEmail };
  if (isVpsNativeAccountRecovery()) {
    const ip = stagingClientIp(await headers());
    const limit = await checkStagingRateLimit("auth-ip", ip);
    if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.demo };
    const { verifyStagingTurnstile } = await import("@/lib/d1/staging-turnstile-server");
    if (!await verifyStagingTurnstile(formData.get("cf-turnstile-response"), ip, accountRecoveryTurnstileAction)) return { error: m.checkDetails };
    const accountLimit = await checkStagingRateLimit("auth-account", parsed.data.email);
    if (accountLimit.status === 503) return { error: m.demo };
    if (accountLimit.status === 429) return { success: m.resetSent };
    try {
      const { requestCustomerStagingReset } = await import("@/lib/d1/customer-staging-session");
      const token = await requestCustomerStagingReset(parsed.data.email);
      if (token) await sendNativeAccountLink("reset", parsed.data.email, token, lang);
    } catch {
      console.error("[account recovery] Request or delivery unavailable");
    }
    return { success: m.resetSent };
  }
  if (!isSupabaseConfigured()) return { error: m.demo };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: magicLinkRedirect(process.env.NEXT_PUBLIC_SITE_URL ?? "", "/reset-password", lang),
  });
  return { success: m.resetSent };
}

/**
 * On the live site the account is made when the emailed sign-up link is used,
 * so that one step is both "account created" and "email confirmed" in the
 * funnel. `created` is true only for the request that made the profile, so a
 * retried or repeated link is never counted twice.
 */
async function recordNativeSignupConfirmed(result: unknown, hasNext: boolean): Promise<void> {
  const r = (result ?? {}) as { created?: unknown; userId?: unknown; role?: unknown };
  if (r.created !== true) return;
  const userId = typeof r.userId === "string" && UUID.test(r.userId) ? r.userId : null;
  const role = typeof r.role === "string" ? r.role : null;
  await trackEvent(EVENT.SIGNUP_COMPLETED, { role, hasNext, method: "link" }, { userId });
  await trackEvent(EVENT.EMAIL_CONFIRMED, { role, hasNext, method: "link" }, { userId });
}

/**
 * Signs a just-confirmed sign-up in with the password it chose, and says where
 * to send it: set-up, or (already set up) where it was going. The account
 * service names the address the link was made for; the page never does. Null
 * when signing in is not possible (an older service that names no address, a
 * password that is not this account's, the service down): the caller falls
 * back to the sign-in page. Never throws.
 */
async function signInAfterSignup(result: unknown, password: string, next: string | null, lang: Locale): Promise<string | null> {
  const email = (result as { email?: unknown } | null)?.email;
  if (typeof email !== "string" || !email.includes("@")) return null;
  try {
    const { signInCustomerStaging } = await import("@/lib/d1/customer-staging-session");
    const session = await signInCustomerStaging(email, password);
    if (!session) return null;
    // Where they came from (first-touch cookie), as the sign-in page records it for a fresh account.
    if (isVpsLiveCustomerAuth()) {
      const age = Date.now() - Date.parse(session.profile.created_at);
      if (age >= 0 && age <= FRESH_SIGNUP_MS) after(() => recordSignupAttribution({
        userId: session.userId, orgId: session.organization?.id, role: session.profile.primary_role,
        method: "password", lang, signedUpAt: session.profile.created_at,
      }));
    }
    return session.profile.onboarding_completed ? next ?? roleHome(session.profile.primary_role)
      : next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding";
  } catch {
    console.error("[account signup] Sign-in after confirmation unavailable");
    return null;
  }
}

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: translated("validation", parsed.error.issues[0]?.message, lang, m.checkPassword) };
  if (isVpsNativeAccountRecovery()) {
    const limit = await checkStagingRateLimit("auth-ip", stagingClientIp(await headers()));
    if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.demo };
    const token = formData.get("resetToken");
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return { error: m.checkDetails };
    // The account service takes at most 72 bytes and turns a longer password down like a bad
    // link; answer it here, so a long password is never mistaken for a dead link.
    if (new TextEncoder().encode(parsed.data.password).length > 72) return { error: m.passwordTooLong };
    const signup = formData.get("flow") === "signup";
    if (signup && !isVpsNativeAccountSignup()) return { error: m.signUpFailed };
    const { finishCustomerStagingReset, finishCustomerStagingSignup } = await import("@/lib/d1/customer-staging-session");
    const complete = signup ? finishCustomerStagingSignup : finishCustomerStagingReset;
    let done: Awaited<ReturnType<typeof complete>>;
    try {
      done = await complete(token, parsed.data.password);
    } catch {
      return { error: m.checkDetails };
    }
    // A sign-up link the service turned down: expired, used, or replaced by a newer one.
    // Say so and offer a new link (relinkSignupAction), instead of "check your details".
    if (signup && done === null) {
      return { error: fmt(m.signupLinkDead, { minutes: SIGNUP_LINK_MINUTES }), linkExpired: true };
    }
    if (!done) return { error: m.checkDetails };
    const next = signup ? safeNextPath(formData.get("next")?.toString()) : null;
    if (signup) await recordNativeSignupConfirmed(done, !!next);
    // A new member is signed in with the password they just chose and goes straight to
    // set-up. Sending them to the sign-in page to type it again lost most sign-ups there.
    const onward = signup ? await signInAfterSignup(done, parsed.data.password, next, lang) : null;
    if (onward) redirect(localizePath(onward, lang));
    redirect(localizePath(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in", lang));
  }
  if (!isSupabaseConfigured()) return { error: m.demo };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: translated("upstream", error.message, lang, error.message) };
  redirect(localizePath("/dashboard", lang));
}

/**
 * Saves the role someone picks after signing up with Google. They arrive on
 * the trigger's default role with no role in their metadata (see
 * lib/auth/oauth). resolveRolePick() is the guard: once only, before
 * onboarding, and only to trade, property_manager or supplier (a GC is
 * property_manager + a builder org). Admin roles can't be reached. Then
 * onboarding carries on exactly as for an email sign-up.
 */
export async function chooseRoleAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  if (isVpsNativeAccountSignup()) {
    const limit = await checkStagingRateLimit("api-write", stagingClientIp(await headers()));
    if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.saveFailed };
    const { chooseCustomerStagingRole } = await import("@/lib/d1/customer-staging-session");
    const result = await chooseCustomerStagingRole({
      role: String(formData.get("role") ?? ""),
      award: parseAwardRef(formData.get("award")?.toString()),
    });
    if (result.status === 401) redirect(localizePath("/sign-in", lang));
    if (!result.ok) return { error: result.status === 400 ? m.pickRole : m.saveFailed };
    // `created` is true only for the request that saved the role (once per account).
    const saved = await result.json().catch(() => null) as
      { created?: unknown; role?: unknown; builder?: unknown; orgKind?: unknown } | null;
    const next = safeNextPath(formData.get("next")?.toString());
    // A Google sign-up's first saved role: to GHL, as the Supabase path does below.
    const picked = await getSession().catch(() => null);
    const choice = parseRoleChoice(formData.get("role"));
    if (picked) queueGhlLeadSync(picked.userId, "pmrfp-signup", choice === "general_contractor" ? "builder" : choice === "landlord" ? "landlord" : null);
    // The Supabase path's signup_completed for a Google sign-up (no email or name).
    if (saved?.created === true) {
      await trackEvent(EVENT.SIGNUP_COMPLETED, {
        role: typeof saved.role === "string" ? saved.role : null, hasNext: !!next,
        gc: saved.builder === true, landlord: saved.orgKind === "landlord", method: "google",
      }, { userId: picked?.userId ?? null });
    }
    redirect(localizePath(onboardingPath({ next }), lang));
  }
  if (!isSupabaseConfigured()) return { error: m.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) redirect(localizePath("/sign-in", lang));
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;

  const next = safeNextPath(formData.get("next")?.toString());
  const pick = resolveRolePick(
    {
      primaryRole: session.profile.primary_role,
      onboardingCompleted: session.profile.onboarding_completed,
      metadataRole: meta.primary_role,
    },
    formData.get("role"),
  );
  if (!pick.ok) {
    if (pick.reason === "invalid_role") return { error: m.pickRole };
    redirect(localizePath(onboardingPath({ next }), lang)); // already chosen (another tab, say): carry on
  }
  const saveFailed = { error: m.saveFailed };
  if (!isServiceConfigured()) return saveFailed;

  const admin = createServiceClient();
  const award = pick.builder ? parseAwardRef(formData.get("award")?.toString()) : null;

  // Service role, because guard_users_profile_privileged stops users changing
  // their own role. The filters keep it one-shot if two tabs race.
  if (pick.role !== session.profile.primary_role) {
    const { data: rows, error } = await admin
      .from("users_profile")
      .update({ primary_role: pick.role })
      .eq("id", user.id)
      .eq("primary_role", DEFAULT_SIGNUP_ROLE)
      .eq("onboarding_completed", false)
      .select("id");
    if (error) return saveFailed;
    if (!rows?.length) redirect(localizePath(onboardingPath({ next }), lang));
  }
  // The same metadata an email sign-up writes: marks the choice as made and
  // keeps a GC's intent (read by getSignupGcIntent at onboarding).
  const { error: metaErr } = await admin.auth.admin.updateUserById(user.id, {
    user_metadata: {
      primary_role: pick.role,
      ...(pick.builder ? { org_kind: "builder", ...(award ? { gc_award: award } : {}) } : {}),
      ...(pick.orgKind === "landlord" ? { org_kind: "landlord" } : {}),
    },
  });
  if (metaErr) return saveFailed;
  await recordOnboardingStep(user.id, "role_picked");

  // What signUpAction does for an email sign-up (the welcome email goes out
  // when onboarding completes).
  await trackEvent(EVENT.SIGNUP_COMPLETED, { role: pick.role, hasNext: !!next, gc: pick.builder, landlord: pick.orgKind === "landlord", method: "google" }, { userId: user.id });
  // The callback already wrote the row (lib/attribution/record); this adds the role.
  await recordSignupAttribution({ userId: user.id, method: "google", role: pick.role, lang, signedUpAt: user.created_at });
  await sendAdminNewSignup({ email: session.profile.email, name: session.profile.full_name, role: pick.role, method: "google", gc: pick.builder, landlord: pick.orgKind === "landlord", userId: user.id });
  await syncPmrfpUserToGhl({
    email: session.profile.email,
    fullName: session.profile.full_name,
    role: pick.role,
    subscriptionStatus: "none",
  }, { extraTags: buyerTags("pmrfp-signup", pick.orgKind) });

  redirect(
    localizePath(
      onboardingPath({ role: pick.builder ? "general_contractor" : pick.orgKind === "landlord" ? "landlord" : null, award, next }),
      lang,
    ),
  );
}

/**
 * Completes onboarding: creates the organization + membership + taxonomy links
 * and marks the profile complete. Trades require ≥1 category and ≥1 region (§24).
 */
export async function completeOnboardingAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const lang = formLang(formData);
  const m = messages(lang);
  const native = isVpsNativeAccountSignup();
  if (!native && !isSupabaseConfigured()) return { error: m.demo };
  const session = await getSession();
  if (!session) redirect(localizePath("/sign-in", lang));

  const role = session.profile.primary_role;
  const intent = formData.get("intent");
  // Public buyers set up through the claim step (lib/towns/actions), never a company listing.
  if (role === "public_buyer") redirect(localizePath("/onboarding", lang));

  const next = safeNextPath(formData.get("next")?.toString());

  // "Just browsing" users skip org creation.
  const browsing = intent === "browsing" || role === "visitor" || role === "talent";
  if (native && browsing) {
    const result = await submitNativeOnboarding(formData, lang, { browsing, company: null, buyerKind: null, acknowledged: [] });
    if (!("alreadyComplete" in result)) return result;
    // Counted once: only the request that finished set-up (as the Supabase path below).
    if (!result.alreadyComplete) await trackEvent(EVENT.ONBOARDING_COMPLETED, { role, browsing: true }, { userId: session.userId });
    redirect(localizePath(next ?? "/directory", lang));
  }
  if (browsing) {
    const supabase = await createClient();
    await supabase.from("users_profile").update({ onboarding_completed: true }).eq("id", session.userId);
    await recordSignupAttribution({ userId: session.userId, role, lang });
    await recordOnboardingConsent(session.userId, formData, lang);
    await linkDigestSubscriber(session.userId, session.profile.email);
    await trackEvent(EVENT.ONBOARDING_COMPLETED, { role, browsing: true }, { userId: session.userId });
    redirect(localizePath(next ?? "/directory", lang));
  }

  const categories = formData.getAll("categories").map(String);
  const regions = formData.getAll("regions").map(String);
  const isSupplier = role === "supplier";
  const isListing = role === "trade" || isSupplier; // lists in a directory + needs categories/regions
  // "General contractor — hiring subs": a buyer like a PM (same role, same
  // posting rights, no trade access) whose organization is a 'builder'.
  // Landlords (independent building owners) are the same kind of buyer with a
  // 'landlord' organization; a company name is optional for them.
  const buyerKind = role === "property_manager" ? parseBuyerKind(formData.get("orgKind")) : null;
  const isBuilder = buyerKind === "builder";
  const isLandlord = buyerKind === "landlord";
  const rawName = formData.get("name")?.toString().trim() ?? "";

  // The person behind the account (lib/registration/person-name). Asked here
  // because the sign-up page asks for email + trade only. A form opened before
  // this field existed sends none: carry on, and the lead shows the name as missing.
  let fullName: string | null = null;
  if (formData.has("fullName")) {
    const person = personNameSchema.safeParse(formData.get("fullName"));
    if (!person.success) {
      await recordOnboardingStep(session.userId, "form_error", "fullName");
      await trackEvent(EVENT.ONBOARDING_STEP, { step: "form_error", field: "fullName" }, { userId: session.userId, role });
      return { error: translated("validation", person.error.issues[0]?.message, lang, m.completeRequired) };
    }
    fullName = person.data;
  }
  const personName = fullName ?? session.profile.full_name;

  const parsed = companyProfileSchema.safeParse({
    name: isLandlord && !rawName ? personName?.trim() || "Individual owner" : formData.get("name"),
    website: normalizeWebsite(formData.get("website")),
    phone: formData.get("phone") ?? "",
    // Left blank (the box looks optional): the account's own address, not "Enter a valid email".
    email: String(formData.get("email") ?? "").trim() || session.profile.email,
    city: formData.get("city") ?? "",
    province: formData.get("province") ?? "",
    shortDescription: formData.get("shortDescription") ?? "",
    publicContactVisibility: (formData.get("publicContactVisibility") as string) ?? "request_intro",
    categories: isListing ? categories : categories.length ? categories : ["__pm__"],
    regions: isListing ? regions : regions.length ? regions : ["__pm__"],
  });
  if (!parsed.success) {
    await recordOnboardingStep(session.userId, "form_error", errorDetail(parsed.error.issues[0]?.path));
    await trackEvent(EVENT.ONBOARDING_STEP, { step: "form_error", field: errorDetail(parsed.error.issues[0]?.path) }, { userId: session.userId, role });
    return { error: translated("validation", parsed.error.issues[0]?.message, lang, m.completeRequired) };
  }
  const data = parsed.data;

  // "This company may already be on PMRFP" (lib/dedupe): before creating a
  // listing, look for one that matches (name, website, phone, company email
  // domain). They choose "Request to join this company" or "It's a
  // different company" (dup_ack, flagged for admin review). Never merged here.
  const acknowledged = formData.getAll("dup_ack").map(String).filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 5);
  if (native) {
    const result = await submitNativeOnboarding(formData, lang, {
      browsing, buyerKind, acknowledged,
      ...(fullName ? { fullName } : {}),
      company: {
        name: data.name, website: data.website, phone: data.phone, email: data.email,
        city: data.city, province: data.province, shortDescription: data.shortDescription,
        publicContactVisibility: data.publicContactVisibility, categories, regions,
      },
    });
    if (!("alreadyComplete" in result)) return result;
    // Already set up (a second tab, an old page): the account service saved none
    // of this form, so no welcome, no conversion and no lead email; on to where
    // they were going, else their company editor (lib/onboarding/set-up).
    if (result.alreadyComplete) redirect(localizePath(next ?? setUpPath(role, !!session.organization, roleHome(role)), lang));
    // Only the request that moved the account to "set up" sends the lead email,
    // after the response so a slow mail server never holds up their next page.
    queueLeadAlert(session.userId);
    queueGhlLeadSync(session.userId, "pmrfp-onboarded");
    await trackEvent(EVENT.ONBOARDING_COMPLETED, { role, gc: isBuilder, landlord: isLandlord }, { userId: session.userId });
    const onward = next ?? (isBuilder ? gcFormPath(parseAwardRef(formData.get("award")?.toString())) :
      isListing ? "/dashboard/company/finish?welcome=1" : "/pm-dashboard?welcome=1");
    redirect(localizePath(onward, lang));
  }
  if (!acknowledged.length && !(isLandlord && !rawName) && isServiceConfigured()) {
    const matches = await findCompanyMatches(createServiceClient(), {
      name: data.name,
      website: data.website,
      phone: data.phone,
      email: data.email,
    });
    if (matches.length) {
      return {
        duplicates: matches.map(({ candidate: c, reasons }) => ({
          id: c.id,
          slug: c.slug,
          name: c.name,
          city: c.city ?? null,
          province: c.province ?? null,
          listed: c.profile_status === "approved" && c.status === "active",
          reasons,
        })),
        echo: formEcho(formData),
      };
    }
  }

  const admin = isServiceConfigured() ? createServiceClient() : await createClient();

  // Spam check (lib/spam/org-risk): a directory listing with a known SEO/spam
  // domain, a second organization from the same owner, a keyword-stuffed or
  // gibberish name, or a mismatched country is held for an admin (or, at
  // score 6+ / a blocked domain, rejected) instead of going live at once. The
  // sign-up itself is never blocked. Real contractors with a business email
  // and a phone score 0 and are approved exactly as before.
  const normalStatus: "approved" | "pending_review" = isListing
    ? categories.length > 0 && regions.length > 0
      ? "approved"
      : "pending_review"
    : "approved";
  const risk = isListing && isServiceConfigured()
    ? await screenOrganization(createServiceClient(), {
        name: data.name,
        website: data.website,
        email: data.email,
        accountEmail: session.profile.email,
        phone: data.phone,
        shortDescription: data.shortDescription,
        city: data.city,
        province: data.province,
        country: isUsState(data.province) ? "United States" : "Canada",
        userId: session.userId,
      }).catch(() => null)
    : null;
  const listingStatus = risk ? statusFromRisk(risk, normalStatus) : normalStatus;

  // Create org
  const slug = `${slugify(data.name)}-${Math.random().toString(36).slice(2, 6)}`;
  const orgType = isSupplier ? "supplier" : isListing ? "trade_company" : isBuilder ? "builder" : isLandlord ? "landlord" : "property_manager";
  const orgRow = {
      name: data.name,
      slug,
      organization_type: orgType,
      website: data.website || null,
      phone: data.phone || null,
      email: data.email,
      city: data.city || null,
      province: data.province || null,
      // Country-first: the column defaults to Canada, so U.S. companies need it said.
      country: isUsState(data.province) ? "United States" : "Canada",
      short_description: data.shortDescription || null,
      public_contact_visibility: data.publicContactVisibility,
      // Listings auto-approve once they say what they do and where (at least
      // one category and one region), so a signup is visible in the directory
      // immediately. The old floor also required a 40+ character description,
      // and 11 real companies sat invisible for up to 3 months behind it.
      // Profiles with no trade or area still land in pending_review (approve
      // them in /admin/organizations), and admins can suspend anything
      // retroactively. This is also what makes the gated trade×city pages turn
      // on without manual work.
      profile_status: listingStatus,
  };
  let { data: org, error: orgErr } = await admin
    .from("organizations")
    .insert(orgRow)
    .select("id")
    .single<{ id: string }>();
  // Before migration 20261007000001_landlord.sql the CHECK constraint rejects
  // 'landlord'. Never break sign-up over it: create a property_manager org
  // (identical capabilities) and keep the landlord kind in auth metadata so
  // the org can be re-typed once the migration runs.
  if (orgErr && isLandlord && isCheckViolation(orgErr)) {
    ({ data: org, error: orgErr } = await admin
      .from("organizations")
      .insert({ ...orgRow, organization_type: "property_manager" })
      .select("id")
      .single<{ id: string }>());
    if (!orgErr && isServiceConfigured()) {
      await createServiceClient().auth.admin.updateUserById(session.userId, {
        user_metadata: { org_kind: "landlord", landlord_org_fallback: true },
      });
    }
  }
  if (orgErr || !org) {
    await recordOnboardingStep(session.userId, "org_failed", orgErr?.code ?? null);
    await trackEvent(EVENT.ONBOARDING_STEP, { step: "org_failed" }, { userId: session.userId, role });
    return { error: m.orgFailed };
  }

  await admin.from("organization_members").insert({
    organization_id: org.id,
    user_id: session.userId,
    role: "owner",
  });
  if (acknowledged.length) await flagDifferentCompany(org.id, acknowledged, session.userId);
  if (risk && !risk.skipped) {
    await recordOrgRisk(createServiceClient(), org.id, risk, "onboarding", listingStatus === "pending_review");
    if (risk.hold) {
      await logAudit({
        actorUserId: session.userId,
        action: listingStatus === "rejected" ? "organization.spam_rejected" : "organization.spam_held",
        entityType: "organization",
        entityId: org.id,
        metadata: { score: risk.score, reasons: risk.reasons.map((r) => r.detail) },
      });
    }
    if (listingStatus === "rejected") {
      await sendAdminListingRejected({ name: data.name, website: data.website, email: data.email, score: risk.score, reasons: risk.reasons.map((r) => r.detail) }).catch(() => undefined);
    }
  }

  if (isListing) {
    const { data: catRows } = await admin.from("trade_categories").select("id,slug").in("slug", categories);
    const { data: regRows } = await admin.from("regions").select("id,slug").in("slug", regions);
    if (catRows?.length) {
      await admin.from("organization_categories").insert(
        catRows.map((c: { id: string }) => ({ organization_id: org.id, category_id: c.id })),
      );
    }
    if (regRows?.length) {
      await admin.from("organization_regions").insert(
        regRows.map((r: { id: string }) => ({ organization_id: org.id, region_id: r.id })),
      );
    }
  }

  await admin.from("users_profile").update({ onboarding_completed: true, ...(fullName ? { full_name: fullName } : {}) }).eq("id", session.userId);
  await recordSignupAttribution({ userId: session.userId, orgId: org.id, role, lang });
  await recordOnboardingConsent(session.userId, formData, lang);
  await linkDigestSubscriber(session.userId, session.profile.email);
  // The weekly email is only for members who tick its box (it starts unticked). A listing held as spam is never added.
  if (isListing && listingStatus !== "rejected" && weeklyEmailTicked(formData.get("weekly_email"))) {
    await subscribeMemberToDigest({ userId: session.userId, provinceRaw: data.province, trades: categories, lang });
  }
  await trackEvent(EVENT.ONBOARDING_COMPLETED, { role, gc: isBuilder, landlord: isLandlord }, { userId: session.userId });

  // One welcome email per member, with the next step for their kind of account.
  // Trade companies get the lifecycle sequence's Day 0 welcome instead when
  // it's on (lib/lifecycle), so nobody gets two welcomes.
  if (listingStatus !== "rejected" && !(orgType === "trade_company" && lifecycleEnabled())) await sendWelcomeEmail(session.profile.email, {
    name: personName,
    kind: isBuilder ? "general_contractor" : isLandlord ? "landlord" : isSupplier ? "supplier" : isListing ? "trade" : "property_manager",
    companyName: data.name,
    profileSlug: isListing ? slug : null,
    live: isListing && listingStatus === "approved" && categories.length > 0 && regions.length > 0,
    pending: isListing && listingStatus === "pending_review",
    tradeSlug: isListing ? categories[0] ?? null : null,
    lang,
  });

  // Sync the freshly-onboarded user to GHL with the org fields filled in.
  // The admin's one lead email for this account (lib/registration/notify).
  if (!session.profile.onboarding_completed) queueLeadAlert(session.userId);

  await syncPmrfpUserToGhl({
    email: session.profile.email,
    fullName: personName,
    role,
    orgId: org?.id ?? null,
    orgSlug: slug,
    orgName: data.name,
    city: data.city,
    province: data.province,
    tradeCategory: isListing && categories.length > 0 ? categories[0] : null,
    subscriptionStatus: "none",
    profileCompletionPct: 50, // baseline after onboarding; will rise as they add logo/portfolio
  }, { extraTags: buyerTags("pmrfp-onboarded", buyerKind) });

  if (next) redirect(localizePath(next, lang));
  // A GC lands straight on the package form (award prefilled if they came from one).
  if (isBuilder) redirect(localizePath(gcFormPath(parseAwardRef(formData.get("award")?.toString())), lang));
  // A new trade sees the "first month free" offer once, when it is switched on
  // (that page sends on anyone it isn't for). "Not now" leads where this did before.
  if (role === "trade" && freeMonthOpen()) redirect(localizePath(FREE_MONTH_PATH, lang));
  redirect(localizePath(isListing ? "/dashboard/company/finish?welcome=1" : "/pm-dashboard?welcome=1", lang));
}

/**
 * Native onboarding (workers/d1-api/customer-onboarding). `alreadyComplete`
 * is false only for the one request that set the account up, which is what
 * makes the lead email go out once.
 */
async function submitNativeOnboarding(formData: FormData, lang: Locale, body: object): Promise<ActionState | { alreadyComplete: boolean }> {
  const m = messages(lang);
  const limit = await checkStagingRateLimit("api-write", stagingClientIp(await headers()));
  if (limit.status !== 204) return { error: limit.status === 429 ? m.rateLimit : m.orgFailed };
  try {
    const { completeCustomerStagingOnboarding } = await import("@/lib/d1/customer-staging-session");
    const response = await completeCustomerStagingOnboarding({
      ...body, lang, marketing: marketingTicked(formData.get("marketing")), weeklyEmail: weeklyEmailTicked(formData.get("weekly_email")),
    });
    if (!response.ok) return { error: response.status === 400 ? m.completeRequired : m.orgFailed };
    const data = await response.json() as { ok?: boolean; alreadyComplete?: boolean; duplicates?: DuplicateCompanyView[] };
    if (data.duplicates?.length) return { duplicates: data.duplicates, echo: formEcho(formData) };
    return data.ok === true ? { alreadyComplete: data.alreadyComplete !== false } : { error: m.orgFailed };
  } catch {
    return { error: m.orgFailed };
  }
}
