import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FREE_MONTH_CHECKOUT_PATH, parseCheckoutAsk } from "@/lib/billing/checkout-flow";
import { firstChargeDate, freeMonthCoupon, freeMonthEligible, freeMonthOpen } from "@/lib/billing/free-month";
import platformGate from "@/i18n/messages/platformGate";

const ON = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_TRADE_PRO_MONTHLY: "price_m", STRIPE_COUPON_FIRST_MONTH_FREE: "FIRSTMONTH" };
const trade = { role: "trade", hasOrganization: true, paid: false, hadSubscription: false };

describe("first month free", () => {
  it("is off until the coupon, the monthly price and Stripe are all set", () => {
    expect(freeMonthOpen({})).toBe(false);
    expect(freeMonthOpen({ ...ON, STRIPE_COUPON_FIRST_MONTH_FREE: " " })).toBe(false);
    expect(freeMonthOpen({ ...ON, STRIPE_PRICE_TRADE_PRO_MONTHLY: undefined })).toBe(false);
    expect(freeMonthOpen(ON)).toBe(true);
    expect(freeMonthCoupon(ON)).toBe("FIRSTMONTH");
  });

  it("is for a new trade company only, once", () => {
    expect(freeMonthEligible(trade, true)).toBe(true);
    expect(freeMonthEligible(trade, false)).toBe(false);
    expect(freeMonthEligible({ ...trade, paid: true }, true)).toBe(false);
    expect(freeMonthEligible({ ...trade, hadSubscription: true }, true)).toBe(false);
    expect(freeMonthEligible({ ...trade, role: "property_manager" }, true)).toBe(false);
    expect(freeMonthEligible({ ...trade, role: "supplier" }, true)).toBe(false);
    expect(freeMonthEligible({ ...trade, hasOrganization: false }, true)).toBe(false);
  });

  it("only rides on Trade Pro monthly", () => {
    expect(parseCheckoutAsk("pro", "monthly", "free-month")).toEqual({ plan: "pro", interval: "monthly", offer: "free-month" });
    expect(parseCheckoutAsk("pro", "annual", "free-month")).toEqual({ plan: "pro", interval: "annual" });
    // Featured sells monthly too (Dec 8), but never with the free month.
    expect(parseCheckoutAsk("featured", "monthly", "free-month")).toEqual({ plan: "featured", interval: "monthly" });
    expect(parseCheckoutAsk("pro", "monthly", "anything")).toEqual({ plan: "pro", interval: "monthly" });
    expect(parseCheckoutAsk("pro", "monthly")).toEqual({ plan: "pro", interval: "monthly" });
    expect(FREE_MONTH_CHECKOUT_PATH).toBe("/checkout?plan=pro&interval=monthly&offer=free-month");
  });

  it("names the first charge one calendar month on", () => {
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    expect(iso(firstChargeDate(new Date("2026-12-01T15:00:00Z")))).toBe("2027-01-01");
    expect(iso(firstChargeDate(new Date("2027-01-31T15:00:00Z")))).toBe("2027-02-28");
    expect(iso(firstChargeDate(new Date("2026-12-15T03:00:00Z")))).toBe("2027-01-15");
  });

  it("charges with a one-time coupon, never a Stripe trial (a trial unlocks nothing here)", () => {
    const src = readFileSync("src/lib/billing/checkout.ts", "utf8");
    expect(src).toContain("discounts: [{ coupon }]");
    expect(src).not.toContain("trial_period_days");
    // Stripe refuses a fixed discount together with the promo-code box.
    expect(src).toContain("coupon ? { discounts: [{ coupon }] } : { allow_promotion_codes: true }");
  });

  it("says the price, the date and the card on the page, in every language", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const t = platformGate[lang].freeMonth;
      expect(t.then).toContain("{price}");
      expect(t.then).toContain("{date}");
      expect(t.card.length).toBeGreaterThan(10);
      expect(t.cancel.length).toBeGreaterThan(10);
      expect(t.perks).toHaveLength(3);
    }
  });
});
