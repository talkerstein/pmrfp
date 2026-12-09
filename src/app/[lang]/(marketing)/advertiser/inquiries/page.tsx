import type { Metadata } from "next";
import { setLangFrom } from "@/i18n/server";
import { inquiriesOf } from "@/lib/ads/advertiser";
import { requireMembership } from "@/lib/ads/auth";
import { canTransition, SUPPLIER_INQUIRY_STATUSES } from "@/lib/ads/lifecycle";
import { inquiryStatusAction, saleAction } from "../actions";
import { field, Notice, quietBtn, Shell } from "../ui";

export const metadata: Metadata = { title: "Pricing requests · Supplier ads · PMRFP", robots: { index: false, follow: false } };

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function Inquiries({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const sp = await searchParams;
  const { db, membership } = await requireMembership();
  const rows = await inquiriesOf(db, membership.advertiserId);
  return (
    <Shell title="Pricing requests" sub="Contractors who asked you for project pricing from your ads. They agreed to share these details with you. Marketing emails only to those who ticked the second box.">
      <Notice sp={sp} />
      {rows.length === 0 ? <p className="rounded-xl border border-border bg-card p-5 text-sm">No requests yet.</p> : (
        <ul className="space-y-4">
          {rows.map((r) => {
            const next = SUPPLIER_INQUIRY_STATUSES.filter((t) => canTransition("inquiry", s(r.status), t));
            return (
              <li key={s(r.id)} className="rounded-xl border border-border bg-card p-4 text-sm" data-inquiry={s(r.id)}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-semibold">{s(r.requester_name)}{r.company ? `, ${s(r.company)}` : ""}</p>
                  <p className="text-xs text-muted-foreground">{s(r.created_at).slice(0, 16).replace("T", " ")} UTC · {s(r.status).replace(/_/g, " ")}{r.environment === "test" ? " · TEST" : ""}</p>
                </div>
                <p className="mt-1">{s(r.requester_email)}{r.requester_phone ? ` · ${s(r.requester_phone)}` : ""} · prefers {s(r.contact_method)}{Number(r.marketing_opt_in) === 1 ? " · agreed to receive your offers" : " · no marketing"}</p>
                <p className="mt-1 text-muted-foreground">{s(r.project_area)}{r.project_reference ? ` · ${s(r.project_reference)}` : ""}{r.timing ? ` · needed: ${s(r.timing)}` : ""}</p>
                <p className="mt-2 whitespace-pre-wrap border-l-2 border-border pl-3">{s(r.requirements)}</p>
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  {next.length > 0 && (
                    <form action={inquiryStatusAction} className="flex items-end gap-2">
                      <input type="hidden" name="inquiryId" value={s(r.id)} />
                      <label className="text-xs font-medium">Mark as<select name="status" className={field}>{next.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
                      <button className={quietBtn}>Update</button>
                    </form>
                  )}
                  <details className="text-xs">
                    <summary className="cursor-pointer font-medium text-teal-700">Report a sale ({Number(r.sales)} so far)</summary>
                    <form action={saleAction} className="mt-2 grid gap-2 sm:grid-cols-4">
                      <input type="hidden" name="inquiryId" value={s(r.id)} />
                      <label>Your reference<input name="reference" required maxLength={80} className={field} /></label>
                      <label>Date<input name="outcomeDate" type="date" required className={field} /></label>
                      <label>Net amount (optional)<input name="amount" inputMode="decimal" className={field} /></label>
                      <label>Currency<select name="currency" className={field}><option>CAD</option><option>USD</option></select></label>
                      <button className={quietBtn}>Save (supplier-reported)</button>
                    </form>
                  </details>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}
