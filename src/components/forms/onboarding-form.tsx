"use client";

import { useActionState, useState } from "react";
import { completeOnboardingAction, type ActionState } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { useLang, useT } from "@/i18n/provider";
import { defaultProvinceFor } from "@/lib/geo-defaults";
import { regionName, tradeName } from "@/i18n/terms";
import { localizePath } from "@/i18n/config";
import { VISITOR_UPGRADE_PATH } from "@/lib/auth/visitor-upgrade";
import { DuplicateCompanyPanel } from "@/components/forms/duplicate-company-panel";
import { OnboardingSteps, type StepRegion } from "@/components/forms/onboarding-steps";

type Option = { slug: string; name: string };

export function OnboardingForm({
  role,
  categories,
  regions,
  market = "CA",
  next,
  preselectedRegions = [],
  preselectedCategories = [],
  defaultName,
  personName,
  orgKind = "property_manager",
  award,
}: {
  role: "trade" | "property_manager" | "visitor" | "admin" | "super_admin" | "supplier" | "real_estate_agent";
  categories: Option[];
  regions: StepRegion[];
  /** The country the area step opens on. */
  market?: "CA" | "US";
  next?: string | null;
  /** Ticked to start — the visitor's own province/state. */
  preselectedRegions?: string[];
  /** Trades picked on the sign-up page. */
  preselectedCategories?: string[];
  /** Company name typed on the sign-up page. */
  defaultName?: string | null;
  /** The person's name already on the account (Google, or a community-offer sign-up). */
  personName?: string | null;
  /** Buyers only: which choice starts selected ("builder" = general contractor). */
  orgKind?: "property_manager" | "builder" | "landlord";
  /** Award notice a GC came from — their first package gets it prefilled. */
  award?: string | null;
}) {
  const t = useT("auth").onboarding;
  const tu = useT("auth").visitorUpgrade;
  const ce = useT("auth").emailConsent;
  const lang = useLang();
  const [state, action, pending] = useActionState(completeOnboardingAction, {} as ActionState);
  const isListing = role === "trade" || role === "supplier";
  // "This company may already be on PMRFP": the panel replaces the form until
  // they choose, or click "Edit my details" (the form comes back, refilled).
  const [editing, setEditing] = useState<ActionState | null>(null);
  const showMatches = !!state.duplicates?.length && editing !== state;
  const echo = editing === state ? state.echo ?? [] : [];
  const echoed = (name: string) => echo.find(([k]) => k === name)?.[1];
  const echoedAll = (name: string) => echo.filter(([k]) => k === name).map(([, v]) => v);

  if (role === "visitor") {
    return (
      <form action={action} className="space-y-4">
        <input type="hidden" name="intent" value="browsing" />
        <input type="hidden" name="lang" value={lang} />
        {next && <input type="hidden" name="next" value={next} />}
        {/* Safety net: businesses that picked "just looking" by mistake. */}
        <div className="v3-su-biz" style={{ marginTop: 0 }}>
          <b>{tu.bannerHead}</b>
          <span>{tu.bannerBody}</span>
          <span className="act"><a className="v3-su-go" href={localizePath(VISITOR_UPGRADE_PATH, lang)}>{tu.bannerCta}</a></span>
        </div>
        <p className="text-sm text-muted-foreground">
          {t.browseReady}
        </p>
        <EmailConsent ce={ce} lang={lang} />
        <Button type="submit" disabled={pending}>{t.startBrowsing}</Button>
      </form>
    );
  }

  if (showMatches) {
    return (
      <DuplicateCompanyPanel
        matches={state.duplicates!}
        echo={state.echo ?? []}
        action={action}
        pending={pending}
        onEdit={() => setEditing(state)}
      />
    );
  }

  return (
    <OnboardingSteps
      key={editing === state ? "edit" : "new"}
      s={t.steps}
      t={t as unknown as Parameters<typeof OnboardingSteps>[0]["t"]}
      ce={ce}
      lang={lang}
      action={action}
      pending={pending}
      error={state.error}
      isListing={isListing}
      isSupplier={role === "supplier"}
      isBuyer={role === "property_manager"}
      landlordAllowed={role === "property_manager"}
      orgKind={orgKind}
      categories={categories.map((o) => ({ ...o, name: tradeName(o.name, lang) }))}
      regions={regions.map((o) => ({ ...o, name: regionName(o.name, lang), province: o.province ? regionName(o.province, lang) : null }))}
      market={market}
      next={next}
      award={award}
      echoed={echoed}
      echoedAll={echoedAll}
      hasEcho={echo.length > 0}
      preselectedRegions={preselectedRegions}
      preselectedCategories={preselectedCategories}
      defaultName={defaultName}
      personName={personName}
      defaultProvince={defaultProvinceFor(lang)}
    />
  );
}

/** The plain email notice and the optional, unticked marketing box (lib/consent/email). */
function EmailConsent({ ce, lang }: { ce: { notice: string; terms: string; privacy: string; marketingLabel: string }; lang: Parameters<typeof localizePath>[1] }) {
  return (
    <div className="space-y-3">
      <label className="flex cursor-pointer items-start gap-2 text-sm">
        {/* Never pre-ticked: a ticked box is not consent (CASL). Only an explicit tick is recorded. */}
        <input type="checkbox" name="marketing" value="on" className="mt-0.5 size-4 rounded border-input" />
        <span>{ce.marketingLabel}</span>
      </label>
      <p className="text-sm text-foreground/80" data-testid="email-notice">
        {ce.notice}{" "}
        <a className="underline" href={localizePath("/terms", lang)}>{ce.terms}</a> · <a className="underline" href={localizePath("/privacy", lang)}>{ce.privacy}</a>
      </p>
    </div>
  );
}
