// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { gaEvent, landingConversion } from "@/lib/tracking/ga-events";

describe("landingConversion", () => {
  it("counts a sign-up on the check-email page, in any language", () => {
    expect(landingConversion("/check-email", "?email=a%40b.ca&role=contractor&method=link")).toEqual({
      name: "sign_up",
      params: { method: "link", role: "contractor" },
    });
    expect(landingConversion("/fr/check-email", "?role=property_manager&method=password")?.params).toEqual({ method: "password", role: "property_manager" });
  });

  it("never sends the email address", () => {
    const hit = landingConversion("/check-email", "?email=someone%40example.com&role=contractor");
    expect(JSON.stringify(hit)).not.toContain("example.com");
  });

  it("ignores check-email without a role (not a sign-up)", () => {
    expect(landingConversion("/check-email", "?email=a%40b.ca")).toBeNull();
  });

  it("counts a finished set-up for trades and property managers", () => {
    expect(landingConversion("/dashboard/company/finish", "?welcome=1")).toEqual({ name: "onboarding_complete", params: { area: "trade" } });
    expect(landingConversion("/es/pm-dashboard", "?welcome=1")).toEqual({ name: "onboarding_complete", params: { area: "property_manager" } });
  });

  it("counts each Stripe success page as a purchase", () => {
    const cases: [string, string, string][] = [
      ["/dashboard", "?welcome=1", "trade_subscription"],
      ["/pm-dashboard/saved-vendors", "?upgraded=1", "pm_upgrade"],
      ["/dashboard/billing", "?founding=1", "founding_lifetime"],
      ["/dashboard/listings", "?featured=1", "marketplace_featured"],
      ["/intel", "?checkout=success", "intel"],
      ["/advertise", "?paid=1", "sponsor"],
      ["/spotlight/submit", "?session_id=cs_test_123", "spotlight"],
    ];
    for (const [path, q, item] of cases) {
      expect(landingConversion(path, q)).toEqual({ name: "purchase", params: { currency: "CAD", item_name: item } });
    }
  });

  it("does nothing on ordinary pages", () => {
    expect(landingConversion("/dashboard", "")).toBeNull();
    expect(landingConversion("/pm-dashboard", "")).toBeNull();
    expect(landingConversion("/rfps", "?welcome=1")).toBeNull();
  });

  it("keeps unknown roles out", () => {
    expect(landingConversion("/check-email", "?role=<script>")?.params.role).toBe("unknown");
  });
});

describe("gaEvent", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as Window & { gtag?: unknown }).gtag;
  });

  it("sends nothing when GA never loads (visitor declined)", () => {
    vi.useFakeTimers();
    gaEvent("sign_up", { role: "contractor" });
    vi.advanceTimersByTime(10_000);
    expect((window as Window & { gtag?: unknown }).gtag).toBeUndefined();
  });

  it("waits for gtag to load after consent, then sends once", () => {
    vi.useFakeTimers();
    const gtag = vi.fn();
    gaEvent("purchase", { item_name: "trade_pro" });
    vi.advanceTimersByTime(1000);
    (window as Window & { gtag?: unknown }).gtag = gtag;
    vi.advanceTimersByTime(2000);
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith("event", "purchase", { item_name: "trade_pro" });
  });
});
