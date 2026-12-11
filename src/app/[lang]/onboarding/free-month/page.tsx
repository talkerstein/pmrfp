import type { Metadata } from "next";
import { redirect } from "next/navigation";
import Link from "@/i18n/link";
import { isDemoMode, requireUser } from "@/lib/access/access";
import "@/components/home-v3/home-v3.css";
import "./free-month.css";
import { PlatformShell } from "@/components/platform/platform-shell";
import { SignupTop } from "@/components/home-v3/signup-ui";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatDate } from "@/i18n/format";
import { PRICING } from "@/lib/site";
import { amountLabel } from "@/lib/pricing/money";
import { FREE_MONTH_CHECKOUT_PATH } from "@/lib/billing/checkout-flow";
import { AFTER_FREE_MONTH_PATH, firstChargeDate, freeMonthEligible, freeMonthOpen } from "@/lib/billing/free-month";
import { hadSubscription } from "@/lib/billing/free-month-server";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformGate.freeMonth.metaTitle, robots: { index: false, follow: false } };
}

/**
 * Shown once, right after a trade finishes company set-up: the first month of
 * Trade Pro at $0. Anyone it isn't for (offer off, not a trade, already had a
 * plan) goes straight on to the listing steps, as before. The price, the date
 * of the first charge and the card requirement are all on the page: nothing
 * is charged that this page did not say.
 */
export default async function FreeMonthPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const session = await requireUser();
  const demo = isDemoMode();
  const org = session.organization;
  if (!session.profile.onboarding_completed || !org) redirect(localizePath("/onboarding", lang));

  const eligible = demo || freeMonthEligible({
    role: session.profile.primary_role,
    hasOrganization: true,
    paid: Boolean(session.paid),
    hadSubscription: await hadSubscription(org.id),
  }, freeMonthOpen());
  if (!eligible) redirect(localizePath(AFTER_FREE_MONTH_PATH, lang));

  const t = getT("platformGate").freeMonth;
  const su = getT("v3Pages").signup;
  const price = amountLabel(PRICING.proMonthly, lang);
  // Shown in Toronto time: late in the evening the UTC date is already tomorrow,
  // and the page must never name a day later than the real charge.
  const date = formatDate(firstChargeDate(), lang, { month: "long", day: "numeric", year: "numeric", timeZone: "America/Toronto" });

  return (
    <div className="pmrfp-v3">
      <PlatformShell lang={lang} bare>
        <div className="v3-su-main">
          <div className="v3-wrap" style={{ paddingTop: 28, paddingBottom: 96 }}>
            <div className="v3-su-card fm" style={{ maxWidth: 720, margin: "0 auto" }}>
              <SignupTop eyebrow={su.eyebrow} />
              <div className="fm-hero">
                <div className="fm-burst" aria-hidden="true">
                  {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ ["--i" as string]: i }} />)}
                  <span>✓</span>
                </div>
                <p className="fm-eyebrow">{t.eyebrow}</p>
                <h1>{org.name ? fmt(t.title, { name: org.name }) : t.titleNoName}</h1>
                <p className="fm-sub">{t.sub}</p>
              </div>
              <div className="fm-price">
                <div className="fm-today">
                  <span>{t.today}</span>
                  <b>{amountLabel(0, lang)}</b>
                </div>
                <p>
                  {fmt(t.then, { price, currency: PRICING.currency, date })}
                  <br />
                  {t.cancel}
                </p>
              </div>
              <div className="fm-actions">
                <a href={localizePath(FREE_MONTH_CHECKOUT_PATH, lang)} className="fm-go">{t.cta}</a>
                <p className="fm-card">{t.card}</p>
              </div>
              <ul className="fm-perks">
                {t.perks.map((p) => (
                  <li key={p.t}>
                    <b>{p.t}</b>
                    <span>{p.b}</span>
                  </li>
                ))}
              </ul>
              <div className="fm-actions">
                <Link href={AFTER_FREE_MONTH_PATH} className="fm-skip">{t.skip}</Link>
              </div>
            </div>
          </div>
        </div>
      </PlatformShell>
    </div>
  );
}
