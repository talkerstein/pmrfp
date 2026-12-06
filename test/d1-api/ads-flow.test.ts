/**
 * Supplier ads against the real draft schema (deploy/vps/supplier-ads.sql)
 * on node:sqlite behind the D1 binding shape. Covers the one real path
 * (draft → approval → hold → test payment → delivery → view/click → inquiry →
 * report) and verification scenarios 1, 5, 6, 7, 8, 9, 10, 11 and 12.
 */
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { DatabaseSync } from "node:sqlite";
import Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  db: null as unknown,
  dbError: null as Error | null,
  pending: [] as Promise<unknown>[],
  sponsors: [] as unknown[],
  auth: null as unknown,
}));

vi.mock("@/lib/ads/db", () => ({
  adsDb: async () => {
    if (state.dbError) throw state.dbError;
    return state.db;
  },
}));
vi.mock("@/lib/sponsors/data", () => ({ getSponsorSnapshot: async () => state.sponsors }));
// mediaViewer: the test caller is never a member of the advertiser, so only public pictures load.
vi.mock("@/lib/ads/auth", () => ({ advertiserForRequest: async () => state.auth, mediaViewer: async () => false }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (fn: () => unknown) => {
    state.pending.push(Promise.resolve().then(fn));
  },
}));

import type { D1Binding } from "@/lib/d1/contracts";
import { reviewCreative } from "@/lib/ads/admin";
import { addCreativeVersion, campaignDetail, createAdvertiser, createCampaign, inquiriesOf, type Membership, membershipFor, setDeliveryPaused, submitForReview } from "@/lib/ads/advertiser";
import { mediaForVersion, saveAsset } from "@/lib/ads/assets";
import { applyPaymentEvent, attachCheckout, billingPeriods, startHold, sweepReservations } from "@/lib/ads/billing";
import { cancelAtPeriodEnd, simulateTestPayment } from "@/lib/ads/checkout";
import { signingSecret } from "@/lib/ads/config";
import { opportunityContext, type PublicAdContext } from "@/lib/ads/context";
import { acceptClick, acceptViewEvent } from "@/lib/ads/events";
import { deliverOutbox, type InquiryInput, reportSale, setInquiryStatus, signForm, submitInquiry } from "@/lib/ads/inquiries";
import { type LegacyOwner } from "@/lib/ads/inventory";
import { previewAd } from "@/lib/ads/preview";
import { campaignReport, reportCsv } from "@/lib/ads/report";
import { runRetention } from "@/lib/ads/retention";
import { SEED, seedSynthetic } from "@/lib/ads/seed";
import { serveAd } from "@/lib/ads/serve";
import { applyAdsSchema, sqliteBinding } from "@/lib/ads/sqlite-binding";
import { AdsError, first, invalidateDelivery } from "@/lib/ads/store";
import type { PaymentEvent } from "@/lib/ads/stripe-events";

const MIN = 60_000;
const DAY = 86_400_000;
const NO_LEGACY = new Map<string, LegacyOwner>();
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const ORIGIN = "http://localhost:3000";

function freshDb(): D1Binding {
  const sqlite = new DatabaseSync(":memory:");
  applyAdsSchema(sqlite, readFileSync("deploy/vps/supplier-ads.sql", "utf8"));
  return sqliteBinding(sqlite);
}

async function flush() {
  while (state.pending.length) await Promise.all(state.pending.splice(0));
}

async function pendingCreative(db: D1Binding, campaignId: string) {
  const v = await first<{ id: string }>(db, "SELECT id FROM ad_creative_versions WHERE campaign_id = ? AND review_status = 'pending_review'", campaignId);
  if (!v) throw new Error("no pending creative");
  return v.id;
}

async function approve(db: D1Binding, campaignId: string) {
  await reviewCreative(db, "admin-1", campaignId, await pendingCreative(db, campaignId), "approved", [], null);
}

/** Another supplier competing for the same key as the seed (CA:ON:electrical by default). */
async function rival(db: D1Binding, opts: { org?: string; user?: string; region?: string; trade?: string; plan?: "pilot_30d" | "monthly" } = {}): Promise<{ m: Membership; campaignId: string }> {
  const org = opts.org ?? "rival-org";
  const user = opts.user ?? "rival-user";
  await createAdvertiser(db, {
    organizationId: org, userId: user, displayName: "Rival Electric Wholesale", approvedDomain: "example.net", country: "CA",
    branch: { name: "Rival branch", region: opts.region ?? "ON", city: "Toronto", markets: [], inquiryEmail: "rival@rival.test", publicPhone: "", delivery: true, pickup: true },
    families: ["electrical_distribution"],
  });
  const m = (await membershipFor(db, user))!;
  const campaignId = await createCampaign(db, m, user, {
    name: "Rival", objective: "materials_quote", country: "CA", region: opts.region ?? "ON", trade: opts.trade ?? "electrical", plan: opts.plan ?? "pilot_30d",
    creative: { headline: "Breakers and panels for Ontario contractors", body: "Wholesale pricing for trade accounts.", ctaType: "materials_quote", ctaLabel: "Request pricing", destinationUrl: "https://example.net/trade", language: "en", branchId: null },
  });
  await submitForReview(db, m, campaignId, user);
  await approve(db, campaignId);
  return { m, campaignId };
}

async function seeded(db: D1Binding) {
  const s = await seedSynthetic(db);
  const a = (await membershipFor(db, SEED.a.userId))!;
  const b = (await membershipFor(db, SEED.b.userId))!;
  return { ...s, a, b };
}

const paid = (bp: string, now: number, over: Partial<Extract<PaymentEvent, { type: "checkout_completed" }>> = {}): PaymentEvent => ({
  type: "checkout_completed", eventId: `evt_${bp}`, provider: "stripe", created: Math.floor(now / 1000), billingPeriodId: bp, checkoutRef: `cs_test_${bp}`,
  subscriptionRef: null, paymentRef: `pi_${bp}`, amountMinor: 19900, currency: "CAD", paid: true, periodEnd: null, ...over,
});

const activeOn = (db: D1Binding, key: string) =>
  first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_reservations WHERE inventory_key = ? AND status IN ('held','reserved','release_scheduled')", key).then((r) => Number(r?.n));

const torontoPage = (): PublicAdContext =>
  opportunityContext(
    { slug: "toronto-condo-panel-replacement", title: "Electrical panel and breaker replacement", summary: "Replace main electrical panel, breakers and distribution in a 12-storey condo.", categories: ["Electrical"], province: "Ontario", city: "Toronto", deadline: new Date(Date.now() + 20 * DAY).toISOString().slice(0, 10), status: "open" },
    { country: "CA", lang: "en" },
  );

function inquiryInput(token: string, over: Partial<InquiryInput> = {}): InquiryInput {
  const formKey = crypto.randomUUID();
  const formIssuedAt = Date.now() - 20_000;
  return {
    token, formKey, formIssuedAt, formSig: signForm(formKey, formIssuedAt, signingSecret()!), name: "Sam Contractor", email: "sam@contractor.test", phone: "",
    company: "Sam's Electric", projectArea: "Toronto, Ontario", projectReference: "Electrical panel and breaker replacement", requirements: "Need pricing on a 600A panel, breakers and feeders.",
    timing: "Within 2 weeks", contactMethod: "email", consent: true, marketing: false, website: "", ...over,
  };
}

beforeEach(() => {
  vi.stubEnv("PMRFP_ADS_ENABLED", "1");
  vi.stubEnv("PMRFP_ADS_PAYMENT_ADAPTER", "test_adapter");
  state.db = freshDb();
  state.dbError = null;
  state.sponsors = [];
  state.auth = null;
  state.pending = [];
  invalidateDelivery();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("the one real path: draft → approval → hold → test payment → delivery → view/click → inquiry → report", () => {
  it("works end to end and every number in the report is backed by a recorded event", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    // Draft submitted by the seed; nothing serves before approval and payment.
    expect(await serveAd(torontoPage())).toMatchObject({ kind: "fallback" });

    await approve(db, campaignA);
    await expect(startHold(db, { advertiserId: SEED.b.organizationId, campaignId: campaignA, actorId: "x", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" })).rejects.toMatchObject({ code: "not_found" });
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: SEED.a.userId, legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    expect(await serveAd(torontoPage())).toMatchObject({ kind: "fallback" }); // held, not paid

    expect(await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId)).toBe("applied");
    const period = await first<{ status: string; environment: string; provider: string }>(db, "SELECT status, environment, provider FROM ad_billing_periods WHERE id = ?", hold.billingPeriodId);
    expect(period).toEqual({ status: "paid", environment: "test", provider: "test_adapter" });

    const served = await serveAd(torontoPage());
    expect(served.kind).toBe("ad");
    if (served.kind !== "ad") return;
    expect(served.ad).toMatchObject({ supplierName: "Example Electrical Supply", placement: "opportunity_detail_supplier", why: "Electrical work in Toronto, Ontario", preview: false });
    await flush();
    const decision = await first<{ reason_codes: string; algorithm_version: string; taxonomy_version: string; evidence_strength: string }>(db, "SELECT reason_codes, algorithm_version, taxonomy_version, evidence_strength FROM ad_decisions WHERE id = ?", served.ad.decisionId);
    expect(decision?.reason_codes).toContain("need_match:electrical_distribution");
    expect(decision?.algorithm_version).toMatch(/^match-/);

    const t = served.ad.token;
    const opts = { secret: signingSecret()!, env: "test" as const };
    const req = { userAgent: UA, origin: ORIGIN, expectedOrigin: ORIGIN };
    for (const k of ["rendered", "measurable", "viewable"]) expect(await acceptViewEvent(db, { t, k }, req, opts)).toMatchObject({ counted: true });
    const click = await acceptClick(db, t, "inquiry", "en", { userAgent: UA }, { ...opts, origin: ORIGIN, now: Date.now() + 2_000 });
    expect(click).toMatchObject({ counted: true, location: `${ORIGIN}/ads/request/${t}` });

    const sent = await submitInquiry(db, inquiryInput(t), opts);
    expect(sent).toMatchObject({ ok: true, duplicate: false, attribution: "attributed", supplier: "Example Electrical Supply" });
    expect(await deliverOutbox(db, { adapter: "test_log" })).toEqual({ sent: 1, failed: 0 });
    const inbox = await inquiriesOf(db, a.advertiserId);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ status: "delivered", requester_email: "sam@contractor.test", environment: "test", marketing_opt_in: 0 });

    const day = new Date().toISOString().slice(0, 10);
    const report = await campaignReport(db, a.advertiserId, campaignA, "test", { from: day, to: day });
    expect(report).toMatchObject({ environment: "test", served: 1, rendered: 1, measurable: 1, viewable: 1, clicks: 1, inquiries: 1, invalidEvents: 0, salesReported: 0, salesValueMinor: null, viewableRate: 1, clickRate: 1, inquiryRate: 1 });
    expect(report?.forecast).toEqual({ available: false, note: "Insufficient history" });
    // One served row is below the cohort minimum: suppressed, not "100%".
    expect(report?.byPlacement[0]).toMatchObject({ suppressed: true });

    const inquiryId = (sent as { inquiryId: string }).inquiryId;
    await setInquiryStatus(db, a.advertiserId, inquiryId, "quoted", SEED.a.userId, null);
    await reportSale(db, a.advertiserId, inquiryId, { reference: "SO-1001", outcomeDate: day, currency: "CAD", amountMinor: 1_250_000 }, SEED.a.userId);
    const after = await campaignReport(db, a.advertiserId, campaignA, "test", { from: day, to: day });
    expect(after).toMatchObject({ qualified: 1, salesReported: 1, salesValueMinor: 1_250_000, salesCurrency: "CAD" });
    const csv = reportCsv(after!, "Ontario electrical pilot");
    expect(csv).toContain("TEST (not real delivery or money)");
    expect(csv).toContain("Supplier-reported value,CAD 12500.00");
    // Test data never shows up as live.
    expect(await campaignReport(db, a.advertiserId, campaignA, "live", { from: day, to: day })).toMatchObject({ served: 0, inquiries: 0, viewableRate: null });
  });
});

describe("scenario 1: concurrent booking and late payment never make two owners", () => {
  it("two suppliers holding the same key at once: exactly one wins", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const r = await rival(db);
    const results = await Promise.allSettled([
      startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u1", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" }),
      startHold(db, { advertiserId: r.m.advertiserId, campaignId: r.campaignId, actorId: "u2", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toBeInstanceOf(AdsError);
    expect(lost.reason.code).toBe("taken");
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(1);
  });

  it("a payment after the hold lapsed and the key went to someone else becomes an exception, not a second owner", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const r = await rival(db);
    const t0 = Date.now();
    const holdA = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u1", legacy: NO_LEGACY, environment: "test", provider: "stripe", now: new Date(t0) });
    await attachCheckout(db, holdA.billingPeriodId, `cs_test_${holdA.billingPeriodId}`);
    // 40 minutes later the hold has lapsed; the rival takes the key and pays.
    const holdR = await startHold(db, { advertiserId: r.m.advertiserId, campaignId: r.campaignId, actorId: "u2", legacy: NO_LEGACY, environment: "test", provider: "stripe", now: new Date(t0 + 40 * MIN) });
    expect(await applyPaymentEvent(db, paid(holdR.billingPeriodId, t0 + 41 * MIN), new Date(t0 + 41 * MIN))).toBe("applied");
    // Supplier A's (slow) payment arrives afterwards.
    expect(await applyPaymentEvent(db, paid(holdA.billingPeriodId, t0 + 42 * MIN), new Date(t0 + 42 * MIN))).toBe("late_payment_conflict");
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(1);
    const owner = await first<{ campaign_id: string }>(db, "SELECT campaign_id FROM ad_reservations WHERE inventory_key = ? AND status = 'reserved'", "CA:ON:electrical:exclusive_supplier");
    expect(owner?.campaign_id).toBe(r.campaignId);
    const ex = await first<{ status: string; exception: string }>(db, "SELECT status, exception FROM ad_billing_periods WHERE id = ?", holdA.billingPeriodId);
    expect(ex).toEqual({ status: "paid", exception: "late_payment_conflict" });
    // Retrying the same late event changes nothing.
    expect(await applyPaymentEvent(db, paid(holdA.billingPeriodId, t0 + 42 * MIN), new Date(t0 + 43 * MIN))).toBe("duplicate");
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(1);
  });

  it("a late payment on a key that is still free takes it back", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const t0 = Date.now();
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u1", legacy: NO_LEGACY, environment: "test", provider: "stripe", now: new Date(t0) });
    await sweepReservations(db, new Date(t0 + 40 * MIN));
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(0);
    expect(await applyPaymentEvent(db, paid(hold.billingPeriodId, t0 + 41 * MIN), new Date(t0 + 41 * MIN))).toBe("applied");
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(1);
  });

  it("legacy sponsors and unapproved campaigns cannot be held", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await expect(startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" })).rejects.toMatchObject({ code: "not_approved" });
    await approve(db, campaignA);
    const legacy = new Map([["CA:ON:electrical:exclusive_supplier", { key: "CA:ON:electrical:exclusive_supplier", sponsorId: "s", sponsorName: "Old Sponsor" }]]);
    await expect(startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy, environment: "test", provider: "test_adapter" })).rejects.toMatchObject({ code: "legacy_owner" });
  });

  it("a payment for the wrong amount is flagged and does not activate", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "stripe" });
    expect(await applyPaymentEvent(db, paid(hold.billingPeriodId, Date.now(), { amountMinor: 100 }))).toBe("amount_mismatch");
    expect(await first(db, "SELECT status FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "held" });
  });
});

describe("scenario 7: provider events (duplicates, out of order, failure, cancellation)", () => {
  async function monthlyOwner(db: D1Binding) {
    const { campaignB, b } = await seeded(db);
    await submitForReview(db, b, campaignB, SEED.b.userId);
    await approve(db, campaignB);
    const t0 = Date.now();
    const hold = await startHold(db, { advertiserId: b.advertiserId, campaignId: campaignB, actorId: SEED.b.userId, legacy: NO_LEGACY, environment: "test", provider: "stripe", now: new Date(t0) });
    await attachCheckout(db, hold.billingPeriodId, "cs_test_monthly");
    const periodEnd = Math.floor((t0 + 30 * DAY) / 1000);
    const ev = paid(hold.billingPeriodId, t0, { eventId: "evt_checkout", checkoutRef: "cs_test_monthly", subscriptionRef: "sub_1", paymentRef: "in_1", amountMinor: 19900, periodEnd });
    return { b, campaignB, hold, t0, periodEnd, ev };
  }
  const res = (db: D1Binding, campaignId: string) => first<{ status: string; paid_through: string; release_at: string | null; release_reason: string | null }>(db, "SELECT status, paid_through, release_at, release_reason FROM ad_reservations WHERE campaign_id = ? ORDER BY created_at DESC", campaignId);

  it("applies each event once; the first-invoice event does not double-count", async () => {
    const db = state.db as D1Binding;
    const { ev, t0, campaignB } = await monthlyOwner(db);
    expect(await applyPaymentEvent(db, ev)).toBe("applied");
    expect(await applyPaymentEvent(db, ev)).toBe("duplicate");
    const firstInvoice: PaymentEvent = { type: "invoice_paid", eventId: "evt_in_1", provider: "stripe", created: Math.floor(t0 / 1000), subscriptionRef: "sub_1", invoiceRef: "in_1", amountMinor: 19900, currency: "CAD", periodStart: null, periodEnd: null, billingReason: "subscription_create" };
    expect(await applyPaymentEvent(db, firstInvoice)).toBe("already_applied");
    expect((await billingPeriods(db, (await membershipFor(db, SEED.b.userId))!.advertiserId, campaignB)).filter((p) => p.status === "paid")).toHaveLength(1);
  });

  it("ignores an older subscription update that arrives after a newer one", async () => {
    const db = state.db as D1Binding;
    const { ev, t0, campaignB } = await monthlyOwner(db);
    await applyPaymentEvent(db, ev);
    const upd = (id: string, created: number, cancel: boolean): PaymentEvent => ({ type: "subscription_updated", eventId: id, provider: "stripe", created, subscriptionRef: "sub_1", cancelAtPeriodEnd: cancel, currentPeriodEnd: Math.floor((t0 + 30 * DAY) / 1000), status: "active" });
    const s = Math.floor(t0 / 1000);
    expect(await applyPaymentEvent(db, upd("evt_u2", s + 200, true))).toBe("applied");
    expect(await applyPaymentEvent(db, upd("evt_u1", s + 100, false))).toBe("stale");
    expect(await res(db, campaignB)).toMatchObject({ status: "release_scheduled", release_reason: "cancel_at_period_end" });
    // Cancelling at period end keeps serving until the paid period is over.
    const owner = await first<{ paid_through: string }>(db, "SELECT paid_through FROM ad_reservations WHERE campaign_id = ?", campaignB);
    expect(Date.parse(owner!.paid_through)).toBeGreaterThan(Date.now());
    // Un-cancel (newer event) puts it back.
    expect(await applyPaymentEvent(db, upd("evt_u3", s + 300, false))).toBe("applied");
    expect(await res(db, campaignB)).toMatchObject({ status: "reserved", release_reason: null });
  });

  it("a failed renewal keeps the key for the grace period, then a paid retry restores it", async () => {
    const db = state.db as D1Binding;
    const { ev, t0, campaignB } = await monthlyOwner(db);
    await applyPaymentEvent(db, ev);
    const fail: PaymentEvent = { type: "invoice_failed", eventId: "evt_fail", provider: "stripe", created: Math.floor((t0 + 30 * DAY) / 1000), subscriptionRef: "sub_1", invoiceRef: "in_2" };
    expect(await applyPaymentEvent(db, fail, new Date(t0 + 30 * DAY))).toBe("applied");
    const r = await res(db, campaignB);
    expect(r).toMatchObject({ status: "release_scheduled", release_reason: "renewal_failed" });
    // Seven days of grace after the later of the paid-through date and the failure (Stripe times are whole seconds).
    expect(Date.parse(r!.release_at!) - Date.parse(r!.paid_through)).toBeGreaterThanOrEqual(7 * DAY);
    expect(Date.parse(r!.release_at!) - Date.parse(r!.paid_through)).toBeLessThan(7 * DAY + 1_000);
    // Nobody else can take the key during the grace period.
    const other = await rival(db, { org: "o3", user: "u3", region: "BC", trade: "plumbing" });
    await expect(startHold(db, { advertiserId: other.m.advertiserId, campaignId: other.campaignId, actorId: "u3", legacy: NO_LEGACY, environment: "test", provider: "stripe", now: new Date(t0 + 31 * DAY) })).rejects.toMatchObject({ code: "taken" });
    const retry: PaymentEvent = { type: "invoice_paid", eventId: "evt_retry", provider: "stripe", created: Math.floor((t0 + 32 * DAY) / 1000), subscriptionRef: "sub_1", invoiceRef: "in_2", amountMinor: 19900, currency: "CAD", periodStart: Math.floor((t0 + 30 * DAY) / 1000), periodEnd: Math.floor((t0 + 60 * DAY) / 1000), billingReason: "subscription_cycle" };
    expect(await applyPaymentEvent(db, retry, new Date(t0 + 32 * DAY))).toBe("applied");
    expect(await res(db, campaignB)).toMatchObject({ status: "reserved", release_reason: null });
    expect(await first(db, "SELECT COUNT(*) AS n FROM ad_billing_periods WHERE subscription_ref = 'sub_1' AND status = 'past_due'")).toEqual({ n: 0 });
  });

  it("if the grace period runs out the key is released; a deleted subscription serves until paid-through", async () => {
    const db = state.db as D1Binding;
    const { ev, t0, campaignB } = await monthlyOwner(db);
    await applyPaymentEvent(db, ev);
    await applyPaymentEvent(db, { type: "subscription_deleted", eventId: "evt_del", provider: "stripe", created: Math.floor(t0 / 1000) + 10, subscriptionRef: "sub_1" }, new Date(t0 + DAY));
    expect(await res(db, campaignB)).toMatchObject({ status: "release_scheduled", release_reason: "subscription_ended" });
    await sweepReservations(db, new Date(t0 + 29 * DAY));
    expect((await res(db, campaignB))?.status).toBe("release_scheduled");
    await sweepReservations(db, new Date(t0 + 31 * DAY));
    expect((await res(db, campaignB))?.status).toBe("released");
  });

  it("a refund ends service; a dispute keeps it; pause never touches billing", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "stripe" });
    await applyPaymentEvent(db, paid(hold.billingPeriodId, Date.now()));
    await setDeliveryPaused(db, a, campaignA, true, SEED.a.userId);
    expect(await first(db, "SELECT status FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "reserved" });
    expect(await first(db, "SELECT status FROM ad_billing_periods WHERE id = ?", hold.billingPeriodId)).toEqual({ status: "paid" });
    // Paused owner: the slot shows nothing rather than a competitor or a house ad.
    expect(await serveAd(torontoPage())).toMatchObject({ kind: "empty" });
    await setDeliveryPaused(db, a, campaignA, false, SEED.a.userId);
    await applyPaymentEvent(db, { type: "disputed", eventId: "evt_dp", provider: "stripe", created: 1, paymentRef: `pi_${hold.billingPeriodId}`, invoiceRef: null });
    expect(await first(db, "SELECT status FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "reserved" });
    await applyPaymentEvent(db, { type: "refunded", eventId: "evt_rf", provider: "stripe", created: 2, paymentRef: `pi_${hold.billingPeriodId}`, invoiceRef: null });
    expect(await first(db, "SELECT status, release_reason FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "released", release_reason: "refunded" });
    expect(await serveAd(torontoPage())).toMatchObject({ kind: "fallback" });
  });

  it("an expired checkout releases the hold at once", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "stripe" });
    await attachCheckout(db, hold.billingPeriodId, "cs_test_exp");
    expect(await applyPaymentEvent(db, { type: "checkout_expired", eventId: "evt_exp", provider: "stripe", created: 1, checkoutRef: "cs_test_exp" })).toBe("applied");
    expect(await activeOn(db, "CA:ON:electrical:exclusive_supplier")).toBe(0);
  });

  it("the webhook route checks the signature and the mode before applying anything", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "stripe" });
    const secret = "whsec_test_ads_only";
    vi.stubEnv("PMRFP_ADS_STRIPE_WEBHOOK_SECRET", secret);
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_not_a_real_key");
    const { POST } = await import("@/app/api/ads/billing/webhook/route");
    const event = (livemode: boolean) => JSON.stringify({
      id: `evt_${livemode}`, object: "event", type: "checkout.session.completed", created: Math.floor(Date.now() / 1000), livemode,
      data: { object: { id: "cs_test_hook", object: "checkout.session", client_reference_id: hold.billingPeriodId, metadata: { product: "pmrfp_supplier_ad", billing_period_id: hold.billingPeriodId }, amount_total: 19900, currency: "cad", payment_status: "paid", payment_intent: "pi_hook", subscription: null, invoice: null } },
    });
    const post = (payload: string, header: string) => POST(new Request("http://localhost/api/ads/billing/webhook", { method: "POST", body: payload, headers: { "stripe-signature": header } }));
    const stripe = new Stripe("sk_test_not_a_real_key");
    const good = event(false);
    expect((await post(good, "t=1,v1=forged")).status).toBe(400);
    const live = event(true);
    expect((await post(live, stripe.webhooks.generateTestHeaderString({ payload: live, secret }))).status).toBe(400);
    expect(await first(db, "SELECT status FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "held" });
    const ok = await post(good, stripe.webhooks.generateTestHeaderString({ payload: good, secret }));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ received: true, result: "applied" });
    const again = await post(good, stripe.webhooks.generateTestHeaderString({ payload: good, secret }));
    expect(await again.json()).toMatchObject({ result: "duplicate" });
    expect(await first(db, "SELECT status FROM ad_reservations WHERE id = ?", hold.reservationId)).toEqual({ status: "reserved" });
  });
});

describe("scenario 8: one advertiser never sees another's data", () => {
  it("reports, inquiries, billing, campaigns, exports and actions are scoped to the member's own advertiser", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a, b } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    const served = await serveAd(torontoPage());
    if (served.kind !== "ad") throw new Error("expected an ad");
    const sent = await submitInquiry(db, inquiryInput(served.ad.token), { secret: signingSecret()!, env: "test" });
    const inquiryId = (sent as { inquiryId: string }).inquiryId;
    const day = new Date().toISOString().slice(0, 10);

    expect(await campaignReport(db, b.advertiserId, campaignA, "test", { from: day, to: day })).toBeNull();
    expect(await campaignDetail(db, b.advertiserId, campaignA)).toBeNull();
    expect(await inquiriesOf(db, b.advertiserId)).toEqual([]);
    expect(await billingPeriods(db, b.advertiserId, campaignA)).toEqual([]);
    await expect(setInquiryStatus(db, b.advertiserId, inquiryId, "won", SEED.b.userId, null)).rejects.toMatchObject({ code: "not_found" });
    await expect(reportSale(db, b.advertiserId, inquiryId, { reference: "x", outcomeDate: day, currency: "CAD", amountMinor: 1 }, SEED.b.userId)).rejects.toMatchObject({ code: "not_found" });
    await expect(simulateTestPayment(db, b.advertiserId, hold.billingPeriodId)).rejects.toMatchObject({ code: "not_found" });
    await expect(cancelAtPeriodEnd(db, b.advertiserId, campaignA, true)).rejects.toMatchObject({ code: "no_subscription" });
    await expect(setDeliveryPaused(db, b, campaignA, true, SEED.b.userId)).rejects.toMatchObject({ code: "not_found" });
    expect(await first(db, "SELECT delivery_paused FROM ad_campaigns WHERE id = ?", campaignA)).toEqual({ delivery_paused: 0 });

    // CSV export: B asking for A's campaign gets 404; A gets the file.
    const { GET } = await import("@/app/api/ads/reports/[campaign]/route");
    const csv = (who: Membership) => {
      state.auth = { db, membership: who, session: { userId: "x" } };
      return GET(new Request(`http://localhost/api/ads/reports/${campaignA}?from=${day}&to=${day}`), { params: Promise.resolve({ campaign: campaignA }) });
    };
    expect((await csv(b)).status).toBe(404);
    const own = await csv(a);
    expect(own.status).toBe(200);
    expect(await own.text()).toContain("Ontario electrical pilot");
  });
});

describe("scenarios 5, 6 and 9: events, clicks and redirects", () => {
  async function liveAd(db: D1Binding) {
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    const s = await serveAd(torontoPage());
    if (s.kind !== "ad") throw new Error("expected an ad");
    await flush();
    return { campaignA, a, ad: s.ad };
  }
  const opts = () => ({ secret: signingSecret()!, env: "test" as const });
  const count = (db: D1Binding, kind: string) => first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_events WHERE kind = ? AND valid = 1", kind).then((r) => Number(r?.n));

  it("replays and remounts do not inflate counts; hidden, cross-origin and bot events are filtered", async () => {
    const db = state.db as D1Binding;
    const { ad } = await liveAd(db);
    const req = { userAgent: UA, origin: ORIGIN, expectedOrigin: ORIGIN };
    expect(await acceptViewEvent(db, { t: ad.token, k: "rendered" }, req, opts())).toMatchObject({ counted: true });
    // Remount on the same page view and a replayed request.
    expect(await acceptViewEvent(db, { t: ad.token, k: "rendered" }, req, opts())).toMatchObject({ counted: false, reason: "duplicate" });
    expect(await acceptViewEvent(db, { t: ad.token, k: "rendered" }, req, opts())).toMatchObject({ counted: false });
    expect(await count(db, "rendered")).toBe(1);
    // Below the fold: measurable only, never viewable unless the client clock completes.
    expect(await acceptViewEvent(db, { t: ad.token, k: "measurable" }, req, opts())).toMatchObject({ counted: true });
    expect(await count(db, "viewable")).toBe(0);
    expect(await acceptViewEvent(db, { t: ad.token, k: "hidden" }, req, opts())).toMatchObject({ counted: true });
    expect(await count(db, "viewable")).toBe(0);
    expect(await acceptViewEvent(db, { t: ad.token, k: "viewable" }, { ...req, origin: "https://evil.example" }, opts())).toMatchObject({ counted: false, reason: "cross_origin" });
    expect(await count(db, "viewable")).toBe(0);
    expect(await acceptViewEvent(db, { t: "forged.token", k: "viewable" }, req, opts())).toMatchObject({ status: 400, counted: false });
    expect(await acceptViewEvent(db, { t: ad.token, k: "clicked" }, req, opts())).toMatchObject({ status: 400 });
  });

  it("a valid quick click counts without any view event; too-fast, prefetch and bot clicks do not", async () => {
    const db = state.db as D1Binding;
    const { ad } = await liveAd(db);
    expect(await count(db, "viewable")).toBe(0);
    const at = (ms: number) => ({ ...opts(), origin: ORIGIN, now: Date.now() + ms });
    expect(await acceptClick(db, ad.token, "site", "en", { userAgent: UA, purpose: "prefetch" }, at(2_000))).toMatchObject({ counted: false, reason: "prefetch" });
    expect(await acceptClick(db, ad.token, "site", "en", { userAgent: "Googlebot/2.1 (+http://www.google.com/bot.html)" }, at(2_000))).toMatchObject({ counted: false, reason: "non_human_agent" });
    const quick = await acceptClick(db, ad.token, "site", "en", { userAgent: UA }, at(1_500));
    expect(quick.counted).toBe(true);
    expect(await count(db, "viewable")).toBe(0);
    expect(await acceptClick(db, ad.token, "site", "en", { userAgent: UA }, at(3_000))).toMatchObject({ counted: false, reason: "duplicate" });
    expect(await count(db, "click_valid")).toBe(1);
    const fresh = await serveAd(torontoPage());
    if (fresh.kind !== "ad") throw new Error("expected an ad");
    expect(await acceptClick(db, fresh.ad.token, "site", "en", { userAgent: UA }, { ...opts(), origin: ORIGIN, now: Date.now() + 50 })).toMatchObject({ counted: false, reason: "too_fast" });
  });

  it("redirects only to the approved destination, with central UTMs, whatever the request says", async () => {
    const db = state.db as D1Binding;
    const { ad, campaignA } = await liveAd(db);
    const at = { ...opts(), origin: ORIGIN, now: Date.now() + 2_000 };
    const site = await acceptClick(db, ad.token, "https://evil.example/phish", "en", { userAgent: UA }, at);
    const u = new URL(site.location);
    expect(u.origin).toBe("https://example.com");
    expect(u.searchParams.get("utm_source")).toBe("pmrfp");
    expect(u.searchParams.get("utm_medium")).toBe("display");
    expect(u.searchParams.get("utm_campaign")).toBe(campaignA);
    expect(u.searchParams.get("utm_content")).toBe("opportunity_detail_supplier");
    // Inquiry links stay on PMRFP; an odd language falls back to English.
    expect((await acceptClick(db, ad.token, "inquiry", "../../evil", { userAgent: UA }, at)).location).toBe(`${ORIGIN}/ads/request/${ad.token}`);
    // A forged token goes home.
    expect((await acceptClick(db, `${ad.token.split(".")[0]}.AAAA`, "site", "en", { userAgent: UA }, at)).location).toBe(`${ORIGIN}/`);
    // If the advertiser's approved domain changes, the old destination is refused.
    await db.prepare("UPDATE ad_advertisers SET approved_domain = 'other-domain.ca'").run();
    expect(await acceptClick(db, ad.token, "site", "en", { userAgent: UA }, at)).toMatchObject({ location: `${ORIGIN}/`, reason: "destination_rejected" });
    // A stopped campaign sends clicks home.
    await db.prepare("UPDATE ad_campaigns SET emergency_disabled = 1").run();
    expect(await acceptClick(db, ad.token, "inquiry", "en", { userAgent: UA }, at)).toMatchObject({ location: `${ORIGIN}/`, reason: "not_available" });
  });

  it("previews are never counted and cannot be used to submit requests", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await liveAd(db);
    const p = previewAd({ campaignId: campaignA, advertiserId: a.advertiserId, creativeId: "cv", supplierName: "Example Electrical Supply", branchName: null, headline: "h", body: "b", ctaType: "materials_quote", ctaLabel: "c", why: "w", placement: "opportunity_detail_supplier" })!;
    expect(await acceptViewEvent(db, { t: p.token, k: "rendered" }, { userAgent: UA, origin: ORIGIN, expectedOrigin: ORIGIN }, opts())).toMatchObject({ counted: false, reason: "preview" });
    expect(await submitInquiry(db, inquiryInput(p.token), opts())).toEqual({ ok: false, errors: { form: "invalidLink" } });
  });
});

describe("scenario 10: inquiries are idempotent and notifications recover", () => {
  async function token(db: D1Binding) {
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    const s = await serveAd(torontoPage());
    if (s.kind !== "ad") throw new Error("expected an ad");
    return { t: s.ad.token, a };
  }
  const opts = () => ({ secret: signingSecret()!, env: "test" as const });

  it("a double submit (or a retry) creates one request and one notification", async () => {
    const db = state.db as D1Binding;
    const { t } = await token(db);
    const input = inquiryInput(t);
    const [x, y] = await Promise.all([submitInquiry(db, input, opts()), submitInquiry(db, input, opts())]);
    expect(x.ok && y.ok).toBe(true);
    expect((x as { inquiryId: string }).inquiryId).toBe((y as { inquiryId: string }).inquiryId);
    expect(await submitInquiry(db, input, opts())).toMatchObject({ ok: true, duplicate: true });
    expect(await first(db, "SELECT COUNT(*) AS n FROM ad_inquiries")).toEqual({ n: 1 });
    expect(await first(db, "SELECT COUNT(*) AS n FROM ad_outbox")).toEqual({ n: 1 });
  });

  it("requires consent, a real form and human timing; spam is held without notifying anyone", async () => {
    const db = state.db as D1Binding;
    const { t } = await token(db);
    expect(await submitInquiry(db, inquiryInput(t, { consent: false }), opts())).toMatchObject({ ok: false, errors: { consent: "consent" } });
    expect(await submitInquiry(db, inquiryInput(t, { formSig: "forged" }), opts())).toMatchObject({ ok: false, errors: { form: "generic" } });
    const fast = inquiryInput(t);
    const issued = Date.now() - 500;
    expect(await submitInquiry(db, { ...fast, formIssuedAt: issued, formSig: signForm(fast.formKey, issued, signingSecret()!) }, opts())).toMatchObject({ ok: false, errors: { form: "tooFast" } });
    expect(await submitInquiry(db, inquiryInput(t, { website: "http://spam.example" }), opts())).toMatchObject({ ok: true });
    expect(await first(db, "SELECT status, valid FROM ad_inquiries")).toEqual({ status: "spam_review", valid: 0 });
    expect(await first(db, "SELECT COUNT(*) AS n FROM ad_outbox")).toEqual({ n: 0 });
  });

  it("a failed email is retried with backoff and the request is never lost", async () => {
    const db = state.db as D1Binding;
    const { t, a } = await token(db);
    const sent = await submitInquiry(db, inquiryInput(t), opts());
    const id = (sent as { inquiryId: string }).inquiryId;
    const t0 = Date.now();
    const broken = async () => { throw new Error("smtp down"); };
    expect(await deliverOutbox(db, { adapter: "email", notify: broken, now: t0 })).toEqual({ sent: 0, failed: 1 });
    expect(await first(db, "SELECT status FROM ad_inquiries WHERE id = ?", id)).toEqual({ status: "delivery_failed" });
    expect((await inquiriesOf(db, a.advertiserId)).map((r) => r.id)).toEqual([id]); // still in the inbox
    expect(await deliverOutbox(db, { adapter: "email", notify: broken, now: t0 + 30_000 })).toEqual({ sent: 0, failed: 0 }); // backoff
    const delivered: string[] = [];
    expect(await deliverOutbox(db, { adapter: "email", notify: async ({ recipient }) => { delivered.push(recipient); }, now: t0 + 2 * MIN })).toEqual({ sent: 1, failed: 0 });
    expect(delivered).toEqual(["pricing@example-electrical.test"]);
    expect(await first(db, "SELECT status FROM ad_inquiries WHERE id = ?", id)).toEqual({ status: "delivered" });
    const history = await first<{ from_status: string }>(db, "SELECT from_status FROM ad_inquiry_history WHERE inquiry_id = ? AND to_status = 'delivered'", id);
    expect(history?.from_status).toBe("delivery_failed");
    expect(await deliverOutbox(db, { adapter: "email", notify: async () => { delivered.push("again"); }, now: t0 + DAY })).toEqual({ sent: 0, failed: 0 });
    expect(delivered).toHaveLength(1);
  });

  it("gives up after six tries and leaves the request in the inbox", async () => {
    const db = state.db as D1Binding;
    const { t } = await token(db);
    await submitInquiry(db, inquiryInput(t), opts());
    const broken = async () => { throw new Error("smtp down"); };
    for (let i = 0; i < 6; i++) await deliverOutbox(db, { adapter: "email", notify: broken, now: Date.now() + i * DAY });
    expect(await first(db, "SELECT status, attempts FROM ad_outbox")).toEqual({ status: "dead", attempts: 6 });
  });
});

describe("scenario 11: zero and unavailable numbers are shown honestly", () => {
  it("a campaign with no delivery reports zeros and unknown rates, not invented ones", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    const day = new Date().toISOString().slice(0, 10);
    const r = await campaignReport(db, a.advertiserId, campaignA, "test", { from: day, to: day });
    expect(r).toMatchObject({ served: 0, rendered: 0, viewable: 0, clicks: 0, inquiries: 0, measurableRate: null, viewableRate: null, clickRate: null, inquiryRate: null, salesValueMinor: null, byPlacement: [], byRegion: [] });
    expect(reportCsv(r!, "x")).toContain("Supplier-reported value,Not reported");
  });
});

describe("scenario 12: pages keep working when the ad service fails", () => {
  it("falls back when ads are off, the database is missing or broken, or the snapshot errors", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    expect((await serveAd(torontoPage())).kind).toBe("ad");

    vi.stubEnv("PMRFP_ADS_ENABLED", "");
    expect(await serveAd(torontoPage())).toEqual({ kind: "fallback", reason: "disabled" });
    vi.stubEnv("PMRFP_ADS_ENABLED", "1");

    state.db = null;
    expect(await serveAd(torontoPage())).toEqual({ kind: "fallback", reason: "unavailable" });
    state.dbError = new Error("D1 down");
    expect(await serveAd(torontoPage())).toEqual({ kind: "fallback", reason: "error" });
    state.dbError = null;
    state.db = { prepare: () => { throw new Error("no such table: ad_campaigns"); }, batch: async () => { throw new Error("x"); } };
    invalidateDelivery();
    expect(await serveAd(torontoPage())).toEqual({ kind: "fallback", reason: "error" });
    state.db = { prepare: () => ({ bind() { return this; }, first: () => new Promise(() => {}), all: () => new Promise(() => {}), run: () => new Promise(() => {}) }), batch: () => new Promise(() => {}) };
    invalidateDelivery();
    expect(await serveAd(torontoPage())).toEqual({ kind: "fallback", reason: "error" }); // 1.5 s timeout
  });

  it("the maintenance and retention jobs run on the same schema", async () => {
    const db = state.db as D1Binding;
    await seeded(db);
    expect(await sweepReservations(db)).toEqual({ expiredHolds: 0, ended: 0, renewalMissing: 0, released: 0 });
    expect(await runRetention(db)).toEqual({ events: 0, decisions: 0, health: 0, webhooks: 0, outbox: 0, inquiriesRedacted: 0 });
  });
});

describe("uploaded pictures and link tags", () => {
  const memoryStore = () => {
    const files = new Map<string, Buffer>();
    return { kind: "local" as const, files, put: async (id: string, data: Buffer) => (files.set(id, data), true), get: async (id: string) => files.get(id) ?? null };
  };
  const picture = { data: Buffer.from("webp-bytes"), width: 1600, height: 900, dominant: "#a0b0c0" };
  const creative = (over: Partial<Parameters<typeof addCreativeVersion>[4]> = {}) => ({
    headline: "Panels, breakers and wire for Ontario jobs", body: "Contractor pricing on distribution gear. Same-week delivery in the GTA.",
    ctaType: "supplier_visit" as const, ctaLabel: "Visit website", destinationUrl: "https://example.com/contractors", language: "en" as const, branchId: null, ...over,
  });

  it("a creative can use only its own advertiser's uploads, of the right kind", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a, b, campaignB } = await seeded(db);
    const store = memoryStore();
    const mine = await saveAsset(db, a, SEED.a.userId, "image", picture, store);
    const logo = await saveAsset(db, a, SEED.a.userId, "logo", { ...picture, width: 256, height: 256 }, store);
    expect(store.files.has(mine.id)).toBe(true);
    expect(await addCreativeVersion(db, a, campaignA, SEED.a.userId, creative({ imageAssetId: mine.id, logoAssetId: logo.id, imageFocalX: 20, imageFit: "contain", imageAlt: "Breaker panels" }))).toBe(2);
    // Another supplier cannot point at A's picture, and a logo is not a picture.
    await expect(addCreativeVersion(db, b, campaignB, SEED.b.userId, creative({ destinationUrl: "https://example.org/trade", imageAssetId: mine.id }))).rejects.toMatchObject({ code: "bad_input" });
    await expect(addCreativeVersion(db, a, campaignA, SEED.a.userId, creative({ imageAssetId: logo.id }))).rejects.toMatchObject({ code: "bad_input" });
    // A viewer cannot upload.
    await expect(saveAsset(db, { ...a, role: "viewer" }, SEED.a.userId, "image", picture, store)).rejects.toMatchObject({ code: "forbidden" });
    // A failed storage write leaves no usable asset behind.
    await expect(saveAsset(db, a, SEED.a.userId, "image", picture, { ...store, put: async () => false })).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(await first<{ n: number }>(db, "SELECT COUNT(*) AS n FROM ad_creative_assets WHERE status = 'ready'")).toEqual({ n: 2 });
  });

  it("serves first-party crops; the picture is public only while the approved version delivers", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    const store = memoryStore();
    const img = await saveAsset(db, a, SEED.a.userId, "image", picture, store);
    await addCreativeVersion(db, a, campaignA, SEED.a.userId, creative({ imageAssetId: img.id, imageFocalX: 10, imageFocalY: 90 }));
    await submitForReview(db, a, campaignA, SEED.a.userId);
    const version = await pendingCreative(db, campaignA);
    expect(await mediaForVersion(db, version, true)).toMatchObject({ isPublic: false, focalX: 10, focalY: 90, fit: "cover", image: { id: img.id, dominant: "#a0b0c0" } });
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    expect((await mediaForVersion(db, version, true))?.isPublic).toBe(true);
    expect((await mediaForVersion(db, version, false))?.isPublic).toBe(false);
    const s = await serveAd(torontoPage());
    if (s.kind !== "ad") throw new Error("expected an ad");
    expect(s.ad.image?.src.landscape).toBe(`/ads/media/${version}/landscape.webp`);
    expect(s.ad.image?.background).toBe("#a0b0c0");
    expect(s.ad.logo).toBeNull();
    expect(s.ad.host).toBe("example.com");
    await db.prepare("UPDATE ad_campaigns SET emergency_disabled = 1").run();
    expect((await mediaForVersion(db, version, true))?.isPublic).toBe(false);
  });

  it("a click lands on the supplier's own link with their tags, macros filled in", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    await addCreativeVersion(db, a, campaignA, SEED.a.userId, creative({ trackingMode: "own", linkTags: [["aff", "pmrfp-{region}-{trade}"], ["sub", "{click_id}"], ["utm_source", "pmrfp-ads"]] }));
    // Unsafe tags never get stored.
    await expect(addCreativeVersion(db, a, campaignA, SEED.a.userId, creative({ linkTags: [["url", "https://evil.example"]] }))).rejects.toBeInstanceOf(AdsError);
    await submitForReview(db, a, campaignA, SEED.a.userId);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    const s = await serveAd(torontoPage());
    if (s.kind !== "ad") throw new Error("expected an ad");
    const click = await acceptClick(db, s.ad.token, "site", "fr", { userAgent: UA }, { secret: signingSecret()!, env: "test", origin: ORIGIN, now: Date.now() + 2_000 });
    const u = new URL(click.location);
    expect(u.origin + u.pathname).toBe("https://example.com/contractors");
    expect(u.searchParams.get("aff")).toBe("pmrfp-ON-electrical");
    expect(u.searchParams.get("sub")).toBe(s.ad.decisionId);
    expect(u.searchParams.get("utm_source")).toBe("pmrfp-ads");
    expect(u.searchParams.get("utm_campaign")).toBeNull();
  });

  it("the upload and picture routes refuse other sites, strangers and non-images", async () => {
    const db = state.db as D1Binding;
    const { campaignA, a } = await seeded(db);
    vi.stubEnv("PMRFP_ADS_ASSET_DIR", mkdtempSync(join(tmpdir(), "ads-assets-")));
    const upload = await import("@/app/api/ads/assets/route");
    const original = await import("@/app/api/ads/assets/[id]/route");
    const media = await import("@/app/ads/media/[version]/[file]/route");
    const png = await sharp({ create: { width: 1400, height: 800, channels: 3, background: "#2a6f97" } }).png().toBuffer();
    const post = (body: Buffer | string, site = "same-origin", kind = "image") => {
      const f = new FormData();
      f.set("file", new File([typeof body === "string" ? body : new Uint8Array(body)], "picture.png", { type: "image/png" }));
      f.set("kind", kind);
      return upload.POST(new Request("http://localhost/api/ads/assets", { method: "POST", body: f, headers: { "sec-fetch-site": site } }));
    };
    expect((await post(png, "cross-site")).status).toBe(403);
    expect((await post(png)).status).toBe(404); // not signed in as an advertiser
    state.auth = { db, membership: a, userId: SEED.a.userId };
    expect((await post(png, "cross-site")).status).toBe(403);
    expect((await post("<svg xmlns='http://www.w3.org/2000/svg'/>")).status).toBe(422);
    const ok = await post(png);
    expect(ok.status).toBe(201);
    const asset = (await ok.json()) as { id: string; width: number; height: number; url: string };
    expect(asset).toMatchObject({ width: 1400, height: 800, url: `/api/ads/assets/${asset.id}` });
    const get = (id: string) => original.GET(new Request(`http://localhost/api/ads/assets/${id}`), { params: Promise.resolve({ id }) });
    const mine = await get(asset.id);
    expect(mine.status).toBe(200);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
    expect(mine.headers.get("content-type")).toBe("image/webp");
    // The uncropped upload is only for its own advertiser.
    state.auth = { db, membership: (await membershipFor(db, SEED.b.userId))!, userId: SEED.b.userId };
    expect((await get(asset.id)).status).toBe(404);
    state.auth = null;
    expect((await get(asset.id)).status).toBe(404);

    // Crops: hidden until the approved version delivers, then public and cacheable.
    await addCreativeVersion(db, a, campaignA, SEED.a.userId, {
      headline: "Panels, breakers and wire for Ontario jobs", body: "Contractor pricing on distribution gear.", ctaType: "supplier_visit", ctaLabel: "Visit website",
      destinationUrl: "https://example.com/contractors", language: "en", branchId: null, imageAssetId: asset.id,
    });
    await submitForReview(db, a, campaignA, SEED.a.userId);
    const version = await pendingCreative(db, campaignA);
    const crop = (file: string) => media.GET(new Request(`http://localhost/ads/media/${version}/${file}`), { params: Promise.resolve({ version, file }) });
    expect((await crop("landscape.webp")).status).toBe(404);
    await approve(db, campaignA);
    const hold = await startHold(db, { advertiserId: a.advertiserId, campaignId: campaignA, actorId: "u", legacy: NO_LEGACY, environment: "test", provider: "test_adapter" });
    await simulateTestPayment(db, a.advertiserId, hold.billingPeriodId);
    const wide = await crop("landscape.webp");
    expect(wide.status).toBe(200);
    expect(wide.headers.get("cache-control")).toMatch(/^public/);
    expect(wide.headers.get("x-content-type-options")).toBe("nosniff");
    const meta = await sharp(Buffer.from(await wide.arrayBuffer())).metadata();
    expect([meta.width, meta.height, meta.format]).toEqual([1200, 628, "webp"]);
    expect((await crop("logo.webp")).status).toBe(404); // no logo uploaded
    expect((await crop("huge.webp")).status).toBe(404);
    expect((await crop("../../etc/passwd")).status).toBe(404);
  });
});
