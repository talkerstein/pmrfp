import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarClock, FileText, Lock, MapPin } from "lucide-react";
import { getLang, setLangFrom } from "@/i18n/server";
import { AdSlot } from "@/components/ads/ad-slot";
import { adsStagingFixture, isProduction } from "@/lib/ads/config";
import { listContext, opportunityContext, tradeRegionContext } from "@/lib/ads/context";
import { isPlacementId, P0_PLACEMENTS, PLACEMENTS, type PlacementId } from "@/lib/ads/placements";
import { dayIso } from "@/lib/ads/store";
import { cn } from "@/lib/utils";

// The isolation guard depends on runtime settings on the VPS.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Ad sandbox · PMRFP", robots: { index: false, follow: false } };

/**
 * Local and staging only (404 in production). Renders the real <AdSlot> inside
 * a made-up PUBLIC page (no real listing, company or person), because demo
 * data has no open listings to host the placements. Same serving, events,
 * click and inquiry path as the real pages; only the host page is synthetic.
 */
const SAMPLE_ROWS = [
  ["Sample condominium corporation", "Parking garage lighting retrofit to LED", "Mississauga, ON", 9],
  ["Sample housing co-operative", "Fire alarm panel replacement and verification", "Toronto, ON", 14],
  ["Sample property management firm", "EV charger rough-in for 40 parking stalls", "Oakville, ON", 21],
  ["Sample school board", "Gymnasium lighting and controls upgrade", "Hamilton, ON", 6],
  ["Sample retail landlord", "Rooftop unit disconnects and receptacles", "Vaughan, ON", 17],
  ["Sample non-profit housing provider", "Suite panel upgrades, building B", "Toronto, ON", 25],
  ["Sample industrial landlord", "Service entrance and switchgear assessment", "Brampton, ON", 30],
] as const;

const SAMPLE_TRADES = [
  ["Sample Electric Co.", "Commercial and multi-residential", "4.8 · 31 reviews"],
  ["Sample Power Services", "Service upgrades, EV chargers", "4.6 · 18 reviews"],
  ["Sample Lighting Contractors", "LED retrofits, controls", "4.9 · 12 reviews"],
] as const;

export default async function AdSandbox({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  if (isProduction() && !adsStagingFixture()) notFound();
  await setLangFrom(params);
  const lang = getLang();
  const sp = await searchParams;
  const placement: PlacementId = sp.placement && isPlacementId(sp.placement) ? sp.placement : "opportunity_detail_supplier";
  const listing = {
    slug: "sandbox-toronto-panel-replacement", title: "Main electrical panel and breaker replacement",
    summary: "Replace the main electrical panel, breakers and suite distribution in a 12-storey condominium.", categories: ["Electrical"],
    province: "Ontario", city: "Toronto", deadline: dayIso(20), status: "open" as const,
  };
  const context =
    placement === "opportunity_list_inline"
      ? listContext({ trade: "electrical", country: "CA", province: "Ontario", organicCount: 12, subject: "list:electrical:ontario:1" }, { lang })
      : placement === "trade_region_sponsor"
        ? tradeRegionContext({ trade: "electrical", country: "CA", province: "Ontario", city: "Toronto", subject: "trade:electrical:toronto" }, { lang })
        : opportunityContext(listing, { country: "CA", lang });
  const empty = <p className="rounded-[20px] border border-dashed border-[#D5D7E6] p-5 text-sm text-[#4B4F6B]">No supplier ad here: the page shows its existing sponsor slot (or nothing).</p>;
  const slot = (className: string) => <AdSlot className={className} placement={placement} context={context} fallback={empty} />;

  return (
    <div className="min-h-dvh bg-[#F5F5FA] text-[#1B1D3A]">
      <div className="border-b border-amber-200 bg-amber-50">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <p className="text-sm text-amber-900">
            <b>Ad sandbox.</b> The page around the ad is a made-up sample. The ad is served, measured and clicked exactly as on a real page.
          </p>
          <nav className="inline-flex rounded-full border border-amber-200 bg-white p-1" aria-label="Placement">
            {P0_PLACEMENTS.map((p) => (
              <a key={p} href={`?placement=${p}`} aria-current={p === placement ? "page" : undefined} className={cn("rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", p === placement ? "bg-[#282B59] text-white" : "text-[#4B4F6B] hover:text-[#1B1D3A]")}>
                {PLACEMENTS[p].label}
              </a>
            ))}
          </nav>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-4 py-10">
        {placement === "opportunity_detail_supplier" && (
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <article className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#4B4F6B]">Opportunities · Electrical · Ontario</p>
              <h1 className="mt-2 text-balance font-heading text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">{listing.title}</h1>
              <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-[#DDFBF0] px-3 py-1">Open</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 ring-1 ring-[#E3E4EE]"><MapPin className="size-3.5" aria-hidden /> Toronto, ON</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 ring-1 ring-[#E3E4EE]"><CalendarClock className="size-3.5" aria-hidden /> Closes {listing.deadline}</span>
              </div>
              <section className="mt-8 rounded-[20px] border border-[#E3E4EE] bg-white p-6">
                <h2 className="font-heading text-lg font-semibold">Scope of work</h2>
                <p className="mt-2 max-w-[65ch] text-pretty text-[15px] leading-relaxed text-[#4B4F6B]">{listing.summary} Work is phased floor by floor so residents keep power overnight.</p>
                <ul className="mt-4 max-w-[65ch] list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-[#4B4F6B]">
                  <li>Remove and dispose of the existing 1200 A main distribution and 12 floor panels.</li>
                  <li>Supply and install new panels, breakers and feeders to the engineer&apos;s drawings.</li>
                  <li>Coordinate the utility disconnect and ESA inspection; provide as-built drawings.</li>
                  <li>Site walk on request; questions through PMRFP until five days before closing.</li>
                </ul>
              </section>
              {slot("mt-8")}
              <section className="mt-8 rounded-[20px] border border-[#E3E4EE] bg-white p-6">
                <h2 className="font-heading text-lg font-semibold">Documents</h2>
                <ul className="mt-3 divide-y divide-[#E3E4EE] text-sm">
                  {["Specification, electrical (sample)", "Single-line diagram (sample)", "Site photos (sample)"].map((d) => (
                    <li key={d} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="inline-flex items-center gap-2"><FileText className="size-4 text-[#4B4F6B]" aria-hidden />{d}</span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#4B4F6B]"><Lock className="size-3.5" aria-hidden /> Members</span>
                    </li>
                  ))}
                </ul>
              </section>
            </article>
            <aside className="rounded-[20px] border border-[#E3E4EE] bg-white p-6 lg:sticky lg:top-6">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#4B4F6B]">Posted by</p>
              <p className="mt-1 font-heading font-semibold">Sample condominium corporation</p>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-3"><dt className="text-[#4B4F6B]">Closes</dt><dd className="font-semibold">{listing.deadline}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[#4B4F6B]">Site walk</dt><dd className="font-semibold">On request</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-[#4B4F6B]">Trade</dt><dd className="font-semibold">Electrical</dd></div>
              </dl>
              <span className="mt-5 flex justify-center rounded-full bg-[#EEEEF8] px-5 py-2.5 text-sm font-bold text-[#4B4F6B]">Submit interest (sample)</span>
            </aside>
          </div>
        )}

        {placement === "opportunity_list_inline" && (
          <div>
            <h1 className="font-heading text-3xl font-semibold tracking-[-0.02em]">Electrical opportunities in Ontario</h1>
            <p className="mt-1 text-sm text-[#4B4F6B]">12 open · sample results</p>
            <div className="mt-6 flex flex-col gap-3">
              {SAMPLE_ROWS.slice(0, 5).map((r) => <SampleRow key={r[1]} row={r} />)}
              {slot("my-1")}
              {SAMPLE_ROWS.slice(5).map((r) => <SampleRow key={r[1]} row={r} />)}
            </div>
          </div>
        )}

        {placement === "trade_region_sponsor" && (
          <div className="max-w-4xl">
            <h1 className="font-heading text-3xl font-semibold tracking-[-0.02em]">Electrical contractors in Toronto</h1>
            <p className="mt-1 text-sm text-[#4B4F6B]">Sample listings</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {SAMPLE_TRADES.map(([name, what, rating]) => (
                <div key={name} className="rounded-[20px] border border-[#E3E4EE] bg-white p-4">
                  <p className="font-heading text-sm font-semibold">{name}</p>
                  <p className="mt-1 text-xs text-[#4B4F6B]">{what}</p>
                  <p className="mt-3 font-mono text-[11px] text-[#4B4F6B]">{rating}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 max-w-md">{slot("")}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function SampleRow({ row: [who, title, where, days] }: { row: (typeof SAMPLE_ROWS)[number] }) {
  return (
    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-4 rounded-[20px] border border-[#E3E4EE] bg-white p-4 sm:grid-cols-[6.5rem_minmax(0,1fr)_13.25rem] sm:gap-6 sm:p-[18px]">
      <span aria-hidden className="flex size-[4.5rem] items-center justify-center rounded-2xl bg-[#EEEEF8] font-heading text-xs font-semibold text-[#4B4F6B] sm:size-[6.5rem]">RFP</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#4B4F6B]">{who}</p>
        <p className="mt-1.5 text-balance font-heading text-base font-semibold leading-snug sm:text-lg">{title}</p>
        <p className="mt-1 text-sm text-[#4B4F6B]">{where}</p>
      </div>
      <div className="col-span-2 flex items-end justify-between gap-3 sm:col-span-1 sm:flex-col sm:items-stretch sm:justify-between sm:border-l sm:border-dashed sm:border-[#D5D7E6] sm:pl-6">
        <p className="text-xs text-[#4B4F6B]">Closes in <b className="text-[#1B1D3A]">{days} days</b></p>
        <span className="rounded-full bg-[#282B59] px-4 py-2 text-center text-sm font-bold text-white">View</span>
      </div>
    </div>
  );
}
