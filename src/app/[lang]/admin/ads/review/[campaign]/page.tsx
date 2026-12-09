import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { AdCard } from "@/components/ads/ad-card";
import { PlacementFrame } from "@/components/ads/placement-frame";
import { requireAdsAdmin } from "@/lib/ads/auth";
import { campaignDetail, checkCreative, creativeFromRow } from "@/lib/ads/advertiser";
import { REVIEW_REASONS } from "@/lib/ads/admin";
import { assetOf } from "@/lib/ads/assets";
import { trackedUrl } from "@/lib/ads/destination";
import { regionName } from "@/lib/ads/geo";
import { P0_PLACEMENTS } from "@/lib/ads/placements";
import { previewAd } from "@/lib/ads/preview";
import { adMedia } from "@/lib/ads/serve";
import { reviewAction } from "../../actions";

export const metadata: Metadata = { title: "Review ad · Admin · PMRFP" };

type R = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function ReviewPage({ params, searchParams }: { params: Promise<{ lang: string; campaign: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const { campaign } = await params;
  const sp = await searchParams;
  const { db } = await requireAdsAdmin();
  const d = await campaignDetail(db, null, campaign);
  if (!d) notFound();
  const c = d.campaign as R;
  const pending = (d.creatives as R[]).find((v) => v.review_status === "pending_review");
  const creative = pending ? creativeFromRow(pending) : null;
  const problems = creative ? checkCreative(creative, s(c.display_name), (c.approved_domain as string) ?? null, s(c.region_code)) : [];
  const where = regionName(s(c.country) as "CA", s(c.region_code));
  const image = creative?.imageAssetId ? await assetOf(db, s(c.advertiser_id), creative.imageAssetId) : null;
  const media = pending && creative ? adMedia(s(pending.id), { ...creative, imageDominant: image?.dominant ?? null }) : undefined;
  let landing: string | null = null;
  if (creative) {
    try {
      landing = trackedUrl(creative.destinationUrl, {
        campaignId: campaign, placement: "opportunity_detail_supplier", medium: "display", mode: creative.trackingMode, tags: creative.linkTags,
        macros: { region: s(c.region_code), trade: s(c.trade), lang: creative.language, click_id: "example-click-id" },
      });
    } catch {
      landing = null;
    }
  }
  const text = getT("supplierAds").card;
  const lang = getLang();

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="font-heading text-2xl font-semibold tracking-[-0.02em] text-[#1B1D3A]">Review: {s(c.display_name)}</h1>
      <p className="mt-1 text-sm text-[#4B4F6B]">{s(c.name)} · <span className="font-mono text-xs">{s(c.inventory_key)}</span> · approved domain {s(c.approved_domain)}</p>
      {sp.error && <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{sp.error}</p>}
      {!pending || !creative ? <p className="mt-6 text-sm">No version is waiting for review.</p> : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex flex-col gap-5">
            {P0_PLACEMENTS.map((p) => {
              const ad = previewAd({
                campaignId: campaign, advertiserId: s(c.advertiser_id), creativeId: s(pending.id), supplierName: s(c.display_name), branchName: (pending.branch_name as string) ?? null,
                headline: creative.headline, body: creative.body, ctaType: creative.ctaType, ctaLabel: creative.ctaLabel, why: `${s(c.trade)} work in ${where}`, placement: p, media,
              });
              return <PlacementFrame key={p} placement={p}>{ad && <AdCard ad={ad} text={text} lang={lang} />}</PlacementFrame>;
            })}
          </div>
          <div className="flex flex-col gap-4 lg:sticky lg:top-6">
            <section className="rounded-[20px] border border-[#E3E4EE] bg-white p-5">
              <h2 className="font-heading text-sm font-semibold text-[#1B1D3A]">Automatic checks</h2>
              {problems.length === 0 ? <p className="mt-1 text-sm text-teal-800">All checks pass.</p> : <ul className="mt-1 list-disc pl-5 text-sm text-red-800">{problems.map((p) => <li key={p.message}>{p.message}</li>)}</ul>}
              <dl className="mt-4 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                <dt className="text-[#4B4F6B]">Version</dt><dd>v{s(pending.version)} · {creative.language}</dd>
                <dt className="text-[#4B4F6B]">Link</dt><dd className="break-all font-mono text-xs">{creative.destinationUrl}</dd>
                <dt className="text-[#4B4F6B]">Tracking</dt><dd>{creative.trackingMode === "own" ? "Supplier's own tags only" : "PMRFP utm_ tags"}</dd>
                <dt className="text-[#4B4F6B]">Tags</dt>
                <dd>{creative.linkTags.length === 0 ? "None" : <ul className="space-y-0.5 font-mono text-xs">{creative.linkTags.map(([k, v]) => <li key={k} className="break-all">{k}={v}</li>)}</ul>}</dd>
                <dt className="text-[#4B4F6B]">Picture</dt>
                <dd>{image ? `${image.width} × ${image.height}, ${creative.imageFit === "contain" ? "whole picture" : `cropped around ${creative.imageFocalX}% / ${creative.imageFocalY}%`}` : "None"}{creative.imageAlt ? <span className="block text-xs text-[#4B4F6B]">Alt: {creative.imageAlt}</span> : null}</dd>
              </dl>
              {landing && (
                <div className="mt-4 rounded-xl bg-[#F5F5FA] p-3">
                  <p className="text-xs font-semibold text-[#1B1D3A]">A click lands on (sample values)</p>
                  <p className="mt-1 break-all font-mono text-[11px] text-[#4B4F6B]">{landing}</p>
                </div>
              )}
              <p className="mt-3 text-xs text-[#4B4F6B]">Check the picture for text that looks like a tender, PMRFP branding, or claims the words do not make.</p>
            </section>
            <form action={reviewAction} className="rounded-[20px] border border-[#E3E4EE] bg-white p-5">
              <input type="hidden" name="campaignId" value={campaign} />
              <input type="hidden" name="creativeId" value={s(pending.id)} />
              <input type="hidden" name="decision" value="approved" />
              <p className="text-sm">Approve this version. The supplier can then reserve and pay. The previously approved version (if any) stops serving.</p>
              <button disabled={problems.length > 0} className="mt-3 rounded-full bg-[#282B59] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#1B1D3A] disabled:opacity-50">Approve</button>
            </form>
            <form action={reviewAction} className="rounded-[20px] border border-[#E3E4EE] bg-white p-5">
              <input type="hidden" name="campaignId" value={campaign} />
              <input type="hidden" name="creativeId" value={s(pending.id)} />
              <input type="hidden" name="decision" value="changes_requested" />
              <fieldset className="space-y-1 text-sm">{REVIEW_REASONS.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="reasons" value={r} />{r.replace(/_/g, " ")}</label>)}</fieldset>
              <textarea name="note" rows={3} placeholder="Note to the supplier" className="mt-2 w-full rounded-xl border border-[#D5D7E6] px-3 py-2 text-sm" />
              <button className="mt-2 rounded-full border border-[#D5D7E6] px-4 py-2 text-sm font-semibold text-[#282B59] hover:border-[#282B59]">Request changes</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
