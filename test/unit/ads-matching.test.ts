/**
 * Supplier ads: the matcher, the context adapter and the pure helpers.
 * Verification scenarios covered here: 2 (never serve unapproved / unpaid /
 * out-of-coverage / wrong country), 3 (provincial blocks national), 4 (context
 * is public-only), 5 (viewability rule), 9 (destination checks), 11 (empty,
 * zero and suppressed metrics).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { listContext, opportunityContext, type PublicAdContext, tradeKey, tradeRegionContext } from "@/lib/ads/context";
import { decide, type DeliveryCampaign, scoreCampaign, WEIGHTS } from "@/lib/ads/decision";
import { checkDestination, trackedUrl } from "@/lib/ads/destination";
import { inventoryKey, legacyOwners, nationalKey, type LegacyOwner } from "@/lib/ads/inventory";
import { canTransition, statusSummary } from "@/lib/ads/lifecycle";
import { breakdownRow, forecast, formatRate, money, rate } from "@/lib/ads/metrics";
import { classifyNeeds } from "@/lib/ads/taxonomy";
import { signDecision, verifyDecision, type DecisionClaims } from "@/lib/ads/token";
import { ViewabilityTimer } from "@/lib/ads/viewability";
import type { PaidSponsor } from "@/lib/sponsors/model";

const NOW = new Date("2026-12-02T15:00:00Z");
const PAID_THROUGH = "2026-12-30T15:00:00.000Z";
const NO_FLAGS = new Map<string, boolean>();
const NO_LEGACY = new Map<string, LegacyOwner>();

function ctx(over: Partial<PublicAdContext> = {}): PublicAdContext {
  return {
    placement: "opportunity_detail_supplier", country: "CA", regionCode: "ON", regionLabel: "Ontario", city: "Toronto",
    trades: ["electrical"], needs: classifyNeeds("Replace the main electrical panel and breakers"), daysToDeadline: 12, lang: "en",
    subject: "toronto-panel-upgrade", subjectLabel: "Toronto, Ontario", opportunityTitle: "Panel upgrade", blocked: null, ...over,
  };
}

function campaign(over: Partial<DeliveryCampaign> = {}): DeliveryCampaign {
  const scope = over.scope ?? "provincial";
  const region = over.regionCode ?? (scope === "national" ? "*" : "ON");
  const trade = over.trade ?? "electrical";
  return {
    campaignId: "camp-on", advertiserId: "adv-1", advertiserName: "Example Electrical Supply", advertiserStatus: "active",
    country: "CA", regionCode: region, trade, scope, inventoryKey: scope === "national" ? nationalKey("CA", trade) : inventoryKey("CA", region, trade),
    configStatus: "approved", deliveryPaused: false, emergencyDisabled: false, startDate: null, endDate: null, offerExpiresAt: null, targetingVersion: 1,
    creative: { id: "cv-1", version: 1, headline: "Panels in stock", body: "Contractor pricing.", ctaType: "materials_quote", ctaLabel: "Request a quote", destinationUrl: "https://example.com/x", language: "en", reviewStatus: "approved" },
    branch: { id: "br-1", name: "Toronto West", regionCode: "ON", city: "Toronto", markets: ["toronto", "mississauga"], coverageVerified: false },
    productFamilies: [{ family: "electrical_distribution", verified: false }],
    reservation: { id: "res-1", status: "reserved", paidThrough: PAID_THROUGH },
    ...over,
  };
}

const run = (campaigns: DeliveryCampaign[], c = ctx(), legacy = NO_LEGACY, minScore = 65) =>
  decide({ ctx: c, campaigns, legacy, flags: NO_FLAGS, now: NOW, minScore });

describe("scenario 2: only approved, paid, in-coverage, right-country campaigns serve", () => {
  it("serves an approved, paid, in-area provincial campaign with reasons and versions", () => {
    const d = run([campaign()]);
    expect(d.outcome).toBe("served");
    if (d.outcome !== "served") return;
    expect(d.key).toBe("CA:ON:electrical:exclusive_supplier");
    expect(d.reasonCodes).toContain("provincial_owner");
    expect(d.reasonCodes).toContain("need_match:electrical_distribution");
    expect(d.score).toBeGreaterThanOrEqual(65);
  });

  const cases: [string, Partial<DeliveryCampaign>, Partial<PublicAdContext>, string][] = [
    ["unapproved (creative still in review)", { creative: { ...campaign().creative!, reviewStatus: "pending_review" } }, {}, "creative_not_approved"],
    ["unpaid (only a checkout hold)", { reservation: { id: "r", status: "held", paidThrough: null } }, {}, "not_paid"],
    ["no reservation at all", { reservation: null }, {}, "not_paid"],
    ["paid period over", { reservation: { id: "r", status: "reserved", paidThrough: "2026-12-01T00:00:00Z" } }, {}, "not_paid"],
    ["paused by the supplier", { deliveryPaused: true }, {}, "delivery_paused"],
    ["stopped by PMRFP", { emergencyDisabled: true }, {}, "emergency_disabled"],
    ["suspended advertiser", { advertiserStatus: "suspended" }, {}, "advertiser_suspended"],
    ["out of the branch's service area", {}, { city: "Ottawa" }, "outside_service_area"],
    ["wrong language", {}, { lang: "fr" }, "language_mismatch"],
    ["offer expired", { offerExpiresAt: "2026-12-01T00:00:00Z" }, {}, "offer_expired"],
  ];
  for (const [label, over, ctxOver, reason] of cases) {
    it(`never serves when ${label}`, () => {
      const d = run([campaign(over)], ctx(ctxOver));
      expect(d.outcome).toBe("no_fill");
      if (d.outcome === "no_fill") expect(d.rejected.flatMap((r) => r.reasons)).toContain(reason);
    });
  }

  it("never serves a Canadian campaign on a U.S. page, even for the same trade", () => {
    const d = run([campaign(), campaign({ campaignId: "nat", scope: "national" })], ctx({ country: "US", regionCode: "NY", regionLabel: "New York", city: "Buffalo" }));
    expect(d.outcome).toBe("no_fill");
  });

  it("never serves a provincial campaign outside its province", () => {
    const d = run([campaign()], ctx({ regionCode: "BC", regionLabel: "British Columbia", city: "Vancouver" }));
    expect(d.outcome).toBe("no_fill");
  });

  it("stays empty on award notices, closed listings and disabled placements", () => {
    expect(run([campaign()], ctx({ blocked: "award_notice" })).outcome).toBe("no_fill");
    const off = decide({ ctx: ctx(), campaigns: [campaign()], legacy: NO_LEGACY, flags: new Map([["opportunity_detail_supplier", false]]), now: NOW, minScore: 65 });
    expect(off).toMatchObject({ outcome: "no_fill", reason: "placement_disabled" });
    const p1 = decide({ ctx: ctx({ placement: "desktop_right_rail" }), campaigns: [campaign()], legacy: NO_LEGACY, flags: new Map([["desktop_right_rail", true]]), now: NOW, minScore: 65 });
    expect(p1).toMatchObject({ outcome: "no_fill", reason: "placement_disabled" });
  });

  it("applies the configurable threshold", () => {
    const weak = campaign({ productFamilies: [{ family: "lighting_fixtures", verified: false }] });
    const s = scoreCampaign(weak, ctx()).score;
    expect(run([weak], ctx(), NO_LEGACY, s + 1)).toMatchObject({ outcome: "no_fill", reason: "below_threshold" });
    expect(run([weak], ctx(), NO_LEGACY, s).outcome).toBe("served");
  });
});

describe("scenario 3: a provincial entitlement blocks national fallback", () => {
  const national = campaign({ campaignId: "nat", advertiserId: "adv-nat", scope: "national", branch: null });

  it("national fills a province nobody owns", () => {
    const d = run([national]);
    expect(d).toMatchObject({ outcome: "served", scope: "national" });
  });

  it("a paused provincial owner still blocks national: the slot stays empty", () => {
    const d = run([campaign({ deliveryPaused: true }), national]);
    expect(d).toMatchObject({ outcome: "no_fill" });
  });

  it("a provincial owner below threshold still blocks national", () => {
    const weak = campaign({ productFamilies: [{ family: "lighting_fixtures", verified: false }] });
    const d = run([weak, national], ctx(), NO_LEGACY, 99);
    expect(d.outcome).toBe("no_fill");
  });

  it("a legacy provincial sponsor keeps its card and blocks national", () => {
    const legacy = new Map<string, LegacyOwner>([["CA:ON:electrical:exclusive_supplier", { key: "CA:ON:electrical:exclusive_supplier", sponsorId: "s1", sponsorName: "Old Sponsor" }]]);
    expect(run([national], ctx(), legacy)).toMatchObject({ outcome: "legacy", reason: "legacy_owner" });
  });

  it("an unpaid provincial hold does not block national", () => {
    const d = run([campaign({ reservation: { id: "r", status: "held", paidThrough: null } }), national]);
    expect(d).toMatchObject({ outcome: "served", scope: "national" });
  });

  it("legacyOwners maps holding province sponsors to keys and skips digest-only ones", () => {
    const base = { id: "s1", slug: "old", name: "Old Sponsor", country: "CA", trades: ["electrical"], regions: ["Ontario"], startDate: "2026-11-01", endDate: "2027-01-01", status: "approved" };
    const owners = legacyOwners([{ ...base, tier: "province" } as unknown as PaidSponsor, { ...base, id: "s2", tier: "digest", trades: ["plumbing"] } as unknown as PaidSponsor], "2026-12-02");
    expect([...owners.keys()]).toEqual(["CA:ON:electrical:exclusive_supplier"]);
  });
});

describe("scoring", () => {
  it("weights sum to 1 and unknown parts are left out and renormalized", () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    const s = scoreCampaign(campaign(), ctx({ needs: [], daysToDeadline: null, city: null }));
    expect(s.components.need.value).toBeNull();
    expect(s.components.timing.value).toBeNull();
    expect(s.components.geography.value).toBeNull();
    // Only trade (0.30 × 1) and supplier (0.10 × 0.6) are known.
    expect(s.score).toBe(Math.round((100 * (0.3 + 0.06)) / 0.4));
    expect(s.evidence).toBe("limited");
  });

  it("is deterministic for the same page and campaigns", () => {
    const a = campaign({ campaignId: "a", inventoryKey: "CA:ON:electrical:exclusive_supplier" });
    const b = campaign({ campaignId: "b", trade: "lighting", inventoryKey: "CA:ON:lighting:exclusive_supplier" });
    const c = ctx({ trades: ["electrical", "lighting"] });
    const first = run([a, b], c);
    for (let i = 0; i < 5; i++) expect(run([b, a], c)).toEqual(first);
  });
});

describe("scenario 4: the context adapter is public-only", () => {
  it("copies only named public fields, even when private fields ride along", () => {
    const listing = {
      slug: "x", title: "Panel upgrade", summary: "Replace breakers", categories: ["Electrical", "Glass and Windows"], province: "Ontario", city: "Toronto",
      deadline: "2026-12-20", status: "open" as const,
      // Private fields a caller might accidentally pass:
      bidAmount: 125000, privateNotes: "owner wants under budget", contactEmail: "pm@example.com", sealedDocuments: ["s3://bucket/sealed.pdf"],
    };
    const c = opportunityContext(listing, { country: "CA", lang: "en", now: NOW });
    const text = JSON.stringify(c);
    expect(text).not.toMatch(/125000|under budget|pm@example\.com|sealed/);
    expect(c.trades).toEqual(["electrical", "glass-and-windows"]);
    expect(c.regionCode).toBe("ON");
  });

  it("blocks award notices, closed listings and past deadlines", () => {
    const base = { slug: "x", title: "t", summary: null, categories: ["Electrical"], province: "Ontario", city: null, deadline: "2026-12-20", status: "open" as const };
    expect(opportunityContext(base, { country: "CA", lang: "en", isAward: true, now: NOW }).blocked).toBe("award_notice");
    expect(opportunityContext({ ...base, status: "closed" }, { country: "CA", lang: "en", now: NOW }).blocked).toBe("listing_not_open");
    expect(opportunityContext({ ...base, deadline: "2026-11-01" }, { country: "CA", lang: "en", now: NOW }).blocked).toBe("deadline_passed");
  });

  it("list placement needs a trade filter and more than 5 organic results", () => {
    expect(listContext({ trade: null, country: "CA", province: "Ontario", organicCount: 20, subject: "l" }, { lang: "en" }).blocked).toBe("no_trade_filter");
    expect(listContext({ trade: "electrical", country: "CA", province: "Ontario", organicCount: 5, subject: "l" }, { lang: "en" }).blocked).toBe("too_few_organic_results");
    expect(listContext({ trade: "electrical", country: "CA", province: "Ontario", organicCount: 6, subject: "l" }, { lang: "en" }).blocked).toBeNull();
    expect(tradeRegionContext({ trade: "Electrical", country: "CA", province: "Ontario", city: "Toronto", subject: "t" }, { lang: "en" }).trades).toEqual(["electrical"]);
    expect(tradeKey("Glass and Windows")).toBe("glass-and-windows");
  });

  it("ads code never imports bid, private-document, session or profile modules", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(f)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src/lib/ads"));
    walk(join(process.cwd(), "src/components/ads"));
    const forbidden = /from\s+["'][^"']*(vps-bid|bids?\/|private-attachments|sealed|bid-results|whoami|supabase\/auth|visitor-geo|tracking)[^"']*["']/;
    const offenders = files.filter((f) => forbidden.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
    // The context adapter and matcher import no database or session code at all.
    for (const f of ["context.ts", "decision.ts"]) {
      const src = readFileSync(join(process.cwd(), "src/lib/ads", f), "utf8");
      expect(src).not.toMatch(/from\s+["'](@\/lib\/(d1|supabase|auth|data)|\.\/(db|store|serve))/);
      expect(src).not.toMatch(/\b(bid_amount|private_note|sealed_document|private_upload)\b/i);
    }
  });
});

describe("scenario 5: viewability rule", () => {
  const timer = () => {
    const sent: string[] = [];
    return { sent, t: new ViewabilityTimer((s) => sent.push(s)) };
  };

  it("needs 50% in view for one continuous second", () => {
    const { sent, t } = timer();
    t.observe(0.6, 0);
    t.tick(999);
    expect(sent).toEqual(["measurable"]);
    t.tick(1000);
    expect(sent).toEqual(["measurable", "viewable"]);
  });

  it("a below-the-fold unit is measurable but never viewable", () => {
    const { sent, t } = timer();
    t.observe(0, 0);
    t.tick(10_000);
    t.observe(0.3, 10_000);
    t.tick(20_000);
    expect(sent).toEqual(["measurable"]);
  });

  it("a hidden tab pauses and resets the clock", () => {
    const { sent, t } = timer();
    t.observe(1, 0);
    t.tick(600);
    t.setTabVisible(false, 600);
    t.tick(5_000);
    expect(sent).not.toContain("viewable");
    t.setTabVisible(true, 5_000);
    t.tick(5_900);
    expect(sent).not.toContain("viewable");
    t.tick(6_000);
    expect(sent).toContain("viewable");
  });

  it("scrolling out restarts the second; each signal fires once", () => {
    const { sent, t } = timer();
    t.observe(0.8, 0);
    t.observe(0.2, 700);
    t.observe(0.8, 800);
    t.tick(1_500);
    expect(sent).not.toContain("viewable");
    t.tick(1_800);
    t.observe(0.9, 3_000);
    t.tick(9_000);
    expect(sent.filter((s) => s === "viewable")).toHaveLength(1);
    expect(sent.filter((s) => s === "measurable")).toHaveLength(1);
  });
});

describe("scenario 9: destinations", () => {
  const ok = (u: string) => checkDestination(u, "example.com");
  it("accepts the approved domain and its subdomains over https", () => {
    expect(ok("https://example.com/contractors?x=1")).toEqual([]);
    expect(ok("https://www.example.com/")).toEqual([]);
    expect(ok("https://shop.example.com/a")).toEqual([]);
  });
  it.each([
    ["http://example.com/", "not_https"],
    ["https://evil.com/", "not_approved_domain"],
    ["https://example.com.evil.com/", "not_approved_domain"],
    ["https://evilexample.com/", "not_approved_domain"],
    ["https://user:pw@example.com/", "credentials"],
    ["https://example.com:8443/", "port"],
    ["https://127.0.0.1/", "ip_literal"],
    ["https://[::1]/", "ip_literal"],
    ["https://2130706433/", "ip_literal"],
    ["https://0x7f000001/", "ip_literal"],
    ["https://localhost/", "internal_host"],
    ["https://metadata.internal/", "internal_host"],
    ["https://example.com/out?url=https://evil.com", "redirector"],
    ["https://example.com/out?next=//evil.com", "redirector"],
    ["javascript:alert(1)", "not_https"],
    ["not a url", "invalid"],
  ])("rejects %s (%s)", (url, problem) => {
    expect(ok(url)).toContain(problem);
  });
  it("adds PMRFP UTMs centrally and keeps the advertiser's own parameters", () => {
    const u = new URL(trackedUrl("https://example.com/p?ref=abc#top", { campaignId: "camp-1", placement: "trade_region_sponsor", medium: "display" }));
    expect(Object.fromEntries(u.searchParams)).toEqual({ ref: "abc", utm_source: "pmrfp", utm_medium: "display", utm_campaign: "camp-1", utm_content: "trade_region_sponsor" });
    expect(u.hash).toBe("#top");
  });
});

describe("decision tokens", () => {
  const claims: DecisionClaims = { d: "dec-1", c: "camp-1", a: "adv-1", v: "cv-1", p: "opportunity_detail_supplier", r: "ON", s: "slug", i: NOW.getTime(), e: NOW.getTime() / 1000 + 60, pv: 0, env: "test" };
  const secret = "x".repeat(40);
  it("verifies, expires and rejects tampering or the wrong environment", () => {
    const t = signDecision(claims, secret);
    expect(verifyDecision(t, secret, "test", NOW.getTime())).toMatchObject({ ok: true, expired: false });
    expect(verifyDecision(t, secret, "test", NOW.getTime() + 61_000)).toMatchObject({ ok: true, expired: true });
    expect(verifyDecision(t, secret, "live", NOW.getTime())).toMatchObject({ ok: false, reason: "wrong_environment" });
    expect(verifyDecision(t, "y".repeat(40), "test", NOW.getTime())).toMatchObject({ ok: false, reason: "bad_signature" });
    const [body, sig] = t.split(".");
    const forged = Buffer.from(JSON.stringify({ ...claims, c: "camp-other" })).toString("base64url");
    expect(verifyDecision(`${forged}.${sig}`, secret, "test")).toMatchObject({ ok: false, reason: "bad_signature" });
    expect(verifyDecision(`${body}.${sig}.x`, secret, "test")).toMatchObject({ ok: false, reason: "malformed" });
  });
  it("carries no personal data: only ids, placement, region code and the public subject", () => {
    expect(Object.keys(claims).sort()).toEqual(["a", "c", "d", "e", "env", "i", "p", "pv", "r", "s", "v"]);
  });
});

describe("scenario 11: empty, zero and suppressed metrics", () => {
  it("a rate with no denominator is unknown, not 0% or 100%", () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(5, 0)).toBeNull();
    expect(rate(0, 10)).toBe(0);
    expect(formatRate(null)).toBe("—");
    expect(formatRate(0)).toBe("0.0%");
  });
  it("small breakdown rows are suppressed, not shown as tiny numbers", () => {
    expect(breakdownRow({ label: "ON", served: 9, viewable: 9, clicks: 9, inquiries: 1 }, 9)).toEqual({ label: "ON", suppressed: true, note: "Fewer than 10 served" });
    expect(breakdownRow({ label: "ON", served: 10, viewable: 0, clicks: 0, inquiries: 0 }, 0)).toMatchObject({ suppressed: false, viewRate: null, clickRate: 0 });
  });
  it("no revenue report is 'Not reported', not $0; forecasts need 14 days", () => {
    expect(money(null, "CAD")).toBe("Not reported");
    expect(money(0, "CAD")).toBe("CAD 0.00");
    expect(forecast(13, Array(13).fill(5))).toEqual({ available: false, note: "Insufficient history" });
    expect(forecast(14, Array(14).fill(5))).toMatchObject({ available: true, low: 150, high: 150 });
  });
});

describe("lifecycle", () => {
  it("allows only defined transitions", () => {
    expect(canTransition("config", "draft", "pending_review")).toBe(true);
    expect(canTransition("config", "draft", "approved")).toBe(false);
    expect(canTransition("reservation", "released", "reserved")).toBe(false);
    expect(canTransition("inquiry", "won", "submitted")).toBe(false);
  });
  it("tells the supplier plainly why an ad is not live, and marks test payments", () => {
    const s = statusSummary({
      configStatus: "approved", hasApprovedCreative: true, deliveryPaused: true, emergencyDisabled: false,
      reservation: { status: "reserved", holdExpiresAt: null, paidThrough: PAID_THROUGH, releaseAt: null },
      billing: { status: "paid", exception: null, cancelAtPeriodEnd: false, environment: "test" },
    }, NOW, true);
    expect(s.payment.label).toMatch(/TEST mode, no money moved/);
    expect(s.delivery).toMatchObject({ code: "paused", reasons: ["Paused by you"] });
    const off = statusSummary({ configStatus: "pending_review", hasApprovedCreative: false, deliveryPaused: false, emergencyDisabled: false, reservation: null, billing: null }, NOW, false);
    expect(off.delivery.reasons).toEqual(["Ads are switched off site-wide until launch", "No approved ad yet", "Not paid for this period"]);
  });
});
