import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLang, setLangFrom } from "@/i18n/server";
import { AdSlot } from "@/components/ads/ad-slot";
import { isProduction } from "@/lib/ads/config";
import { listContext, opportunityContext, tradeRegionContext } from "@/lib/ads/context";
import { isPlacementId, P0_PLACEMENTS, PLACEMENTS, type PlacementId } from "@/lib/ads/placements";
import { dayIso } from "@/lib/ads/store";

export const metadata: Metadata = { title: "Ad sandbox · PMRFP", robots: { index: false, follow: false } };

/**
 * Local and staging only (404 in production). Renders the real <AdSlot> with a
 * made-up PUBLIC Toronto electrical context, because demo data has no open
 * listings to host the P0 placements. Same serving, events, click and inquiry
 * path as the real pages; only the host page is synthetic.
 */
export default async function AdSandbox({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  if (isProduction()) notFound();
  await setLangFrom(params);
  const lang = getLang();
  const sp = await searchParams;
  const placement: PlacementId = sp.placement && isPlacementId(sp.placement) ? sp.placement : "opportunity_detail_supplier";
  const listing = {
    slug: "sandbox-toronto-panel-replacement", title: "Electrical panel and breaker replacement (sample)",
    summary: "Replace the main electrical panel, breakers and distribution in a 12-storey condominium.", categories: ["Electrical"],
    province: "Ontario", city: "Toronto", deadline: dayIso(20), status: "open" as const,
  };
  const context =
    placement === "opportunity_list_inline"
      ? listContext({ trade: "electrical", country: "CA", province: "Ontario", organicCount: 12, subject: "list:electrical:ontario:1" }, { lang })
      : placement === "trade_region_sponsor"
        ? tradeRegionContext({ trade: "electrical", country: "CA", province: "Ontario", city: "Toronto", subject: "trade:electrical:toronto" }, { lang })
        : opportunityContext(listing, { country: "CA", lang });
  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Local sandbox (not available in production). The page around the ad is sample text; the ad itself is served, measured and clicked exactly as on a real page.
      </p>
      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Placement">
        {P0_PLACEMENTS.map((p) => (
          <a key={p} href={`?placement=${p}`} className={`rounded-full border px-3 py-1 ${p === placement ? "border-teal-700 bg-teal-50 font-semibold" : "border-border"}`}>{PLACEMENTS[p].label}</a>
        ))}
      </nav>
      <h1 className="mt-6 text-2xl font-semibold">{listing.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Toronto, Ontario · Electrical · closes {listing.deadline}</p>
      <p className="mt-4">{listing.summary}</p>
      <AdSlot
        className="mt-6"
        placement={placement}
        context={context}
        fallback={<p className="mt-6 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">No supplier ad here: the page shows its existing sponsor slot (or nothing).</p>}
      />
      {Array.from({ length: 6 }, (_, i) => (
        <p key={i} className="mt-6 text-sm text-muted-foreground">Sample page text so the ad can be scrolled in and out of view. Paragraph {i + 1}.</p>
      ))}
    </div>
  );
}
