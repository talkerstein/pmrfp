/**
 * "Request project pricing / materials quote": the contractor's request is
 * saved first (the supplier inbox is the source of truth), then a
 * notification goes through an idempotent outbox. A retried submit with the
 * same idempotency key returns the first request, never a second one.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { type AdsEnvironment, DECISION_TTL_SECONDS, INQUIRY_ATTRIBUTION_DAYS } from "./config";
import { canTransition, type InquiryStatus, SUPPLIER_INQUIRY_STATUSES } from "./lifecycle";
import { AdsError, all, audit, commit, first, insert, newId, nowIso, W } from "./store";
import { verifyDecision } from "./token";

export const CONSENT_TEXT_VERSION = "inquiry-consent-2026-12-02";
const MIN_FILL_MS = 3000;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;

export type InquiryField = "name" | "email" | "phone" | "company" | "projectArea" | "projectReference" | "requirements" | "timing" | "consent" | "form";
export type InquiryErrorCode = "required" | "email" | "phone" | "consent" | "tooShort" | "tooFast" | "invalidLink" | "generic";

export interface InquiryInput {
  token: string;
  formKey: string;
  formSig: string;
  formIssuedAt: number;
  name: string;
  email: string;
  phone: string;
  company: string;
  projectArea: string;
  projectReference: string;
  requirements: string;
  timing: string;
  contactMethod: string;
  consent: boolean;
  marketing: boolean;
  /** Hidden field a person never fills. */
  website: string;
}

/** The form carries a server-signed (key, issued-at) pair: the idempotency key and the fill-time check cannot be forged. */
export function signForm(key: string, issuedAt: number, secret: string): string {
  return createHmac("sha256", secret).update(`pmrfp-ad-form.${key}.${issuedAt}`).digest("base64url");
}

function formOk(i: InquiryInput, secret: string): boolean {
  if (!/^[0-9a-f-]{36}$/.test(i.formKey) || !Number.isFinite(i.formIssuedAt)) return false;
  const want = Buffer.from(signForm(i.formKey, i.formIssuedAt, secret));
  const got = Buffer.from(String(i.formSig ?? ""));
  return want.length === got.length && timingSafeEqual(want, got);
}

const clean = (s: unknown, max: number) => String(s ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);

export function validateInquiry(i: InquiryInput): Partial<Record<InquiryField, InquiryErrorCode>> {
  const e: Partial<Record<InquiryField, InquiryErrorCode>> = {};
  if (!clean(i.name, 120)) e.name = "required";
  if (!EMAIL.test(clean(i.email, 200))) e.email = "email";
  if (!clean(i.projectArea, 120)) e.projectArea = "required";
  if (clean(i.requirements, 4000).length < 10) e.requirements = "tooShort";
  if (i.contactMethod === "phone" && clean(i.phone, 40).replace(/\D/g, "").length < 7) e.phone = "phone";
  if (!i.consent) e.consent = "consent";
  return e;
}

export type SubmitResult =
  | { ok: true; inquiryId: string; duplicate: boolean; supplier: string; attribution: "attributed" | "stale" }
  | { ok: false; errors: Partial<Record<InquiryField, InquiryErrorCode>> };

export async function submitInquiry(db: D1Binding, input: InquiryInput, opts: { secret: string; env: AdsEnvironment; now?: number }): Promise<SubmitResult> {
  const now = opts.now ?? Date.now();
  const v = verifyDecision(input.token, opts.secret, opts.env, now);
  if (!v.ok || v.claims.pv) return { ok: false, errors: { form: "invalidLink" } };
  if (!formOk(input, opts.secret)) return { ok: false, errors: { form: "generic" } };

  const existing = await first<{ id: string }>(db, "SELECT id FROM ad_inquiries WHERE idempotency_key = ?", input.formKey);
  const target = await first<{ advertiser_id: string; display_name: string; branch_id: string | null; branch_name: string | null; inquiry_email: string | null }>(
    db,
    `SELECT a.id AS advertiser_id, a.display_name, b.id AS branch_id, b.name AS branch_name, b.inquiry_email
     FROM ad_campaigns c JOIN ad_advertisers a ON a.id = c.advertiser_id
     LEFT JOIN ad_creative_versions v ON v.id = ? AND v.campaign_id = c.id
     LEFT JOIN ad_branches b ON b.id = v.branch_id
     WHERE c.id = ? AND a.id = ?`,
    v.claims.v, v.claims.c, v.claims.a,
  );
  if (!target) return { ok: false, errors: { form: "invalidLink" } };
  if (existing) return { ok: true, inquiryId: existing.id, duplicate: true, supplier: target.display_name, attribution: "attributed" };

  const errors = validateInquiry(input);
  if (Object.keys(errors).length) return { ok: false, errors };
  if (now - input.formIssuedAt < MIN_FILL_MS) return { ok: false, errors: { form: "tooFast" } };

  const requirements = clean(input.requirements, 4000);
  const spam = clean(input.website, 200) ? "honeypot" : (requirements.match(/https?:\/\//gi)?.length ?? 0) > 3 ? "many_links" : null;
  const ageMs = now - v.claims.i;
  const attribution = ageMs <= (DECISION_TTL_SECONDS + INQUIRY_ATTRIBUTION_DAYS * 86400) * 1000 ? "attributed" : "stale";
  const id = newId();
  const at = nowIso(new Date(now));
  const status: InquiryStatus = spam ? "spam_review" : "submitted";
  const recipient = target.inquiry_email ?? "";

  const statements: D1Statement[] = [
    insert(db, "ad_inquiries", {
      id, idempotency_key: input.formKey, advertiser_id: target.advertiser_id, branch_id: target.branch_id, recipient_name: target.display_name,
      campaign_id: attribution === "attributed" ? v.claims.c : null, decision_id: attribution === "attributed" ? v.claims.d : null,
      creative_version_id: attribution === "attributed" ? v.claims.v : null, placement: attribution === "attributed" ? v.claims.p : null,
      attribution: JSON.stringify({ status: attribution, placement: v.claims.p, region: v.claims.r, subject: v.claims.s, decision_age_hours: Math.round(ageMs / 3_600_000) }),
      requester_name: clean(input.name, 120), requester_email: clean(input.email, 200).toLowerCase(), requester_phone: clean(input.phone, 40) || null,
      company: clean(input.company, 120) || null, project_area: clean(input.projectArea, 120), project_reference: clean(input.projectReference, 200) || null,
      requirements, timing: clean(input.timing, 120) || null, contact_method: input.contactMethod === "phone" ? "phone" : "email",
      contact_sharing_consent: 1, consent_text_version: CONSENT_TEXT_VERSION, marketing_opt_in: input.marketing ? 1 : 0,
      status, valid: spam ? 0 : 1, spam_reason: spam, environment: opts.env, created_at: at, updated_at: at,
    }, "", true),
    db.prepare(`INSERT INTO ad_inquiry_history (id, inquiry_id, from_status, to_status, actor_type, actor_id, note, created_at)
      SELECT ?, ?, NULL, ?, 'system', NULL, ?, ? WHERE ${W} AND EXISTS (SELECT 1 FROM ad_inquiries WHERE id = ? AND idempotency_key = ?)`)
      .bind(newId(), id, status, spam ? `Held for review: ${spam}` : "Request received", at, id, input.formKey),
  ];
  if (!spam && recipient) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO ad_outbox (id, kind, ref_id, recipient, idempotency_key, status, attempts, next_attempt_at, created_at)
      SELECT ?, 'inquiry_alert', ?, ?, ?, 'pending', 0, ?, ? WHERE ${W} AND EXISTS (SELECT 1 FROM ad_inquiries WHERE id = ? AND idempotency_key = ?)`)
      .bind(newId(), id, recipient, `inquiry_alert:${id}`, at, at, id, input.formKey));
  }
  const results = await db.batch(statements);
  if (!results[0]?.meta?.changes) {
    // Lost a race with an identical retry: return the request that won.
    const winner = await first<{ id: string }>(db, "SELECT id FROM ad_inquiries WHERE idempotency_key = ?", input.formKey);
    if (winner) return { ok: true, inquiryId: winner.id, duplicate: true, supplier: target.display_name, attribution };
    throw new AdsError("write_blocked");
  }
  return { ok: true, inquiryId: id, duplicate: false, supplier: target.display_name, attribution };
}

export type Notifier = (row: { recipient: string; inquiry: Record<string, unknown> }) => Promise<void>;

/**
 * Sends due notifications. "test_log" marks them sent without contacting
 * anyone (local, staging, and production until the launch decision).
 * Failures back off (1, 5, 30 min, 2 h, 12 h) and stop after 6 tries; the
 * request stays in the supplier's inbox either way.
 */
export async function deliverOutbox(db: D1Binding, opts: { adapter: "test_log" | "email"; notify?: Notifier; now?: number; onlyInquiryId?: string; limit?: number }): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? Date.now();
  const at = nowIso(new Date(now));
  const rows = await all<{ id: string; ref_id: string; recipient: string; attempts: number }>(
    db,
    `SELECT id, ref_id, recipient, attempts FROM ad_outbox WHERE status IN ('pending','failed') AND next_attempt_at <= ? ${opts.onlyInquiryId ? "AND ref_id = ?" : ""} ORDER BY next_attempt_at LIMIT ?`,
    ...(opts.onlyInquiryId ? [at, opts.onlyInquiryId, opts.limit ?? 25] : [at, opts.limit ?? 25]),
  );
  let sent = 0;
  let failed = 0;
  for (const r of rows) {
    // Claim the row first so two workers never send the same alert.
    const claim = await db.prepare(`UPDATE ad_outbox SET attempts = attempts + 1, next_attempt_at = ? WHERE id = ? AND attempts = ? AND ${W}`).bind(nowIso(new Date(now + 10 * 60_000)), r.id, r.attempts).run();
    if (!claim.meta?.changes) continue;
    try {
      if (opts.adapter === "email") {
        const inquiry = await first(db, "SELECT * FROM ad_inquiries WHERE id = ?", r.ref_id);
        if (!inquiry || !opts.notify) throw new Error("not_deliverable");
        await opts.notify({ recipient: r.recipient, inquiry });
      }
      const current = await first<{ status: string }>(db, "SELECT status FROM ad_inquiries WHERE id = ?", r.ref_id);
      const moves = current?.status === "submitted" || current?.status === "delivery_failed";
      await commit(db, [
        db.prepare(`UPDATE ad_outbox SET status = 'sent', adapter = ?, sent_at = ?, last_error = NULL WHERE id = ? AND ${W}`).bind(opts.adapter, at, r.id),
        ...(moves && current
          ? [
              db.prepare(`UPDATE ad_inquiries SET status = 'delivered', updated_at = ? WHERE id = ? AND status = ? AND ${W}`).bind(at, r.ref_id, current.status),
              db.prepare(`INSERT INTO ad_inquiry_history (id, inquiry_id, from_status, to_status, actor_type, actor_id, note, created_at) SELECT ?, ?, ?, 'delivered', 'system', NULL, ?, ? WHERE ${W}`)
                .bind(newId(), r.ref_id, current.status, opts.adapter === "test_log" ? "Recorded by the test adapter (no email sent)" : "Emailed to the supplier", at),
            ]
          : []),
      ]);
      sent++;
    } catch (error) {
      const attempts = r.attempts + 1;
      const backoff = [1, 5, 30, 120, 720][Math.min(attempts - 1, 4)] * 60_000;
      await db.batch([
        db.prepare(`UPDATE ad_outbox SET status = ?, next_attempt_at = ?, last_error = ? WHERE id = ? AND ${W}`).bind(attempts >= 6 ? "dead" : "failed", nowIso(new Date(now + backoff)), String((error as Error).message).slice(0, 200), r.id),
        db.prepare(`UPDATE ad_inquiries SET status = 'delivery_failed', updated_at = ? WHERE id = ? AND status = 'submitted' AND ${W}`).bind(at, r.ref_id),
      ]);
      failed++;
    }
  }
  return { sent, failed };
}

/** Supplier inbox status change. The inquiry must belong to the caller's advertiser. */
export async function setInquiryStatus(db: D1Binding, advertiserId: string, inquiryId: string, to: string, actorId: string, note: string | null) {
  if (!(SUPPLIER_INQUIRY_STATUSES as string[]).includes(to)) throw new AdsError("bad_status");
  const row = await first<{ status: string }>(db, "SELECT status FROM ad_inquiries WHERE id = ? AND advertiser_id = ?", inquiryId, advertiserId);
  if (!row) throw new AdsError("not_found");
  if (!canTransition("inquiry", row.status, to)) throw new AdsError("bad_transition");
  const at = nowIso();
  await commit(db, [
    db.prepare(`UPDATE ad_inquiries SET status = ?, updated_at = ? WHERE id = ? AND advertiser_id = ? AND status = ? AND ${W}`).bind(to, at, inquiryId, advertiserId, row.status),
    insert(db, "ad_inquiry_history", { id: newId(), inquiry_id: inquiryId, from_status: row.status, to_status: to, actor_type: "supplier", actor_id: actorId, note: note?.slice(0, 1000) ?? null, created_at: at }),
  ]);
}

/** Supplier-reported outcome. Labelled "supplier reported" everywhere; never presented as verified revenue. */
export async function reportSale(db: D1Binding, advertiserId: string, inquiryId: string, s: { reference: string; outcomeDate: string; currency: "CAD" | "USD"; amountMinor: number | null }, actorId: string) {
  const row = await first(db, "SELECT id FROM ad_inquiries WHERE id = ? AND advertiser_id = ?", inquiryId, advertiserId);
  if (!row) throw new AdsError("not_found");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.outcomeDate) || !clean(s.reference, 80)) throw new AdsError("bad_input");
  if (s.amountMinor !== null && (!Number.isInteger(s.amountMinor) || s.amountMinor < 0)) throw new AdsError("bad_input");
  await commit(db, [
    insert(db, "ad_sales_reports", { id: newId(), inquiry_id: inquiryId, advertiser_id: advertiserId, reference: clean(s.reference, 80), outcome_date: s.outcomeDate, currency: s.currency, net_amount_minor: s.amountMinor, verification: "supplier_reported", created_by: actorId, created_at: nowIso() }, "", true),
    audit(db, { actorType: "advertiser", actorId, action: "sale_reported", subjectType: "inquiry", subjectId: inquiryId }),
  ]);
}
