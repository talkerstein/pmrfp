import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { AdCard } from "@/components/ads/ad-card";
import { requireAdsAdmin } from "@/lib/ads/auth";
import { campaignDetail, checkCreative, type CreativeInput } from "@/lib/ads/advertiser";
import { REVIEW_REASONS } from "@/lib/ads/admin";
import { regionName } from "@/lib/ads/geo";
import { previewAd } from "@/lib/ads/preview";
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
  const creative: CreativeInput | null = pending ? { headline: s(pending.headline), body: s(pending.body), ctaType: s(pending.cta_type) as "materials_quote", ctaLabel: s(pending.cta_label), destinationUrl: s(pending.destination_url), language: s(pending.language) as "en", branchId: (pending.branch_id as string) ?? null } : null;
  const problems = creative ? checkCreative(creative, s(c.display_name), (c.approved_domain as string) ?? null, s(c.region_code)) : [];
  const where = regionName(s(c.country) as "CA", s(c.region_code));
  const ad = pending ? previewAd({ campaignId: campaign, advertiserId: s(c.advertiser_id), creativeId: s(pending.id), supplierName: s(c.display_name), branchName: (pending.branch_name as string) ?? null, headline: s(pending.headline), body: s(pending.body), ctaType: s(pending.cta_type), ctaLabel: s(pending.cta_label), why: `${s(c.trade)} work in ${where}`, placement: "opportunity_detail_supplier" }) : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-semibold">Review: {s(c.display_name)}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{s(c.name)} · <span className="font-mono">{s(c.inventory_key)}</span> · approved domain {s(c.approved_domain)}</p>
      {sp.error && <p role="alert" className="mt-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{sp.error}</p>}
      {!pending ? <p className="mt-6 text-sm">No version is waiting for review.</p> : (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div>
            {ad && <AdCard ad={ad} text={getT("supplierAds").card} lang={getLang()} />}
            <dl className="mt-4 space-y-1 text-sm">
              <dt className="font-medium">Destination</dt><dd className="break-all font-mono text-xs">{s(pending.destination_url)}</dd>
              <dt className="font-medium">Language</dt><dd>{s(pending.language)}</dd>
              <dt className="font-medium">Version</dt><dd>v{s(pending.version)}</dd>
            </dl>
            <h2 className="mt-4 text-sm font-semibold">Automatic checks</h2>
            {problems.length === 0 ? <p className="text-sm text-teal-800">All checks pass.</p> : <ul className="list-disc pl-5 text-sm text-red-800">{problems.map((p) => <li key={p.message}>{p.message}</li>)}</ul>}
          </div>
          <div className="space-y-4">
            <form action={reviewAction} className="rounded-xl border border-border bg-card p-4">
              <input type="hidden" name="campaignId" value={campaign} />
              <input type="hidden" name="creativeId" value={s(pending.id)} />
              <input type="hidden" name="decision" value="approved" />
              <p className="text-sm">Approve this version. The supplier can then reserve and pay. The previously approved version (if any) stops serving.</p>
              <button disabled={problems.length > 0} className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
            </form>
            <form action={reviewAction} className="rounded-xl border border-border bg-card p-4">
              <input type="hidden" name="campaignId" value={campaign} />
              <input type="hidden" name="creativeId" value={s(pending.id)} />
              <input type="hidden" name="decision" value="changes_requested" />
              <fieldset className="space-y-1 text-sm">{REVIEW_REASONS.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="reasons" value={r} />{r.replace(/_/g, " ")}</label>)}</fieldset>
              <textarea name="note" rows={3} placeholder="Note to the supplier" className="mt-2 w-full rounded-lg border border-border px-2 py-1 text-sm" />
              <button className="mt-2 rounded-lg border border-border px-4 py-2 text-sm font-semibold">Request changes</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
