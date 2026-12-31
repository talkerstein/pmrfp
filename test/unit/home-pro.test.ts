import { describe, expect, it } from "vitest";
import { canUpgrade, compareRows, proOffer, proViewer } from "@/lib/home-v2/pro";
import { decideCheckout, parseCheckoutAsk } from "@/lib/billing/checkout-flow";
import { signUpHrefForPlan } from "@/lib/billing/plan-intent";
import { NO_TRIAL } from "@/lib/entitlement/trial";
import { MARKETS } from "@/lib/markets";
import { PLAN_MATRIX } from "@/lib/pricing/plan-matrix";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { PRICING } from "@/lib/site";
import { emailPreview } from "@/lib/tenders/email-preview";
import type { RfpListItem } from "@/lib/data/types";

const PROD = { NODE_ENV: "production" };
const LIVE = { ...PROD, STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_m", STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_a" };
const member = (role: string | null, o: { hasTradeAccess?: boolean; paid?: boolean; trial?: typeof NO_TRIAL } = {}) =>
  ({ hasTradeAccess: false, paid: false, trial: NO_TRIAL, ...o, profile: { primary_role: role } });
const active = { ...NO_TRIAL, status: "active" as const, daysLeft: 9 };

describe("Trade Pro on the home: who is offered what", () => {
  it("never offers an upgrade to someone who already has Trade Pro", () => {
    expect(proViewer(member("trade", { hasTradeAccess: true, paid: true }))).toBe("pro");
    // Access without a readable payment row (comped) is still access, not a sales pitch.
    expect(proViewer(member("trade", { hasTradeAccess: true }))).toBe("pro");
    expect(canUpgrade("pro")).toBe(false);
  });

  it("knows a trial from a paid plan, and a visitor from a member", () => {
    expect(proViewer(null)).toBe("guest");
    expect(proViewer(member("trade"))).toBe("free");
    expect(proViewer(member("visitor"))).toBe("free");
    expect(proViewer(member("trade", { hasTradeAccess: true, trial: active }))).toBe("trial");
    expect(proViewer(member("super_admin", { hasTradeAccess: true }))).toBe("guest");
  });

  it("tells buyers posting is free and offers nothing to accounts checkout refuses", () => {
    expect(proViewer(member("property_manager"))).toBe("buyer");
    expect(proViewer(member("public_buyer"))).toBe("buyer");
    for (const role of ["supplier", "real_estate_agent", "talent"]) expect(proViewer(member(role)), role).toBe("other");
    expect(canUpgrade("buyer") || canUpgrade("other")).toBe(false);
  });

  it("sends each of them somewhere checkout accepts", () => {
    const who = { signedIn: true, onboarded: true, hasOrganization: true, paid: false, stripeConfigured: true };
    for (const interval of ["monthly", "annual"] as const) {
      const q = new URLSearchParams(signUpHrefForPlan("pro", interval).split("?")[1]);
      expect([q.get("role"), q.get("plan"), q.get("interval")]).toEqual(["trade", "pro", interval]);
      expect(decideCheckout(parseCheckoutAsk("pro", interval), { ...who, role: "trade" })).toEqual({ go: "stripe" });
    }
    // Suppliers hold Trade Pro too, and Billing is where they buy it or fix its payment.
    expect(decideCheckout(parseCheckoutAsk("pro", "annual"), { ...who, role: "supplier" })).toEqual({ go: "redirect", to: "/dashboard/billing?plan=pro&interval=annual", why: "wrong_role" });
  });
});

describe("Trade Pro on the home: price", () => {
  it("is what checkout charges in each country, and the same as /pricing", () => {
    expect(proOffer("CA", LIVE)).toEqual({ currency: "CAD", annual: PRICING.proAnnual, monthly: PRICING.proMonthly, save: PRICING.proMonthly * 12 - PRICING.proAnnual });
    const us = proOffer("US", LIVE);
    expect(us).toMatchObject({ currency: "USD", annual: MARKETS.US.pricing.proAnnual, monthly: MARKETS.US.pricing.proMonthly });
  });

  it("does not offer a monthly plan that has no Stripe price behind it", () => {
    expect(proOffer("CA", { ...PROD, STRIPE_PRICE_TRADE_PRO_ANNUAL: "price_a" })).toMatchObject({ monthly: null, save: null });
  });
});

describe("Free or Trade Pro table", () => {
  it("says what the plan matrix grants, row by row", () => {
    const rows = compareRows();
    expect(rows.map((r) => r.id)).toEqual(["listing", "search", "badge", "projects", "rfp", "alerts", "interest"]);
    for (const r of rows) {
      const m = PLAN_MATRIX.find((x) => x.id === r.id)!;
      if (m.kind === "check") expect([r.free, r.pro], r.id).toEqual([m.value.free > 0, m.value.pro > 0]);
    }
    expect(rows.find((r) => r.id === "projects")).toMatchObject({ free: `Up to ${FREE_PROJECT_LIMIT}`, pro: "Unlimited" });
  });
});

describe("the email preview", () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const row = (slug: string, o: Partial<RfpListItem> = {}) =>
    ({ slug, title: `Panel replacement ${slug}`, status: "open", deadline: day(10), categories: ["Electrical"], province: "Ontario", country: "Canada", sourceType: "original", ...o }) as RfpListItem;

  it("shows up to three open tenders of one trade, soonest first, from one country", () => {
    const p = emailPreview([row("a", { deadline: day(20) }), row("b", { deadline: day(6) }), row("c"), row("d", { deadline: day(30) }), row("x", { categories: ["Roofing"] })], "CA")!;
    expect(p.trade).toBe("Electrical");
    expect(p.items.map((i) => i.slug)).toEqual(["b", "c", "a"]);
  });

  it("is left out when there is nothing real to show", () => {
    expect(emailPreview([], "CA")).toBeNull();
    expect(emailPreview([row("a", { deadline: day(1) })], "CA")).toBeNull();
    expect(emailPreview([row("a", { title: "Please see Ariba event" })], "CA")).toBeNull();
  });
});
