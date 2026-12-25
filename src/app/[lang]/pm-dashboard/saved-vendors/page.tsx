import Link from "@/i18n/link";
import { Check } from "lucide-react";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { currentSubscription } from "@/lib/billing/current-subscription";
import { paymentFailed } from "@/lib/billing/plan-change";
import { PageHeader } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { ActivateButton, ManageBillingButton } from "@/components/dashboard/billing-actions";
import { JustPaid, PaymentFailed, PlanDate } from "@/components/dashboard/plan-status";
import { ServiceLinks, ShareLink, TrustedPageForm, TrustedTradeList } from "@/components/trusted/trusted-editor";
import { getMyTrustedIntros, getMyTrustedList, isRealtorPro } from "@/lib/trusted/data";
import { FREE_LIMIT, servicesOf, visibleTrades } from "@/lib/trusted/rules";
import { PRICING, SITE } from "@/lib/site";
import { realtorPriceId } from "@/lib/stripe/server";
import type { Metadata } from "next";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatDate, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").pm.trusted.metaTitle };
}

const BASE = (process.env.NEXT_PUBLIC_SITE_URL || "https://pmrfp.com").replace(/\/$/, "");

export default async function TrustedTradesPage({ searchParams, params }: { searchParams: Promise<{ upgraded?: string; checkout?: string }> } & { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("pm").trusted;
  const lang = getLang();
  const session = await requireRole(["property_manager", "real_estate_agent"]);
  const { upgraded, checkout } = await searchParams;
  // Realtor Pro is managed here: the Billing page is for trades and suppliers. A manager can belong to
  // one of those companies, and its plan is not Realtor Pro.
  const sells = ["trade_company", "supplier"].includes(session.organization?.organization_type ?? "");
  const [{ ready, list, trades }, pro, sub] = await Promise.all([
    getMyTrustedList(session.userId),
    isRealtorPro(session.organization?.id ?? null),
    isDemoMode() || sells ? null : currentSubscription(session),
  ]);
  const failed = paymentFailed(sub);
  const canCheckout = Boolean(await realtorPriceId());
  const pagePath = list ? `/trusted/${list.handle}` : "";
  // One-service links only for services a client can actually see on the page.
  const services = servicesOf(visibleTrades(trades, pro));
  // A request for a trade that has since left the directory has no name to show.
  const intros = (await getMyTrustedIntros(session.userId, list)).filter((intro) =>
    trades.some((item) => item.organizationId === intro.organizationId),
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title={t.title}
        description={t.description}
      />

      {upgraded && pro && !failed && (
        <p className="flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50/60 p-4 text-sm font-medium">
          <Check className="size-4 text-teal-700" /> {t.upgraded}
        </p>
      )}
      {/* With a plan on record, `upgraded` may be an old address from their history. */}
      {(checkout === "paid" || (upgraded && !sub)) && !pro && !failed && <JustPaid />}

      {sub && failed && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="font-semibold">Realtor Pro</h2>
          <PaymentFailed sub={sub} name="Realtor Pro" />
        </section>
      )}

      {!ready ? (
        <EmptyState title={t.almostTitle} description={t.almostDescription} />
      ) : !list || trades.length === 0 ? (
        <EmptyState
          title={t.startTitle}
          description={t.startDescription}
        >
          <Link href="/directory" className={buttonVariants()}>
            {t.browse}
          </Link>
        </EmptyState>
      ) : (
        <>
          <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
            <h2 className="font-semibold">{t.yourPage}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {list.published ? t.published : t.hidden}
            </p>
            <div className="mt-4">
              <ShareLink url={`${BASE}${pagePath}`} path={pagePath} published={list.published} />
            </div>
            {list.published && (
              <Link href="/widgets?w=trusted" className="mt-3 inline-block text-sm font-medium text-teal-700 hover:underline">
                {t.widget}
              </Link>
            )}
            {list.published && services.length > 1 && (
              <div className="mt-6 border-t border-border pt-5">
                <h3 className="text-sm font-semibold">{t.oneService.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{t.oneService.body}</p>
                <div className="mt-3">
                  <ServiceLinks
                    services={services.map((s) => ({ name: tradeName(s.name, lang), url: `${BASE}${localizePath(`${pagePath}/${s.slug}`, lang)}` }))}
                  />
                </div>
              </div>
            )}
          </section>

          <section>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-semibold">{t.tradesHeading}</h2>
              <span className="text-sm text-muted-foreground">
                {pro ? plural(trades.length, t.countPro) : fmt(t.countFree, { n: trades.length, limit: FREE_LIMIT })}
              </span>
            </div>
            {trades.length > 1 && (
              <p className="mt-1 text-sm text-muted-foreground">{pro ? t.orderHint : fmt(t.orderHintFree, { limit: FREE_LIMIT })}</p>
            )}
            <TrustedTradeList
              freeLimit={pro ? undefined : FREE_LIMIT}
              items={trades.map((item) => ({
                organizationId: item.organizationId,
                name: item.vendor.name,
                slug: item.vendor.slug,
                detail: [item.vendor.categories.slice(0, 2).map((c) => tradeName(c, lang)).join(", "), item.vendor.city].filter(Boolean).join(" · "),
                note: item.note,
              }))}
            />
            <Link href="/directory" className="mt-3 inline-block text-sm font-medium text-teal-700 hover:underline">
              {t.addMore}
            </Link>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
            <h2 className="font-semibold">{t.intros.title}</h2>
            {intros.length === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">{t.intros.empty}</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {intros.map((intro) => (
                  <li key={intro.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
                    <span>
                      {fmt(t.intros.row, {
                        name: intro.name?.trim() || t.intros.someone,
                        trade: trades.find((item) => item.organizationId === intro.organizationId)?.vendor.name ?? "",
                      })}
                    </span>
                    <span className="text-muted-foreground">{formatDate(intro.createdAt, lang)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {ready && !pro && !failed && (
        <section className="rounded-2xl bg-indigo p-6 text-white sm:p-8">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-teal-300">Realtor Pro</p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-white!">{t.pro.title}</h2>
          <ul className="mt-4 space-y-2 text-sm text-indigo-100">
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-teal-300" /> {fmt(t.pro.unlimited, { limit: FREE_LIMIT })}</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-teal-300" /> {t.pro.contact}</li>
            <li className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-teal-300" /> {t.pro.notes}</li>
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            {canCheckout ? (
              <ActivateButton plan="realtor" variant="accent" label={fmt(t.pro.start, { price: PRICING.realtorAnnual })} />
            ) : (
              <a
                href={`mailto:${SITE.email}?subject=${encodeURIComponent("Realtor Pro")}&body=${encodeURIComponent(
                  fmt(t.pro.mailBody, { price: PRICING.realtorAnnual, page: list ? ` (pmrfp.com/trusted/${list.handle})` : "" }),
                )}`}
                className={buttonVariants({ variant: "accent", size: "lg" })}
              >
                {fmt(t.pro.get, { price: PRICING.realtorAnnual })}
              </a>
            )}
            <span className="text-sm text-indigo-100/70">{fmt(t.pro.terms, { currency: PRICING.currency })}</span>
          </div>
        </section>
      )}

      {sub?.stripe_customer_id && !failed && (pro ? (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="font-semibold">Realtor Pro</h2>
          <PlanDate sub={sub} name="Realtor Pro" />
          <ManageBillingButton className="mt-5" />
        </section>
      ) : (
        <ManageBillingButton label={getT("dash").billing.receipts} variant="link" className="px-0" />
      ))}

      {ready && list && (
        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <h2 className="font-semibold">{t.settings}</h2>
          <div className="mt-4">
            <TrustedPageForm
              pro={pro}
              defaults={{
                handle: list.handle,
                displayName: list.displayName,
                brokerage: list.brokerage ?? "",
                headline: list.headline ?? "",
                contactPhone: list.contactPhone ?? "",
                contactEmail: list.contactEmail ?? "",
                published: list.published,
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
