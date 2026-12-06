import type { ReactNode } from "react";
import { ArrowUpRight, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt as fill } from "@/i18n/format";
import { AD_RATIOS, type AdRatio } from "@/lib/ads/creative-shape";
import type { AdImage, RenderableAd } from "@/lib/ads/serve";

export interface AdCardText {
  label: string;
  why: string;
  whyBody: string;
  request: string;
  visit: string;
  preview: string;
}

export type AdVariant = "feature" | "row";

/** The list placement sits between result rows, so it takes the row shape; the rest are feature cards. */
export const variantFor = (placement: string): AdVariant => (placement === "opportunity_list_inline" ? "row" : "feature");

/**
 * One supplier ad. Pure markup (no server or browser APIs) so the same card
 * renders on public pages, in advertiser and admin previews, and live in the
 * advertiser's composer. Pictures come only from PMRFP's own domain; there
 * are no third-party images, scripts or pixels.
 *
 * Both actions go through PMRFP's own signed link /ads/go/<token>; the `to`
 * value is a fixed word, never a URL, so it cannot become an open redirect.
 *
 * The card adapts to the width of its slot (container queries), not the
 * screen: a narrow slot stacks the wide crop on top, a wide slot puts the
 * square crop beside the text.
 */
export function AdCard({
  ad,
  text,
  lang,
  className,
  children,
  variant,
  interactive = true,
}: {
  ad: RenderableAd;
  text: AdCardText;
  lang: string;
  className?: string;
  children?: ReactNode;
  variant?: AdVariant;
  /** false in the live composer: the card is a picture of the ad, not a working ad. */
  interactive?: boolean;
}) {
  const v = variant ?? variantFor(ad.placement);
  const go = (to: "inquiry" | "site") => `/ads/go/${ad.token}?to=${to}&lang=${lang}`;
  const quoteFirst = ad.ctaType === "materials_quote";
  const site = { href: go("site"), label: ad.ctaLabel || text.visit, external: true };
  const quote = { href: go("inquiry"), label: text.request, external: false };
  const [primary, secondary] = quoteFirst ? [quote, site] : [site, quote];
  const why = fill(text.whyBody, { what: ad.why.charAt(0).toLowerCase() + ad.why.slice(1) });

  const tag = (
    <span className="inline-flex items-center gap-1.5">
      <span className="rounded-full bg-[#DDFBF0] px-2.5 py-0.5 font-heading text-[11px] font-semibold uppercase tracking-[0.08em] text-[#1B1D3A]">{text.label}</span>
      {ad.preview && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">{text.preview}</span>}
    </span>
  );

  const whyThis = (
    <details className="group/why">
      <summary
        aria-label={text.why}
        className="flex size-7 cursor-pointer list-none items-center justify-center rounded-full text-[#4B4F6B] transition-colors hover:bg-[#F5F5FA] hover:text-[#1B1D3A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282B59] [&::-webkit-details-marker]:hidden"
      >
        <Info className="size-4" aria-hidden />
      </summary>
      <div className="absolute inset-x-3 top-12 z-10 rounded-2xl border border-[#E3E4EE] bg-white p-4 text-xs leading-relaxed text-[#4B4F6B] shadow-[0_14px_30px_rgba(27,29,58,0.14)] @md:left-auto @md:w-80">
        <p className="font-heading text-sm font-semibold text-[#1B1D3A]">{text.why}</p>
        <p className="mt-1 text-pretty">{why}</p>
      </div>
    </details>
  );

  const brand = (size: "sm" | "lg") => (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden border border-[#E3E4EE] bg-white",
        size === "sm" ? "size-10 rounded-xl" : "size-full rounded-2xl",
      )}
    >
      {ad.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- first-party, already-sized WebP; no optimizer needed
        <img src={ad.logo} alt="" className="size-full object-contain p-1" loading="lazy" decoding="async" draggable={false} />
      ) : (
        <span className={cn("flex size-full items-center justify-center bg-[#282B59] font-heading font-bold text-[#91F2CF]", size === "sm" ? "text-sm" : "text-3xl tracking-tight")}>
          {initials(ad.supplierName)}
        </span>
      )}
    </span>
  );

  const actions = (layout: "inline" | "stack") => (
    <div className={cn("flex", layout === "stack" ? "flex-col items-stretch gap-2" : "flex-wrap items-center gap-x-5 gap-y-2")}>
      <a
        href={primary.href}
        rel={primary.external ? "sponsored noopener" : "sponsored"}
        target={primary.external ? "_blank" : undefined}
        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#282B59] px-5 py-2.5 text-sm font-bold text-white no-underline transition-[background-color,transform] duration-200 hover:bg-[#1B1D3A] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282B59] active:translate-y-px"
      >
        {primary.label}
        {primary.external && <ArrowUpRight className="size-4" aria-hidden />}
      </a>
      <a
        href={secondary.href}
        rel={secondary.external ? "sponsored noopener" : "sponsored"}
        target={secondary.external ? "_blank" : undefined}
        className={cn(
          "group/link inline-flex items-center gap-1 text-sm font-semibold text-[#282B59] no-underline underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282B59]",
          layout === "stack" && "justify-center py-1",
        )}
      >
        {secondary.label}
        {secondary.external && <ArrowUpRight className="size-4 transition-transform duration-200 group-hover/link:-translate-y-0.5 group-hover/link:translate-x-0.5" aria-hidden />}
      </a>
    </div>
  );

  const shell = cn(
    "relative overflow-visible rounded-[20px] border border-[#E3E4EE] bg-white text-left text-[#1B1D3A] transition-[border-color,box-shadow] duration-200 hover:border-[#C9CBE0] hover:shadow-[0_14px_30px_rgba(27,29,58,0.08)]",
  );

  return (
    <aside
      aria-label={`${text.label}: ${ad.supplierName}`}
      data-ad-placement={ad.placement}
      data-ad-variant={v}
      data-ad-decision={ad.preview ? "preview" : ad.decisionId}
      inert={interactive ? undefined : true}
      className={cn("@container", className)}
    >
      {v === "row" ? (
        <div className={cn(shell, "grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 gap-y-4 p-4 @[40rem]:grid-cols-[6.5rem_minmax(0,1fr)_13.25rem] @[40rem]:gap-x-6 @[40rem]:p-[18px]")}>
          <div className="size-[4.5rem] overflow-hidden rounded-2xl @[40rem]:size-[6.5rem]">
            {ad.image ? <AdPicture image={ad.image} ratio="square" className="rounded-2xl" /> : brand("lg")}
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2">
              {tag}
              <span className="@[40rem]:hidden">{whyThis}</span>
            </div>
            <p className="mt-2 text-balance font-heading text-base font-semibold leading-snug tracking-[-0.01em] @[40rem]:text-xl">{ad.headline}</p>
            <p className="mt-1 max-w-[62ch] text-pretty text-sm leading-relaxed text-[#4B4F6B]">{ad.body}</p>
          </div>
          <div className="col-span-2 flex flex-col justify-between gap-3 @[40rem]:col-span-1 @[40rem]:border-l @[40rem]:border-dashed @[40rem]:border-[#D5D7E6] @[40rem]:pl-6">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 text-xs leading-snug text-[#4B4F6B]">
                <span className="block truncate font-semibold text-[#1B1D3A]">{ad.supplierName}</span>
                {ad.branchName && <span className="block truncate">{ad.branchName}</span>}
              </p>
              <span className="hidden @[40rem]:block">{whyThis}</span>
            </div>
            {actions("stack")}
          </div>
        </div>
      ) : (
        <div className={cn(shell, ad.image && "@[34rem]:grid @[34rem]:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]")}>
          {ad.image && (
            <>
              <div className="overflow-hidden rounded-t-[19px] @[34rem]:hidden">
                <AdPicture image={ad.image} ratio="landscape" />
              </div>
              <div className="relative hidden min-h-[15rem] overflow-hidden rounded-l-[19px] @[34rem]:block">
                <AdPicture image={ad.image} ratio="square" className="absolute inset-0 h-full" />
              </div>
            </>
          )}
          <div className="flex min-w-0 flex-col p-5 @[34rem]:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                {brand("sm")}
                <p className="min-w-0 text-xs leading-snug text-[#4B4F6B]">
                  <span className="block truncate text-sm font-semibold text-[#1B1D3A]">{ad.supplierName}</span>
                  {ad.branchName && <span className="block truncate">{ad.branchName}</span>}
                </p>
              </div>
              <span className="-mr-1 -mt-0.5 shrink-0">{whyThis}</span>
            </div>
            <div className="mt-4">{tag}</div>
            <p className="mt-2 text-balance font-heading text-lg font-semibold leading-snug tracking-[-0.015em] @[34rem]:text-xl">{ad.headline}</p>
            <p className="mt-1.5 max-w-[62ch] text-pretty text-sm leading-relaxed text-[#4B4F6B]">{ad.body}</p>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 @[34rem]:mt-auto @[34rem]:pt-5">
              {actions("inline")}
              {ad.host && <span className="font-mono text-[11px] text-[#4B4F6B]">{ad.host}</span>}
            </div>
          </div>
        </div>
      )}
      {children}
    </aside>
  );
}

function AdPicture({ image, ratio, className }: { image: AdImage; ratio: AdRatio; className?: string }) {
  const f = image.focal;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- first-party crop already sized for this slot
    <img
      src={image.src[ratio]}
      alt={image.alt}
      width={AD_RATIOS[ratio].w}
      height={AD_RATIOS[ratio].h}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={cn("block w-full", ratio === "landscape" ? "aspect-[1200/628]" : ratio === "square" ? "aspect-square" : "aspect-[4/5]", className)}
      style={{ backgroundColor: image.background, objectFit: f?.fit ?? "cover", objectPosition: f ? `${f.x}% ${f.y}%` : undefined }}
    />
  );
}

function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase() || "AD";
}
