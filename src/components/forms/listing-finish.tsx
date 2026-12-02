"use client";

import { useActionState, useState } from "react";
import Link from "@/i18n/link";
import { ArrowRight } from "lucide-react";
import { saveListingStepAction } from "@/lib/dashboard/actions";
import type { ActionState } from "@/lib/auth/actions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import "@/components/forms/onboarding-steps.css";
import "@/components/forms/listing-finish.css";
import { LogoUploader } from "@/components/forms/logo-uploader";
import { useLang, useT } from "@/i18n/provider";
import { fmt } from "@/i18n/format";
import { FINISH_PATH, FULL_MAX, SHORT_MAX, TEAM_SIZES, type ListingStep } from "@/lib/organizations/listing-steps";
import { insuranceText, INSURED, POLICY_NUMBER_MAX } from "@/lib/organizations/insurance";

export interface ListingPreview {
  name: string;
  logoUrl: string | null;
  city: string | null;
  province: string | null;
  shortDescription: string | null;
  insurance: string | null;
  wsib: string | null;
  team: string | null;
}

/** The one question on screen, beside the listing as it stands. */
export function ListingFinishStep({
  step,
  initial,
  done,
  total,
  organizationId,
  nativeMedia = false,
  preview,
}: {
  step: ListingStep;
  initial: string;
  done: number;
  total: number;
  organizationId: string;
  nativeMedia?: boolean;
  preview: ListingPreview;
}) {
  const [state, action, pending] = useActionState(saveListingStepAction, {} as ActionState);
  const t = useT("dashClient").finish;
  const c = useT("dashClient").company;
  const lang = useLang();
  const [value, setValue] = useState(initial);
  const privatePolicy = nativeMedia && step === "insurance";
  const q = privatePolicy
    ? { title: c.insurancePolicy, why: c.insurancePolicyHint, placeholder: "" }
    : t.steps[step];
  const pct = total ? Math.round((done / total) * 100) : 0;

  // What's being typed shows in the listing straight away.
  const live: ListingPreview = {
    ...preview,
    shortDescription: step === "short" ? value : preview.shortDescription,
    city: step === "city" ? value : preview.city,
    insurance: privatePolicy ? insuranceText(value.trim() ? INSURED : preview.insurance, lang) ?? null : step === "insurance" ? value : preview.insurance,
    wsib: step === "wsib" ? value : preview.wsib,
    team: step === "team" ? value : preview.team,
  };

  const left = total - done;
  const cheer = left <= 1 ? t.cheers.last : pct >= 50 ? t.cheers.mid : t.cheers.start;

  return (
    <div className="lf">
      <form action={action} className="ob lf-card">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="step" value={step} />
        <div className="ob-top">
          <div className="lf-dots" aria-hidden="true">
            {Array.from({ length: total }, (_, i) => <i key={i} className={i < done ? "done" : i === done ? "on" : undefined} />)}
          </div>
          <div className="ob-meta">
            <span>{fmt(t.progress, { done, total })}</span>
            <span className="ob-strength">{t.strength} <b key={pct}>{pct}%</b></span>
          </div>
          <div className="ob-bar" role="progressbar" aria-label={t.strength} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
            <i style={{ width: `${Math.max(pct, 4)}%` }} />
          </div>
          <p className="ob-cheer">{cheer}</p>
        </div>

        <div className="ob-step">
        <h2>{q.title}</h2>
        <p className="lf-why">{q.why}</p>

        <div>
          {step === "logo" && (
            <LogoUploader organizationId={organizationId} initialLogoUrl={initial || null} nativeMedia={nativeMedia} />
          )}
          {step === "short" && (
            <Textarea name="value" aria-label={q.title} rows={3} maxLength={SHORT_MAX} value={value} onChange={(e) => setValue(e.target.value)} placeholder={q.placeholder} />
          )}
          {step === "full" && (
            <Textarea name="value" aria-label={q.title} rows={6} maxLength={FULL_MAX} value={value} onChange={(e) => setValue(e.target.value)} placeholder={q.placeholder} />
          )}
          {step === "team" && (
            <div className="ob-chips" role="group" aria-label={c.teamSize}>
              <input type="hidden" name="value" value={value} />
              {TEAM_SIZES.map((r) => (
                <button key={r} type="button" className="ob-chip" aria-pressed={value === r} onClick={() => setValue(value === r ? "" : r)}>
                  {r}
                </button>
              ))}
            </div>
          )}
          {(step === "insurance" || step === "wsib" || step === "website" || step === "phone" || step === "city") && (
            <Input
              name="value"
              aria-label={q.title}
              type={step === "phone" ? "tel" : "text"}
              maxLength={privatePolicy ? POLICY_NUMBER_MAX : undefined}
              inputMode={step === "website" ? "url" : undefined}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={q.placeholder}
            />
          )}
        </div>

        {state.error && <p role="alert" className="ob-alert">{state.error}</p>}

        <div className="lf-nav">
          <button type="submit" className="ob-go" disabled={pending}>
            {pending ? c.saving : t.save} <ArrowRight className="size-4" aria-hidden />
          </button>
          <Link href={`${FINISH_PATH}?after=${step}`} className="ob-back">
            {t.skip}
          </Link>
        </div>
        </div>
      </form>

      <aside className="lf-prev" aria-label={t.previewTitle}>
        <p className="lf-prev-tag">{t.previewTitle}</p>
        <div className="lf-prev-body">
          <div className="lf-prev-top">
            {live.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- the logo comes from our own storage at any size.
              <img src={live.logoUrl} alt="" className="lf-prev-logo" />
            ) : (
              <span aria-hidden className="lf-prev-logo empty">{preview.name.slice(0, 1).toUpperCase()}</span>
            )}
            <div style={{ minWidth: 0 }}>
              <p className="lf-prev-name">{live.name}</p>
              {(live.city || live.province) && <p className="lf-prev-place">{[live.city, live.province].filter(Boolean).join(", ")}</p>}
            </div>
          </div>
          <p className="lf-prev-desc">{live.shortDescription || t.previewEmpty}</p>
          {(live.insurance || live.wsib || live.team) && (
            <dl className="lf-prev-facts">
              {live.insurance && <div><dt>{c.insurance}</dt><dd>{live.insurance}</dd></div>}
              {live.wsib && <div><dt>{c.wsib}</dt><dd>{live.wsib}</dd></div>}
              {live.team && <div><dt>{c.teamSize}</dt><dd>{live.team}</dd></div>}
            </dl>
          )}
        </div>
      </aside>
    </div>
  );
}
