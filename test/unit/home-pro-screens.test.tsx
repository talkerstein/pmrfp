import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuyerNote, ProMember, TradePro } from "@/components/home-v2/trade-pro";
import { compareRows } from "@/lib/home-v2/pro";

const offer = (o: Partial<Parameters<typeof TradePro>[0]> = {}) =>
  renderToStaticMarkup(
    <TradePro
      canada
      options={[
        { key: "monthly", tab: "Monthly", price: "$29", per: "CAD/month", note: "Or $249/year. Save $99.", href: "/checkout?plan=pro&interval=monthly" },
        { key: "annual", tab: "Yearly", price: "$249", per: "CAD/year", note: null, href: "/checkout?plan=pro&interval=annual" },
      ]}
      cta="Upgrade to Trade Pro"
      second={{ label: "Start free", href: "/sign-up?role=trade" }}
      mail={{ subject: "2 new Roofing matches on PMRFP today", trade: "roofing", board: "/rfps?category=roofing", sample: false, items: [{ key: "a", title: "Membrane replacement", meta: "Roofing · Toronto" }] }}
      rows={compareRows()}
      prices={{ free: "$0", pro: "$29 CAD/month" }}
      freeProjects={5}
      postHref="/post"
      termsHref="/terms"
      {...o}
    />,
  );

describe("the Trade Pro section, as each person sees it", () => {
  it("shows the price, the button that buys it, and says posting is free", () => {
    const html = offer();
    expect(html).toContain("Your next contract could change your year.");
    expect(html).toContain('href="/checkout?plan=pro&amp;interval=monthly"');
    expect(html).toContain("Posting work is free.");
  });

  it("says when the email holds sample tenders, and never links a single listing", () => {
    expect(offer()).toContain("roofing tenders open now");
    expect(offer()).not.toMatch(/href="\/rfps\/[^"?]/);
    const sample = offer({ mail: { subject: "s", trade: "roofing", board: "/rfps", sample: true, items: [] } });
    expect(sample).toContain("shown with sample tenders");
  });

  it("leaves the email out when there is none to show", () => {
    expect(offer({ mail: null })).not.toContain("hv2-mail");
  });

  it("does not promise a US contractor the Canada-only project feeds", () => {
    expect(offer({ canada: false })).not.toContain("permits");
    expect(offer({ canada: false })).toContain("Know who just won");
  });

  it("sells nothing to a member who has Trade Pro, or to a buyer", () => {
    for (const html of [renderToStaticMarkup(<ProMember feed="/dashboard/rfps" billing="/dashboard/billing" />), renderToStaticMarkup(<BuyerNote postHref="/post" termsHref="/terms" />)]) {
      expect(html).not.toMatch(/\$\d|Upgrade|checkout|sign-up/);
    }
  });

  it("closes with the plan offer only for people who can take it", () => {
    const page = readFileSync(join(process.cwd(), "src/app/[lang]/(home)/home-v2/page.tsx"), "utf8");
    expect(page).toMatch(/\{canUpgrade\(viewer\) && <a href=\{L\("\/pricing"\)\}[^>]*>Explore Trade Pro<\/a>\}/);
    expect(page).toContain("Create your free account");
  });
});
