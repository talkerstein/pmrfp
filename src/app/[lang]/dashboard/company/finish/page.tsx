import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { ArrowRight } from "lucide-react";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { ListingStatusBanner } from "@/components/dashboard/listing-status-banner";
import { ListingFinishStep } from "@/components/forms/listing-finish";
import "@/components/forms/listing-finish.css";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { plural } from "@/i18n/format";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { finishHref, missingSteps, pickStep, stepsFor, type ListingStep } from "@/lib/organizations/listing-steps";
import type { Organization } from "@/types/db";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dashClient.finish.title };
}

function initialValue(step: ListingStep, org: Organization): string {
  const values: Record<ListingStep, string | null | undefined> = {
    logo: org.logo_url,
    short: org.short_description,
    full: org.full_description,
    website: org.website,
    phone: org.phone,
    city: org.city,
    insurance: org.insurance_status,
    wsib: org.wsib_status,
    team: org.employee_count_range,
  };
  return values[step] ?? "";
}

/**
 * One question at a time for the parts of a listing that are still empty, with
 * the listing beside it. New companies land here after onboarding; the
 * dashboard's completion card and the welcome email link here too. The full
 * form at /dashboard/company stays for everything else.
 */
export default async function FinishListingPage({
  params,
  searchParams,
}: {
  params: Promise<object>;
  searchParams: Promise<{ step?: string; after?: string; welcome?: string }>;
}) {
  await setLangFrom(params);
  const session = await requireRole(["trade", "supplier"]);
  const org = session.organization;
  if (!org) redirect(localizePath("/onboarding", getLang()));

  const t = getT("dashClient").finish;
  const items = getT("dash").profile.items;
  const nativeMedia = isVpsLiveCustomerAuth();
  const sp = await searchParams;
  const step = pickStep(org, sp.step, sp.after);
  const steps = stepsFor(org);
  const missing = missingSteps(org);
  const live = org.profile_status === "approved" && org.slug;
  // Off the site: no answer here could save, so only say where the listing stands (as Company Profile does).
  const offSite = !isDemoMode() && org.status !== "active";

  return (
    <div className="lf-page">
      <header className="lf-head">
        <h1>{t.title}</h1>
        <p>{t.description}</p>
      </header>
      {!isDemoMode() && <ListingStatusBanner org={org} welcome={sp.welcome === "1"} />}
      {offSite ? null : step ? (
        <ListingFinishStep
          key={step}
          step={step}
          initial={nativeMedia && step === "insurance" ? "" : initialValue(step, org)}
          done={steps.length - missing.length}
          total={steps.length}
          organizationId={org.id}
          nativeMedia={nativeMedia}
          preview={{
            name: org.name,
            logoUrl: org.logo_url ?? null,
            city: org.city ?? null,
            province: org.province ?? null,
            shortDescription: org.short_description ?? null,
            insurance: org.insurance_status ?? null,
            wsib: org.wsib_status ?? null,
            team: org.employee_count_range ?? null,
          }}
        />
      ) : (
        <div className="lf-card lf-end">
          {missing.length === 0 ? (
            <>
              <div className="lf-badge" aria-hidden="true">✓</div>
              <p className="lf-kicker">{t.doneKicker}</p>
              <h2>{t.doneTitle}</h2>
              <p>{t.doneBody}</p>
            </>
          ) : (
            <>
              <h2>{plural(missing.length, t.leftTitle)}</h2>
              <p>{t.leftSub}</p>
              <ul className="lf-left">
                {missing.map((s) => (
                  <li key={s}>
                    <Link href={finishHref(s)}>{items[s]}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="lf-end-actions">
            {live && (
              <Link href={`/directory/${org.slug}`} className="lf-pill">
                {t.viewListing} <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
            <Link href="/dashboard" className={live ? "lf-pill ghost" : "lf-pill"}>
              {t.toDashboard}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
