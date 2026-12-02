import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt as fill } from "@/i18n/format";
import type { RenderableAd } from "@/lib/ads/serve";

export interface AdCardText {
  label: string;
  why: string;
  whyBody: string;
  request: string;
  visit: string;
  preview: string;
}

/**
 * One supplier ad. Pure markup so it can be unit-tested and used for
 * advertiser previews. Text only (no third-party images or scripts).
 * Both actions go through PMRFP's own signed link /ads/go/<token>; the
 * `to` value is a fixed word, never a URL, so it cannot be turned into an
 * open redirect.
 */
export function AdCard({ ad, text, lang, className, children }: { ad: RenderableAd; text: AdCardText; lang: string; className?: string; children?: ReactNode }) {
  const go = (to: "inquiry" | "site") => `/ads/go/${ad.token}?to=${to}&lang=${lang}`;
  const quoteFirst = ad.ctaType === "materials_quote";
  const primary = quoteFirst ? { href: go("inquiry"), label: text.request, external: false } : { href: go("site"), label: ad.ctaLabel, external: true };
  const secondary = quoteFirst ? { href: go("site"), label: ad.ctaLabel || text.visit, external: true } : { href: go("inquiry"), label: text.request, external: false };
  return (
    <aside
      aria-label={`${text.label}: ${ad.supplierName}`}
      data-ad-placement={ad.placement}
      data-ad-decision={ad.preview ? "preview" : ad.decisionId}
      className={cn("rounded-xl border border-border bg-card p-4 text-left", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          {text.label}
          {ad.preview && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 normal-case tracking-normal text-amber-900">{text.preview}</span>}
        </p>
        <details className="text-[11px] text-muted-foreground">
          <summary className="cursor-pointer select-none underline-offset-2 hover:underline">{text.why}</summary>
          <p className="mt-1 max-w-xs leading-relaxed">{fill(text.whyBody, { what: ad.why.charAt(0).toLowerCase() + ad.why.slice(1) })}</p>
        </details>
      </div>
      <div className="mt-2 flex gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-white text-xs font-bold text-indigo">
          {ad.supplierName.slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-snug text-foreground">{ad.headline}</p>
          <p className="mt-0.5 text-xs font-medium text-muted-foreground">
            {ad.supplierName}
            {ad.branchName ? ` · ${ad.branchName}` : ""}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{ad.body}</p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={primary.href}
              rel={primary.external ? "sponsored noopener" : "sponsored"}
              target={primary.external ? "_blank" : undefined}
              className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white no-underline hover:bg-teal-800"
            >
              {primary.label}
              {primary.external && <ArrowUpRight className="size-3.5" aria-hidden />}
            </a>
            <a
              href={secondary.href}
              rel={secondary.external ? "sponsored noopener" : "sponsored"}
              target={secondary.external ? "_blank" : undefined}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 no-underline hover:underline"
            >
              {secondary.label}
              {secondary.external && <ArrowUpRight className="size-3.5" aria-hidden />}
            </a>
          </div>
        </div>
      </div>
      {children}
    </aside>
  );
}
