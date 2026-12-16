import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { getVisitorGeo } from "@/lib/visitor-geo.server";
import { regionCountry, visitorMarket, visitorRegionSlug } from "@/lib/visitor-geo";
import { OnboardingForm } from "@/components/forms/onboarding-form";
import { RolePickerForm } from "@/components/forms/role-picker-form";
import { isDemoMode, requireUser, roleHome } from "@/lib/access/access";
import { setUpDestination } from "@/lib/onboarding/set-up";
import { getCategories, getRegions } from "@/lib/data/taxonomy";
import { getSignupPrefs } from "@/lib/auth/signup-prefs";
import "@/components/home-v3/home-v3.css";
import { PlatformShell } from "@/components/platform/platform-shell";
import { SignupTop } from "@/components/home-v3/signup-ui";
import type { Locale } from "@/i18n/config";
import { safeNextPath } from "@/lib/auth/next";
import { needsRolePick, parseRoleChoice } from "@/lib/auth/oauth";
import { rolePickStateFor } from "@/lib/auth/google";
import { getSignupGcIntent } from "@/lib/gc/intent";
import { parseAwardRef } from "@/lib/gc/packages";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary as dict } from "@/i18n/dictionaries";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { recordOnboardingStep } from "@/lib/onboarding/progress";
import { EVENT, trackEvent } from "@/lib/analytics";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured, isSupabaseConfigured } from "@/lib/supabase/config";
import { pendingJoinRequestFor } from "@/lib/dedupe/join";
import { cancelJoinRequestAction } from "@/lib/dedupe/actions";
import { fmt } from "@/i18n/format";
import { createClient } from "@/lib/supabase/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { readVpsPendingJoin } from "@/lib/d1/vps-join-requests";
import { BuyerClaimStep } from "@/components/towns/claim-step";
import { BUYER_DASHBOARD_PATH } from "@/lib/towns/paths";
import { parseBuyerKey } from "@/lib/towns/managed";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const l = hasLocale(lang) ? lang : "en";
  return { title: getDictionary(l).auth.meta.onboarding, alternates: alternatesFor(l, "/onboarding"), robots: { index: false, follow: true } };
}

export default async function OnboardingPage({
  searchParams, params }: {
  searchParams: Promise<{ next?: string; kind?: string; award?: string; role?: string; join_error?: string; claim?: string; q?: string; error?: string; regions?: string }>;
} & { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("auth").onboarding;
  const session = await requireUser();
  const role = session.profile.primary_role;
  const { next: rawNext, kind, award: awardParam, role: roleParam, join_error: joinError, claim, q, error: claimError, regions: regionsParam } = await searchParams;
  const next = safeNextPath(rawNext);
  // What the sign-up page said (?role=). Only a pre-selection: never saved as-is.
  const choice = parseRoleChoice(roleParam, kind);
  // A new account that came through a member's referral link: credit it once, after the response.
  // Best-effort: a referral can never stop anyone finishing set-up.
  if (!session.profile.onboarding_completed && !isDemoMode()) {
    try {
      const { creditNewAccount, pickReferral, referralCookieValue, signupReferralValue } = await import("@/lib/referrals/credit");
      const cookieRef = await referralCookieValue();
      const signupRef = cookieRef ? null : await signupReferralValue();
      const ref = pickReferral(cookieRef, signupRef);
      if (ref) after(() => creditNewAccount({ userId: session.userId, email: session.profile.email }, ref));
    } catch {
      // No referral credit this visit; the next onboarding visit tries again.
    }
  }
  // Tradespeople looking for work have no company to set up.
  if (role === "talent") redirect(localizePath("/talent/edit", lang));

  // Signed up with Google, so no role yet: ask that one question first.
  if (needsRolePick(await rolePickStateFor(session))) {
    // Where sign-ups stall (lib/onboarding/steps): after the response, never blocking it.
    if (!session.profile.onboarding_completed) {
      after(() => recordOnboardingStep(session.userId, "role_pick_viewed"));
      await trackEvent(EVENT.ONBOARDING_STEP, { step: "role_pick_viewed" }, { userId: session.userId, role });
    }
    return (
      <Shell lang={lang} heading={t.rolePickHeading} intro={t.rolePickIntro}>
        <RolePickerForm initial={choice} next={next} award={parseAwardRef(awardParam)} />
      </Shell>
    );
  }

  // Asked to join an existing company (lib/dedupe/join): wait for approval,
  // or withdraw and create their own listing.
  const td = getT("dedupeClient");
  let pendingJoin = null;
  if (!session.profile.onboarding_completed) {
    if (isVpsLiveCustomerAuth()) pendingJoin = await readVpsPendingJoin(session.userId);
    else if (isServiceConfigured()) pendingJoin = await pendingJoinRequestFor(createServiceClient(), session.userId);
  }
  if (pendingJoin) {
    return (
      <Shell lang={lang} heading={td.pending.heading} intro={fmt(td.pending.body, { company: pendingJoin.companyName })}>
        <form action={cancelJoinRequestAction}>
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="requestId" value={pendingJoin.id} />
          <button type="submit" className="text-sm font-medium text-teal-700 underline">{td.pending.cancel}</button>
        </form>
      </Shell>
    );
  }
  const joinErrorText = joinError && joinError in td.joinErrors ? td.joinErrors[joinError as keyof typeof td.joinErrors] : null;

  // Public buyers (towns, cities, school boards…): claim their page instead of listing a company (PMRFP for Towns).
  if (role === "public_buyer") {
    if (session.profile.onboarding_completed && session.organization) redirect(localizePath(BUYER_DASHBOARD_PATH, lang));
    const tc = getT("towns").claim;
    const user = isSupabaseConfigured() ? (await (await createClient()).auth.getUser()).data.user : null;
    const metaClaim = typeof user?.user_metadata?.claim_buyer === "string" ? (user.user_metadata.claim_buyer as string) : null;
    const target = next ? new URL(next, "https://pmrfp.com") : null;
    const nextClaim = target?.pathname === "/onboarding" ? target.searchParams.get("claim") : null;
    return (
      <Shell lang={lang} heading={tc.heading} intro={tc.intro}>
        <BuyerClaimStep
          lang={lang}
          claimKey={claim ?? (q ? null : parseBuyerKey(nextClaim) ? nextClaim : metaClaim)}
          q={q?.slice(0, 80) ?? null}
          error={claimError ?? null}
          email={user?.email ?? session.profile.email}
          emailConfirmed={isVpsLiveCustomerAuth() || Boolean(user?.email_confirmed_at)}
        />
      </Shell>
    );
  }

  // Already set up (finished onboarding, or already in a company): a second
  // onboarding saves nothing, so their company editor instead of a form whose
  // answers would be lost (lib/onboarding/set-up). Demo previews keep the form.
  const setUp = isDemoMode() ? null : setUpDestination(session, role, roleHome(role), next);
  if (setUp) redirect(localizePath(setUp, lang));

  if (!session.profile.onboarding_completed) {
    after(() => recordOnboardingStep(session.userId, "form_viewed"));
    await trackEvent(EVENT.ONBOARDING_STEP, { step: "form_viewed" }, { userId: session.userId, role });
  }
  const [categories, allRegions, geo, prefs] = await Promise.all([getCategories(), getRegions(), getVisitorGeo(), getSignupPrefs()]);
  // Country first, never mixed: the list shows the visitor's own country only.
  // A company that works across the border opens the other country with one link
  // (?regions=all), and anything already picked on the sign-up page stays listed.
  const market = visitorMarket(geo);
  void regionsParam;
  const COUNTRY_ROWS = new Set(["canada", "usa", "us", "united-states"]);
  // Country first: the form shows one country at a time, starting on the one the visitor is in.
  const regions = allRegions.map((r) => ({
    slug: r.slug,
    name: r.name,
    country: regionCountry(r),
    province: r.province,
    level: COUNTRY_ROWS.has(r.slug) ? ("country" as const) : !r.province || r.province === r.name ? ("province" as const) : ("city" as const),
  }));
  const home = visitorRegionSlug(geo);
  // What they picked on the sign-up page wins; else their own province/state.
  const pickedRegions = prefs.regions.filter((slug) => regions.some((r) => r.slug === slug));
  const preselectedRegions = pickedRegions.length ? pickedRegions : home && regions.some((r) => r.slug === home) ? [home] : [];
  const preselectedCategories = prefs.categories.filter((slug) => categories.some((c) => c.slug === slug));

  // Buyers pick "property manager" or "general contractor"; a GC sign-up
  // (or ?kind=gc) starts on the contractor choice.
  const gcIntent = role === "property_manager" ? await getSignupGcIntent() : { builder: false, landlord: false, award: null };
  const isGc = role === "property_manager" && (kind === "gc" || choice === "general_contractor" || gcIntent.builder);
  // Landlords (independent building owners): from ?role=landlord or sign-up metadata.
  const isLandlord = role === "property_manager" && !isGc && (choice === "landlord" || gcIntent.landlord);
  const award = parseAwardRef(awardParam) ?? gcIntent.award;

  const heading =
    role === "trade"
      ? t.headings.trade
      : role === "supplier"
        ? t.headings.supplier
        : isGc
          ? t.headings.gc
          : isLandlord
            ? t.headings.landlord
            : role === "property_manager"
            ? t.headings.pm
            : role === "real_estate_agent"
              ? t.headings.realtor
              : t.headings.done;

  return (
    <Shell
      lang={lang}
      heading={heading}
      intro={
        role === "trade" || role === "supplier"
          ? t.intros.listing
          : isGc
            ? t.intros.gc
            : isLandlord
              ? t.intros.landlord
              : role === "real_estate_agent"
                ? t.intros.realtor
                : t.intros.buyer
      }
    >
      {joinErrorText && <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{joinErrorText}</p>}
      <OnboardingForm
        role={role}
        categories={categories}
        regions={regions}
        market={market}
        next={next}
        preselectedRegions={preselectedRegions}
        preselectedCategories={preselectedCategories}
        defaultName={prefs.company}
        personName={session.profile.full_name?.trim() || null}
        orgKind={isGc ? "builder" : isLandlord ? "landlord" : "property_manager"}
        award={award}
      />
    </Shell>
  );
}

/** The sign-up template's card, inside the v3 header and footer. */
function Shell({ lang, heading, intro, children }: { lang: Locale; heading: string; intro: string; children: React.ReactNode }) {
  const t = dict(lang).v3Pages.signup;
  return (
    <div className="pmrfp-v3">
      <PlatformShell lang={lang} bare>
      <div className="v3-su-main">
        <div className="v3-wrap" style={{ paddingTop: 28, paddingBottom: 96 }}>
          <div className="v3-su-card" style={{ maxWidth: 880, margin: "0 auto" }}>
            <SignupTop eyebrow={t.eyebrow} />
            <div className="v3-su-pane">
              <h1 className="v3-su-h1">{heading}</h1>
              <p className="v3-su-sub">{intro}</p>
            </div>
            {/* The existing onboarding form (Tailwind), inside the design card. */}
            <div className="v3-su-form v3-bb">{children}</div>
            <div className="v3-su-foot"><div className="v3-su-legal" style={{ marginTop: 0 }}>{t.disclaimer}</div></div>
          </div>
        </div>
      </div>
      </PlatformShell>
    </div>
  );
}
