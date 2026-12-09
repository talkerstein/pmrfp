import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getT, setLangFrom, getLang } from "@/i18n/server";
import { AdCard } from "@/components/ads/ad-card";
import { FRAME_TITLE, PlacementFrame } from "@/components/ads/placement-frame";
import { branchesOf, campaignDetail, creativeFromRow } from "@/lib/ads/advertiser";
import { assetOf } from "@/lib/ads/assets";
import { requireMembership } from "@/lib/ads/auth";
import { reconcileCheckout } from "@/lib/ads/checkout";
import { adsDeliveryEnabled, adsEnvironment, paymentAdapter, planPrice, type AdPlan } from "@/lib/ads/config";
import { regionName } from "@/lib/ads/geo";
import { statusSummary, type BillingStatus, type ConfigStatus, type ReservationStatus } from "@/lib/ads/lifecycle";
import { formatRate, money } from "@/lib/ads/metrics";
import { P0_PLACEMENTS, PLACEMENTS } from "@/lib/ads/placements";
import { previewAd } from "@/lib/ads/preview";
import { campaignReport } from "@/lib/ads/report";
import { adMedia } from "@/lib/ads/serve";
import { dayIso } from "@/lib/ads/store";
import { cancelAction, newVersionAction, pauseAction, payAction, simulatePaymentAction, submitReviewAction } from "../../actions";
import { type ComposerAsset, CreativeComposer } from "../../composer";
import { Notice, primaryBtn, quietBtn, Shell, Stat, StatusGrid } from "../../ui";

export const metadata: Metadata = { title: "Campaign · Supplier ads · PMRFP", robots: { index: false, follow: false } };

type R = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ lang: string; id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const { id } = await params;
  const sp = await searchParams;
  const { db, membership } = await requireMembership();

  let reconcileNote: string | null = null;
  if (sp.checkout === "success" && sp.session_id) {
    try {
      const r = await reconcileCheckout(db, sp.session_id, membership.advertiserId);
      reconcileNote = r === "applied" || r === "already_applied" ? "Payment confirmed with Stripe (test mode). Your slot is reserved." : r === "late_payment_conflict" ? "Payment arrived after your hold expired and the slot was taken. PMRFP will refund you." : `Stripe says: ${r}`;
    } catch {
      reconcileNote = "We could not confirm the payment yet. Refresh in a minute; nothing was charged twice.";
    }
  }

  const d = await campaignDetail(db, membership.advertiserId, id);
  if (!d) notFound();
  const c = d.campaign as R;
  const creatives = d.creatives as R[];
  const approved = creatives.find((v) => v.id === c.approved_creative_version_id) ?? null;
  const latest = creatives[0] ?? null;
  const shown = approved ?? latest;
  const reservation = d.reservation as R | null;
  const periods = d.periods as R[];
  const lastPeriod = periods[0] ?? null;
  const env = adsEnvironment();
  const live = adsDeliveryEnabled();
  const activeRes = reservation && ["held", "reserved", "release_scheduled"].includes(str(reservation.status)) ? reservation : null;
  const st = statusSummary({
    configStatus: str(c.config_status) as ConfigStatus, hasApprovedCreative: !!approved, deliveryPaused: Number(c.delivery_paused) === 1, emergencyDisabled: Number(c.emergency_disabled) === 1,
    reservation: activeRes ? { status: str(activeRes.status) as ReservationStatus, holdExpiresAt: (activeRes.hold_expires_at as string) ?? null, paidThrough: (activeRes.paid_through as string) ?? null, releaseAt: (activeRes.release_at as string) ?? null } : null,
    billing: lastPeriod ? { status: str(lastPeriod.status) as BillingStatus, exception: (lastPeriod.exception as string) ?? null, cancelAtPeriodEnd: Number(lastPeriod.cancel_at_period_end) === 1, environment: str(lastPeriod.environment) as "test" } : null,
  }, new Date(), live);
  const plan = str(c.plan) as AdPlan;
  const price = planPrice(plan);
  const adapter = paymentAdapter();
  const country = str(c.country) as "CA";
  const where = regionName(country, str(c.region_code));
  const trade = str(c.trade).replace(/-/g, " ");
  const text = getT("supplierAds").card;
  const lang = getLang();
  const branches = await branchesOf(db, membership.advertiserId);
  const today = dayIso();
  const from = dayIso(-29);
  const report = await campaignReport(db, membership.advertiserId, id, env, { from, to: today });
  const canPay = !!approved && (!activeRes || str(activeRes.status) === "held");
  const testPeriod = sp.pay === "test" && sp.bp ? periods.find((p) => p.id === sp.bp && p.status === "awaiting_payment") : null;
  const asset = async (assetId: unknown): Promise<ComposerAsset | null> => {
    const a = assetId ? await assetOf(db, membership.advertiserId, String(assetId)) : null;
    return a ? { id: a.id, url: `/api/ads/assets/${a.id}`, width: a.width, height: a.height, dominant: a.dominant } : null;
  };
  const shownImage = shown ? await asset(shown.image_asset_id) : null;
  const edit = latest ? creativeFromRow(latest) : null;
  const [editImage, editLogo] = edit ? await Promise.all([asset(edit.imageAssetId), asset(edit.logoAssetId)]) : [null, null];

  return (
    <Shell wide title={str(c.name)} sub={<>{trade.charAt(0).toUpperCase() + trade.slice(1)} · {where} · {str(c.scope) === "national" ? "national fallback" : "exclusive in this province/state"} · <span className="font-mono text-xs">{str(c.inventory_key)}</span></>}>
      <Notice sp={sp} />
      {reconcileNote && <p role="status" className="mb-4 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm text-teal-900">{reconcileNote}</p>}
      <StatusGrid s={st} />
      {st.delivery.reasons.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Not delivering because: {st.delivery.reasons.join("; ")}.</p>}

      {testPeriod && (
        <form action={simulatePaymentAction} className="mt-4 rounded-xl border-2 border-dashed border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          <input type="hidden" name="campaignId" value={id} />
          <input type="hidden" name="billingPeriodId" value={str(testPeriod.id)} />
          <p className="font-semibold">TEST CHECKOUT (simulated, no money moves)</p>
          <p className="mt-1">Your slot is held for 35 minutes. {price.label}: {money(price.amountMinor, price.currency)}.</p>
          <button className={`${primaryBtn} mt-3`}>Simulate a successful test payment</button>
        </form>
      )}

      <section className="mt-6 flex flex-wrap gap-3">
        {latest && str(latest.review_status) === "draft" && (
          <form action={submitReviewAction}><input type="hidden" name="campaignId" value={id} /><button className={primaryBtn}>Submit for review</button></form>
        )}
        {canPay && !testPeriod && (
          <form action={payAction} className="flex items-center gap-3">
            <input type="hidden" name="campaignId" value={id} />
            <button className={primaryBtn} disabled={adapter === "unavailable"}>Reserve and pay {money(price.amountMinor, price.currency)}{price.renewal === "recurring" ? "/month" : ""}</button>
            <span className="text-xs text-muted-foreground">{adapter === "stripe_test" ? "Stripe TEST mode: use card 4242 4242 4242 4242." : adapter === "test_adapter" ? "Simulated TEST payment." : adapter === "unavailable" ? "Payments are not set up yet." : ""} Taxes are not calculated in this pilot.</span>
          </form>
        )}
        {activeRes && str(activeRes.status) !== "held" && (
          <form action={pauseAction}><input type="hidden" name="campaignId" value={id} /><input type="hidden" name="paused" value={Number(c.delivery_paused) === 1 ? "0" : "1"} /><button className={quietBtn}>{Number(c.delivery_paused) === 1 ? "Resume delivery" : "Pause delivery (keeps your slot and billing)"}</button></form>
        )}
        {lastPeriod && str(lastPeriod.renewal) === "recurring" && str(lastPeriod.provider) === "stripe" && str(lastPeriod.status) === "paid" && (
          <form action={cancelAction}><input type="hidden" name="campaignId" value={id} /><input type="hidden" name="cancel" value={Number(lastPeriod.cancel_at_period_end) === 1 ? "0" : "1"} /><button className={quietBtn}>{Number(lastPeriod.cancel_at_period_end) === 1 ? "Keep renewing" : "Cancel at period end"}</button></form>
        )}
      </section>

      {shown && (
        <section className="mt-10">
          <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-[#1B1D3A]">Previews {approved ? "(approved version)" : `(version ${str(shown.version)}, not yet approved)`}</h2>
          <p className="text-sm text-[#4B4F6B]">Your ad in each place it can appear, at the real width. Previews are never counted or billed.</p>
          <div className="mt-4 grid gap-5">
            {P0_PLACEMENTS.map((p) => {
              const ad = previewAd({
                campaignId: id, advertiserId: membership.advertiserId, creativeId: str(shown.id), supplierName: membership.displayName, branchName: (shown.branch_name as string) ?? null,
                headline: str(shown.headline), body: str(shown.body), ctaType: str(shown.cta_type), ctaLabel: str(shown.cta_label), why: `${trade} work in ${where}`, placement: p,
                media: adMedia(str(shown.id), { imageAssetId: (shown.image_asset_id as string) || null, imageAlt: (shown.image_alt as string) ?? null, imageDominant: shownImage?.dominant ?? null, logoAssetId: (shown.logo_asset_id as string) || null, destinationUrl: str(shown.destination_url) }),
              });
              return (
                <PlacementFrame key={p} placement={p}>
                  {ad ? <AdCard ad={ad} text={text} lang={lang} /> : <p className="text-sm text-[#4B4F6B]">Previews of the {FRAME_TITLE[p].title.toLowerCase()} need the ads signing secret.</p>}
                </PlacementFrame>
              );
            })}
          </div>
        </section>
      )}

      {report && (
        <section className="mt-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-semibold">Results, last 30 days {env === "test" && <span className="ml-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">TEST DATA</span>}</h2>
            <a href={`/api/ads/reports/${id}?from=${from}&to=${today}`} className="text-sm font-semibold text-teal-700">Download CSV</a>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <Stat label="Served" value={report.served} note="Pages where your ad was chosen" />
            <Stat label="Viewable" value={report.viewable} note={`${formatRate(report.viewableRate)} of measurable (${report.measurable})`} />
            <Stat label="Valid clicks" value={report.clicks} note={`${formatRate(report.clickRate)} of rendered ads`} />
            <Stat label="Pricing requests" value={report.inquiries} note={`${report.qualified} qualified or better`} />
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Stat label="Supplier-reported sales" value={report.salesReported} note={report.salesValueMinor === null ? "Value not reported" : money(report.salesValueMinor, report.salesCurrency ?? "CAD")} />
            <Stat label="Filtered traffic" value={report.invalidEvents} note="Bots, expired or repeated events (not counted)" />
            <Stat label="30-day forecast" value={report.forecast.available ? `${Math.round(report.forecast.low)}–${Math.round(report.forecast.high)} served` : report.forecast.note} note="Needs 14+ days of delivery" />
          </div>
          {[["By placement", report.byPlacement], ["By province/state", report.byRegion]].map(([title, rows]) => (
            <div key={title as string} className="mt-4 overflow-x-auto">
              <h3 className="text-sm font-semibold">{title as string}</h3>
              {(rows as typeof report.byPlacement).length === 0 ? <p className="text-sm text-muted-foreground">No delivery yet.</p> : (
                <table className="mt-1 w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="py-1">Where</th><th>Served</th><th>Viewable</th><th>Clicks</th><th>Requests</th></tr></thead>
                  <tbody>{(rows as typeof report.byPlacement).map((r) => r.suppressed
                    ? <tr key={r.label} className="border-t border-border"><td className="py-1">{PLACEMENTS[r.label as keyof typeof PLACEMENTS]?.label ?? r.label}</td><td colSpan={4} className="text-muted-foreground">{r.note}</td></tr>
                    : <tr key={r.label} className="border-t border-border"><td className="py-1">{PLACEMENTS[r.label as keyof typeof PLACEMENTS]?.label ?? r.label}</td><td>{r.served}</td><td>{r.viewable}</td><td>{r.clicks}</td><td>{r.inquiries}</td></tr>)}</tbody></table>
              )}
            </div>
          ))}
        </section>
      )}

      {edit && (
        <section className="mt-12">
          <h2 className="font-heading text-lg font-semibold tracking-[-0.01em] text-[#1B1D3A]">Change the ad</h2>
          <p className="mb-5 text-sm text-[#4B4F6B]">Any change creates a new version that PMRFP reviews. Your approved version keeps running meanwhile.</p>
          <CreativeComposer
            action={newVersionAction}
            hidden={{ campaignId: id }}
            supplierName={membership.displayName}
            approvedDomain={membership.approvedDomain}
            branches={branches}
            initial={{
              headline: edit.headline, body: edit.body, ctaType: edit.ctaType, ctaLabel: edit.ctaLabel, destinationUrl: edit.destinationUrl, language: edit.language, branchId: edit.branchId,
              image: editImage, focalX: edit.imageFocalX, focalY: edit.imageFocalY, fit: edit.imageFit, alt: edit.imageAlt ?? "", logo: editLogo, trackingMode: edit.trackingMode, linkTags: edit.linkTags,
            }}
            why={`${trade} work in ${where}`}
            region={str(c.region_code) === "*" ? (country === "CA" ? "ON" : "NY") : str(c.region_code)}
            trade={str(c.trade)}
            cardText={text}
            lang={lang}
            submitLabel="Save new version"
            submitNote="A saved version waits for your “Submit for review”. Ads must not look like tenders, claim PMRFP endorsement or promise results."
          />
        </section>
      )}

      <section className="mt-8 grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="font-semibold">Versions and review notes</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {creatives.map((v) => <li key={str(v.id)} className="rounded-lg border border-border bg-card px-3 py-2"><b>v{str(v.version)}</b> · {str(v.review_status).replace(/_/g, " ")} · {str(v.created_at).slice(0, 10)}<br /><span className="text-muted-foreground">{str(v.headline)}</span></li>)}
            {(d.reviews as R[]).map((r) => <li key={str(r.id)} className="rounded-lg border border-border px-3 py-2 text-muted-foreground">Review {str(r.created_at).slice(0, 10)}: {str(r.decision).replace(/_/g, " ")}{r.note ? ` — ${str(r.note)}` : ""}</li>)}
          </ul>
        </div>
        <div>
          <h2 className="font-semibold">Billing</h2>
          {periods.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Nothing billed.</p> : (
            <ul className="mt-2 space-y-2 text-sm">{periods.map((p) => (
              <li key={str(p.id)} className="rounded-lg border border-border bg-card px-3 py-2">
                {money(Number(p.amount_minor), str(p.currency))} · {str(p.status).replace(/_/g, " ")}{p.environment === "test" ? " · TEST" : ""}{p.provider === "test_adapter" ? " (simulated)" : ""}
                <br /><span className="text-muted-foreground">{p.service_start ? `${str(p.service_start).slice(0, 10)} → ${str(p.service_end).slice(0, 10)}` : `created ${str(p.created_at).slice(0, 10)}`}{p.exception ? ` · ${str(p.exception).replace(/_/g, " ")}` : ""}</span>
              </li>
            ))}</ul>
          )}
        </div>
      </section>
    </Shell>
  );
}
