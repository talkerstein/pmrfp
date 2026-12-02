import type { Metadata } from "next";
import { setLangFrom } from "@/i18n/server";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { torontoDay } from "@/lib/sponsors/model";
import { branchesOf } from "@/lib/ads/advertiser";
import { requireMembership } from "@/lib/ads/auth";
import { availability } from "@/lib/ads/billing";
import { planPrice } from "@/lib/ads/config";
import { regionCode, regionCodes, regionName } from "@/lib/ads/geo";
import { inventoryKey, legacyOwners, nationalKey } from "@/lib/ads/inventory";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";
import { createCampaignAction } from "../../actions";
import { field, Notice, primaryBtn, quietBtn, Shell } from "../../ui";

export const metadata: Metadata = { title: "New campaign · Supplier ads · PMRFP", robots: { index: false, follow: false } };

const TRADES = [...new Set(PRODUCT_FAMILIES.flatMap((f) => f.trades))].sort();
const label = (t: string) => t.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

export default async function NewCampaign({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const sp = await searchParams;
  const { db, membership } = await requireMembership();
  const country = membership.country;
  const trade = TRADES.includes(sp.trade ?? "") ? (sp.trade as string) : "electrical";
  const region = sp.region === "*" ? "*" : regionCode(country, sp.region ?? "") ?? (country === "CA" ? "ON" : "NY");
  const legacy = legacyOwners(await getSponsorSnapshot(), torontoDay());
  const key = region === "*" ? nationalKey(country, trade) : inventoryKey(country, region, trade);
  const avail = await availability(db, key, legacy, membership.advertiserId);
  const branches = await branchesOf(db, membership.advertiserId);
  const availText = avail.state === "available" ? "Available" : avail.state === "legacy" ? "Taken by an existing sponsor" : avail.state === "held" ? (avail.mine ? "Held by you for checkout" : "Someone is checking out this slot right now") : avail.mine ? "Yours" : "Taken by another supplier";

  return (
    <Shell title="New campaign" sub="Pick the slot, write the ad, then submit it for review. You pay only after PMRFP approves it.">
      <Notice sp={sp} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4">
        <label className="text-sm font-medium">Trade<select name="trade" defaultValue={trade} className={field}>{TRADES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
        <label className="text-sm font-medium">Where
          <select name="region" defaultValue={region} className={field}>
            {regionCodes(country).map((c) => <option key={c} value={c}>{regionName(country, c)}</option>)}
            <option value="*">{regionName(country, "*")} (national fallback)</option>
          </select>
        </label>
        <button className={quietBtn}>Check availability</button>
        <p className={`ml-auto rounded-lg px-3 py-2 text-sm font-semibold ${avail.state === "available" ? "bg-teal-50 text-teal-900" : "bg-amber-50 text-amber-900"}`} data-availability={avail.state}>
          {label(trade)} · {regionName(country, region)}: {availText}
        </p>
      </form>
      {region === "*" && <p className="mb-4 text-sm text-muted-foreground">A national campaign only shows where no supplier owns the province for this trade.</p>}

      <form action={createCampaignAction} className="space-y-4 rounded-xl border border-border bg-card p-5">
        <input type="hidden" name="trade" value={trade} />
        <input type="hidden" name="region" value={region} />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium">Campaign name<input name="name" defaultValue={`${label(trade)} · ${regionName(country, region)}`} className={field} /></label>
          <label className="block text-sm font-medium">Plan
            <select name="plan" defaultValue="pilot_30d" className={field}>
              <option value="pilot_30d">Pilot: CAD {(planPrice("pilot_30d").amountMinor / 100).toFixed(0)}, 30 days, does not renew</option>
              <option value="monthly">Monthly: CAD {(planPrice("monthly").amountMinor / 100).toFixed(0)}/month until cancelled</option>
            </select>
          </label>
          <label className="block text-sm font-medium sm:col-span-2">Headline (up to 70 characters)<input name="headline" required maxLength={70} placeholder="Panels and breakers for Toronto contractors" className={field} /></label>
          <label className="block text-sm font-medium sm:col-span-2">Message (up to 180 characters)<textarea name="body" required maxLength={180} rows={2} placeholder="Same-day pickup at our Toronto branch. Send your takeoff and get project pricing." className={field} /></label>
          <label className="block text-sm font-medium">Main button
            <select name="ctaType" defaultValue="materials_quote" className={field}>
              <option value="materials_quote">Request project pricing (PMRFP form, recommended)</option>
              <option value="supplier_visit">Visit our website</option>
              <option value="trade_account">Open a trade account</option>
            </select>
          </label>
          <label className="block text-sm font-medium">Website link text (up to 28)<input name="ctaLabel" required maxLength={28} defaultValue="Visit website" className={field} /></label>
          <label className="block text-sm font-medium sm:col-span-2">Website link (must be on {membership.approvedDomain})<input name="destinationUrl" required placeholder={`https://${membership.approvedDomain ?? "example.com"}/contractors`} className={field} /></label>
          <label className="block text-sm font-medium">Ad language<select name="language" defaultValue={region === "QC" ? "fr" : "en"} className={field}><option value="en">English</option><option value="fr">French</option><option value="es">Spanish</option></select></label>
          <label className="block text-sm font-medium">Branch shown and receiving requests
            <select name="branchId" className={field}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}{b.city ? `, ${b.city}` : ""}</option>)}</select>
          </label>
        </div>
        <p className="text-xs text-muted-foreground">Ads must not look like tenders, claim PMRFP endorsement or promise results. French pages show French ads only.</p>
        <button className={primaryBtn} disabled={avail.state === "legacy" || (avail.state !== "available" && !("mine" in avail && avail.mine))}>Save draft</button>
      </form>
    </Shell>
  );
}
