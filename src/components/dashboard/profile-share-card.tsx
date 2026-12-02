"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import Link from "@/i18n/link";
import { useT } from "@/i18n/provider";
import { fmt } from "@/i18n/format";
import { encodeQr, qrSvg, qrSvgPath, type QrCode } from "@/lib/qr/encode";
import { ReviewRequestForm } from "@/components/projects/review-request-form";

const QUIET = 4;

export interface ShareProject {
  id: string;
  title: string;
}

/**
 * "Share your profile" on the company dashboard: the public profile link
 * with a copy button, a QR code of that link drawn in the browser, and the
 * existing "ask a client for a review" form beside it.
 */
export function ProfileShareCard({
  url,
  slug,
  companyName,
  projects,
  paid,
  reviewsReady,
}: {
  /** Absolute public profile URL. */
  url: string;
  slug: string;
  companyName: string;
  /** Published projects a review can be asked for. */
  projects: ShareProject[];
  /** Trade Pro (or trial): review requests are part of it. */
  paid: boolean;
  /** Review requests are switched on here. */
  reviewsReady: boolean;
}) {
  const t = useT("dashClient").shareKit;
  const [copied, setCopied] = useState(false);
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const qr = useMemo<QrCode | null>(() => {
    try {
      return encodeQr(url);
    } catch {
      return null; // a link too long for the code: the card still works without it
    }
  }, [url]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt(t.copy, url);
    }
  };

  const download = () => {
    if (!qr) return;
    const href = URL.createObjectURL(new Blob([qrSvg(qr, QUIET)], { type: "image/svg+xml" }));
    const a = document.createElement("a");
    a.href = href;
    a.download = `pmrfp-${slug}-qr.svg`;
    a.click();
    URL.revokeObjectURL(href);
  };

  const side = qr ? qr.size + QUIET * 2 : 0;
  const pill =
    "inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-sm font-semibold hover:border-teal-400 hover:text-teal-ink";

  return (
    <section aria-labelledby="share-kit-h" className="mb-6 rounded-xl border border-border bg-card p-4 sm:p-5">
      <h2 id="share-kit-h" className="text-base font-semibold">{t.title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{t.body}</p>

      <div className="mt-4 grid gap-5 sm:grid-cols-[auto_1fr]">
        {qr && (
          <div className="flex flex-col items-start gap-2">
            <svg
              viewBox={`0 0 ${side} ${side}`}
              role="img"
              aria-label={fmt(t.qrAlt, { name: companyName })}
              shapeRendering="crispEdges"
              className="size-40 rounded-lg border border-border bg-white"
            >
              <rect width={side} height={side} fill="#fff" />
              <path d={qrSvgPath(qr, QUIET)} fill="#000" />
            </svg>
            <button type="button" onClick={download} className={pill}>
              <Download className="size-4" /> {t.download}
            </button>
          </div>
        )}

        <div className="min-w-0 space-y-4">
          <div>
            <label htmlFor="share-kit-link" className="block text-sm font-medium">{t.linkLabel}</label>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <input
                id="share-kit-link"
                readOnly
                value={url}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
              />
              <button type="button" onClick={copy} className={pill}>
                {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                {copied ? t.copied : t.copy}
              </button>
              <a href={url} target="_blank" rel="noopener" className={pill}>
                <ExternalLink className="size-4" /> {t.open}
              </a>
            </div>
            {qr && <p className="mt-2 text-xs text-muted-foreground">{t.qrHint}</p>}
          </div>

          <div className="border-t border-border pt-4">
            <h3 className="text-sm font-semibold">{t.reviewTitle}</h3>
            {!paid ? (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t.reviewUpsell}{" "}
                <Link href="/pricing" className="font-medium text-teal-ink hover:underline">{t.reviewUpsellLink}</Link>
              </p>
            ) : !reviewsReady || projects.length === 0 ? (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {t.reviewNoProject}{" "}
                <Link href="/dashboard/projects" className="font-medium text-teal-ink hover:underline">{t.reviewNoProjectLink}</Link>
              </p>
            ) : (
              <>
                <p className="mb-2 mt-0.5 text-xs text-muted-foreground">{t.reviewHint}</p>
                {projects.length > 1 && (
                  <div className="mb-2">
                    <label htmlFor="share-kit-project" className="sr-only">{t.reviewProject}</label>
                    <select
                      id="share-kit-project"
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-border bg-background px-3 text-base sm:text-sm"
                    >
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </select>
                  </div>
                )}
                {projects.length === 1 && <p className="mb-2 text-xs text-muted-foreground">{fmt(t.reviewFor, { project: projects[0].title })}</p>}
                {/* Keyed by project so a sent request's message doesn't linger on the next one. */}
                <ReviewRequestForm key={projectId} caseStudyId={projectId} />
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
