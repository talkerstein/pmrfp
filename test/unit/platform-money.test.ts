import { describe, expect, it } from "vitest";
import { lineCents } from "@/components/platform/money-widgets";
import { REFERRAL } from "@/lib/site";
import platformMoney from "@/i18n/messages/platformMoney";

describe("platform money flows", () => {
  it("totals a quote line in cents and ignores stray characters", () => {
    expect(lineCents("3", "19.99")).toBe(5997);
    expect(lineCents("2.5", "$1,200")).toBe(300000);
    expect(lineCents("", "40")).toBe(0);
    expect(lineCents("abc", "40")).toBe(0);
    // 0.1 + 0.2 style drift must not leak into a total.
    expect(lineCents("3", "0.1") + lineCents("3", "0.2")).toBe(90);
  });

  it("keeps referral copy on placeholders, so the fee always comes from the code", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const r = platformMoney[lang].refer;
      expect(r.h1b).toContain("{fee}");
      expect(r.s3b).toContain("{fee}");
      expect(r.s3b).toContain("{feeMonthly}");
      expect(JSON.stringify(r)).not.toContain(String(REFERRAL.tradeFee));
    }
  });

  it("offers the same number of cancel reasons, steps and rows in every language", () => {
    const en = platformMoney.en;
    for (const lang of ["fr", "es"] as const) {
      const t = platformMoney[lang];
      expect(t.billing.reasons).toHaveLength(en.billing.reasons.length);
      expect(t.postJob.steps).toHaveLength(en.postJob.steps.length);
      expect(t.invite.steps).toHaveLength(en.invite.steps.length);
      expect(t.compare.rows).toHaveLength(en.compare.rows.length);
      expect(t.success.items).toHaveLength(en.success.items.length);
      expect(t.refer.stages).toHaveLength(en.refer.stages.length);
    }
    // The billing page maps each reason to one offer link.
    expect(en.billing.reasons).toHaveLength(4);
    expect(en.success.items).toHaveLength(3);
  });
});
