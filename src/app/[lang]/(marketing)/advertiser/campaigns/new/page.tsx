import type { Metadata } from "next";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { torontoDay } from "@/lib/sponsors/model";
import { branchesOf } from "@/lib/ads/advertiser";
import { requireMembership } from "@/lib/ads/auth";
import { availability } from "@/lib/ads/billing";
import { planPrice } from "@/lib/ads/config";
import { regionCode, regionCodes, regionName } from "@/lib/ads/geo";
import { inventoryKey, legacyOwners, nationalKey } from "@/lib/ads/inventory";
import { PRODUCT_FAMILIES } from "@/lib/ads/taxonomy";
import { cn } from "@/lib/utils";
import { createCampaignAction } from "../../actions";
import { CreativeComposer } from "../../composer";
import { label as labelCls, section, sectionTitle } from "../../styles";
import { field, Notice, quietBtn, Shell } from "../../ui";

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
  const open = avail.state === "available" || (avail.state !== "legacy" && "mine" in avail && !!avail.mine);
  const where = regionName(country, region);

  return (
    <Shell wide title="New campaign" sub="Pick the slot, write the ad and watch it take shape. You submit it for review, and pay only after PMRFP approves it.">
      <Notice sp={sp} />
      <form method="get" className={cn(section, "mb-8 flex flex-wrap items-end gap-3")}>
        <label className={cn(labelCls, "min-w-[12rem] flex-1")}>Trade<select name="trade" defaultValue={trade} className={field}>{TRADES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select></label>
        <label className={cn(labelCls, "min-w-[12rem] flex-1")}>Where
          <select name="region" defaultValue={region} className={field}>
            {regionCodes(country).map((c) => <option key={c} value={c}>{regionName(country, c)}</option>)}
            <option value="*">{regionName(country, "*")} (national fallback)</option>
          </select>
        </label>
        <button className={quietBtn}>Check availability</button>
        <p className={cn("basis-full rounded-xl px-3.5 py-2.5 text-sm font-semibold", open ? "bg-[#DDFBF0] text-[#1B1D3A]" : "bg-amber-50 text-amber-900")} data-availability={avail.state}>
          {label(trade)} · {where}: {availText}
          {region === "*" && <span className="block text-xs font-normal">A national campaign only shows where no supplier owns the province for this trade.</span>}
        </p>
      </form>

      <CreativeComposer
        action={createCampaignAction}
        hidden={{ trade, region }}
        supplierName={membership.displayName}
        approvedDomain={membership.approvedDomain}
        branches={branches}
        initial={{
          headline: "", body: "", ctaType: "materials_quote", ctaLabel: "Visit website", destinationUrl: "", language: region === "QC" ? "fr" : "en", branchId: branches[0]?.id ?? null,
          image: null, focalX: 50, focalY: 50, fit: "cover", alt: "", logo: null, trackingMode: "pmrfp", linkTags: [],
        }}
        why={`${label(trade)} work in ${where}`}
        region={region === "*" ? (country === "CA" ? "ON" : "NY") : region}
        trade={trade}
        cardText={getT("supplierAds").card}
        lang={getLang()}
        submitLabel="Save draft"
        disabled={!open}
      >
        <fieldset className={section}>
          <legend className="sr-only">Campaign</legend>
          <h2 className={sectionTitle}>Campaign</h2>
          <div className="mt-4 grid gap-4">
            <label className={labelCls}>Campaign name<input name="name" defaultValue={`${label(trade)} · ${where}`} className={field} /></label>
            <label className={labelCls}>Plan
              <select name="plan" defaultValue="pilot_30d" className={field}>
                <option value="pilot_30d">Pilot: CAD {(planPrice("pilot_30d").amountMinor / 100).toFixed(0)}, 30 days, does not renew</option>
                <option value="monthly">Monthly: CAD {(planPrice("monthly").amountMinor / 100).toFixed(0)}/month until cancelled</option>
              </select>
            </label>
          </div>
        </fieldset>
      </CreativeComposer>
    </Shell>
  );
}
