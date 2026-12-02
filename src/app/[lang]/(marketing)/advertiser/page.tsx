import type { Metadata } from "next";
import Link from "@/i18n/link";
import { setLangFrom } from "@/i18n/server";
import { listCampaigns } from "@/lib/ads/advertiser";
import { requireAdvertiserArea } from "@/lib/ads/auth";
import { adsDeliveryEnabled, adsEnvironment, PLAN_DEFAULTS, planPrice } from "@/lib/ads/config";
import { regionCodes, regionName } from "@/lib/ads/geo";
import { statusSummary, type BillingStatus, type ConfigStatus, type ReservationStatus } from "@/lib/ads/lifecycle";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";
import { setupAction } from "./actions";
import { field, Notice, primaryBtn, Shell } from "./ui";

export const metadata: Metadata = { title: "Supplier ads · PMRFP", robots: { index: false, follow: false } };

export default async function AdvertiserHome({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const sp = await searchParams;
  const { session, db, membership } = await requireAdvertiserArea();
  const live = adsDeliveryEnabled();
  const test = adsEnvironment() === "test";
  const banner = (
    <div className="mb-4 space-y-2 text-sm">
      {!live && <p className="rounded-lg border border-border bg-secondary px-3 py-2">Ads are not showing on PMRFP yet. You can set up, get approved and run a test checkout; nothing is delivered until PMRFP launches ads.</p>}
      {test && <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">TEST mode: payments use Stripe test mode or a simulated payment. No real card is charged.</p>}
    </div>
  );

  if (!membership) {
    const org = session.organization;
    const country = org?.country === "United States" ? "US" : "CA";
    return (
      <Shell title="Sponsor your trade in your province" sub="One supplier per trade per province or state. Your ad appears on matching public opportunity pages and trade pages, and contractors can send you pricing requests.">
        <Notice sp={sp} />
        {banner}
        <ul className="mb-6 grid gap-3 text-sm sm:grid-cols-3">
          <li className="rounded-xl border border-border bg-card p-3"><b>Exclusive.</b> One supplier owns each trade in each province. A national sponsor only fills provinces nobody owns.</li>
          <li className="rounded-xl border border-border bg-card p-3"><b>Reviewed.</b> PMRFP approves every ad before you pay. Ads never look like tenders.</li>
          <li className="rounded-xl border border-border bg-card p-3"><b>Pilot pricing being tested:</b> {PLAN_DEFAULTS.pilot_30d.currency} {(planPrice("pilot_30d").amountMinor / 100).toFixed(0)} for 30 days (no renewal) or {(planPrice("monthly").amountMinor / 100).toFixed(0)}/month.</li>
        </ul>
        <form action={setupAction} className="space-y-4 rounded-xl border border-border bg-card p-5">
          <h2 className="font-semibold">Set up your supplier account</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">Company name<input name="displayName" required defaultValue={org?.name ?? ""} className={field} /></label>
            <label className="block text-sm font-medium">Website domain (ads may only link here)<input name="approvedDomain" required placeholder="example-supply.ca" defaultValue={(org?.website ?? "").replace(/^https?:\/\//, "").replace(/\/.*$/, "")} className={field} /></label>
            <label className="block text-sm font-medium">Country<select name="country" defaultValue={country} className={field}><option value="CA">Canada</option><option value="US">United States</option></select></label>
            <label className="block text-sm font-medium">Branch name<input name="branchName" placeholder="Toronto branch" className={field} /></label>
            <label className="block text-sm font-medium">Branch province or state
              <select name="branchRegion" required defaultValue="ON" className={field}>
                <optgroup label="Canada">{regionCodes("CA").map((c) => <option key={c} value={c}>{regionName("CA", c)}</option>)}</optgroup>
                <optgroup label="United States">{regionCodes("US").map((c) => <option key={`us-${c}`} value={c}>{regionName("US", c)}</option>)}</optgroup>
              </select>
            </label>
            <label className="block text-sm font-medium">Branch city<input name="branchCity" defaultValue={org?.city ?? ""} className={field} /></label>
            <label className="block text-sm font-medium sm:col-span-2">Cities you serve (comma separated; leave empty for the whole province)<input name="markets" placeholder="Toronto, Mississauga, Brampton" className={field} /></label>
            <label className="block text-sm font-medium">Email for pricing requests<input name="inquiryEmail" type="email" required className={field} /></label>
            <label className="block text-sm font-medium">Public phone (optional)<input name="publicPhone" className={field} /></label>
          </div>
          <div className="flex gap-6 text-sm"><label className="flex items-center gap-2"><input type="checkbox" name="delivery" defaultChecked /> We deliver</label><label className="flex items-center gap-2"><input type="checkbox" name="pickup" /> Pickup counter</label></div>
          <fieldset>
            <legend className="text-sm font-medium">What you supply (used to match ads to the work described on each page)</legend>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              {PRODUCT_FAMILIES.map((f) => <label key={f.id} className="flex items-center gap-2"><input type="checkbox" name="families" value={f.id} />{f.label}</label>)}
            </div>
          </fieldset>
          <button className={primaryBtn}>Create supplier account</button>
        </form>
      </Shell>
    );
  }

  const rows = await listCampaigns(db, membership.advertiserId);
  return (
    <Shell title={membership.displayName} sub={<>Approved website: {membership.approvedDomain ?? "—"} · Your role: {membership.role}</>}>
      <Notice sp={sp} />
      {banner}
      <div className="mb-4 flex gap-3"><Link href="/advertiser/campaigns/new" className={primaryBtn}>New campaign</Link></div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-border bg-card p-5 text-sm">No campaigns yet. Pick a trade and province to check availability.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary text-xs uppercase text-muted-foreground"><tr><th className="px-3 py-2">Campaign</th><th className="px-3 py-2">Slot</th><th className="px-3 py-2">Review</th><th className="px-3 py-2">Payment</th><th className="px-3 py-2">Delivery</th><th className="px-3 py-2">Requests</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const st = statusSummary({
                  configStatus: r.config_status as ConfigStatus, hasApprovedCreative: !!r.approved_creative_version_id, deliveryPaused: Number(r.delivery_paused) === 1, emergencyDisabled: Number(r.emergency_disabled) === 1,
                  reservation: r.reservation_status ? { status: r.reservation_status as ReservationStatus, holdExpiresAt: (r.hold_expires_at as string) ?? null, paidThrough: (r.paid_through as string) ?? null, releaseAt: (r.release_at as string) ?? null } : null,
                  billing: r.billing_status ? { status: r.billing_status as BillingStatus, exception: null, cancelAtPeriodEnd: false, environment: adsEnvironment() } : null,
                }, new Date(), live);
                return (
                  <tr key={String(r.id)} className="border-t border-border">
                    <td className="px-3 py-2"><Link href={`/advertiser/campaigns/${r.id}`} className="font-medium text-teal-700">{String(r.name)}</Link></td>
                    <td className="px-3 py-2 font-mono text-xs">{String(r.inventory_key).replace(":exclusive_supplier", "")}</td>
                    <td className="px-3 py-2">{st.review.label}</td>
                    <td className="px-3 py-2">{st.payment.label}</td>
                    <td className="px-3 py-2">{st.delivery.label}</td>
                    <td className="px-3 py-2">{Number(r.inquiries)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Shell>
  );
}
