import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { fmt as fill } from "@/i18n/format";
import { localizePath } from "@/i18n/config";
import { adsEnvironment, inquiryDelivery, signingSecret } from "@/lib/ads/config";
import { adsDb } from "@/lib/ads/db";
import { signForm } from "@/lib/ads/inquiries";
import { first, nowMs } from "@/lib/ads/store";
import { verifyDecision } from "@/lib/ads/token";
import { getRfpTeaser } from "@/lib/data/rfps";
import { InquiryForm } from "./inquiry-form";

export const metadata: Metadata = { title: "Request project pricing · PMRFP", robots: { index: false, follow: false } };

/**
 * PMRFP's own text form behind an ad's "Request project pricing" button.
 * The supplier comes from the signed token and the database; the form says
 * exactly who receives the details, and sharing them needs a tick (marketing
 * is a separate, optional tick).
 */
export default async function AdInquiryPage({ params }: { params: Promise<{ lang: string; token: string }> }) {
  await setLangFrom(params);
  const { token } = await params;
  const lang = getLang();
  const t = getT("supplierAds").form;
  const secret = signingSecret();
  const db = await adsDb();
  const v = secret ? verifyDecision(token, secret, adsEnvironment()) : null;
  const target = v?.ok && db
    ? await first<{ display_name: string; branch_name: string | null; branch_city: string | null }>(db,
        `SELECT a.display_name, b.name AS branch_name, b.city AS branch_city FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id
         LEFT JOIN ad_creative_versions cv ON cv.id = ? AND cv.campaign_id = c.id LEFT JOIN ad_branches b ON b.id = cv.branch_id
         WHERE c.id = ? AND a.id = ? AND a.status = 'active'`, v.claims.v, v.claims.c, v.claims.a)
    : null;

  if (!v?.ok || !target || !secret) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <p className="rounded-xl border border-border bg-card p-5 text-sm">{t.errors.invalidLink}</p>
      </div>
    );
  }

  const formKey = randomUUID();
  const issuedAt = nowMs();
  // The ad's subject is the public opportunity slug (or trade|region): only public words prefill the form.
  const slug = v.claims.s.includes("|") ? null : v.claims.s;
  const opportunity = slug && /^[a-z0-9][a-z0-9-]{0,200}$/.test(slug) ? await getRfpTeaser(slug).catch(() => null) : null;
  const area = opportunity ? [opportunity.city, opportunity.province].filter(Boolean).join(", ") : "";
  const subject = opportunity?.title ?? "";

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">{getT("supplierAds").card.label}</p>
      <h1 className="mt-1 text-2xl font-semibold">{fill(t.title, { supplier: target.display_name })}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{fill(t.intro, { supplier: target.display_name })}</p>
      {target.branch_name && <p className="mt-1 text-sm text-muted-foreground">{fill(t.branch, { branch: [target.branch_name, target.branch_city].filter(Boolean).join(", ") })}</p>}
      {v.expired && <p className="mt-3 rounded-lg bg-secondary px-3 py-2 text-xs">{t.oldLink}</p>}
      {inquiryDelivery() === "test_log" && <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">{t.testMode}</p>}
      <div className="mt-6 rounded-xl border border-border bg-card p-5">
        <InquiryForm
          token={token}
          formKey={formKey}
          formSig={signForm(formKey, issuedAt, secret)}
          formIssuedAt={issuedAt}
          supplier={target.display_name}
          projectArea={area}
          projectReference={subject ? subject.slice(0, 200) : ""}
          text={{ ...t, errors: t.errors }}
          home={localizePath("/rfps", lang)}
        />
      </div>
    </div>
  );
}
