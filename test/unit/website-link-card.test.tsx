import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Organization } from "@/types/db";

/**
 * The dashboard "Your website link" card: what each member sees about PMRFP's
 * link to their site (lib/links/policy). A paid plan (after 14 days live) or a
 * trusted mark makes it followed; our badge no longer does, so the card never
 * points to the badge as a way there.
 */
const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr" | "es",
  clicks: null as null | { last30: number; total: number },
  daysAgo: (n: number) => new Date(Date.now() - n * 86_400_000).toISOString(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/links/clicks", () => ({ getOrgClickStats: async () => h.clicks }));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return { getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns] };
});
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, className }: { href: string; children?: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

import { WebsiteLinkCard } from "@/components/dashboard/website-link-card";

const org = (over: Record<string, unknown> = {}) =>
  ({
    id: "org-1",
    slug: "acme-paving",
    name: "Acme Paving",
    website: "https://acmepaving.ca",
    profile_status: "approved",
    status: "active",
    approved_at: h.daysAgo(40),
    link_trusted: false,
    link_paid: false,
    link_badge: false,
    link_earned_at: null,
    risk_flagged: false,
    ...over,
  }) as unknown as Organization;

const render = async (o: Organization, paid: boolean, lang: "en" | "fr" | "es" = "en", paymentFailed = false) => {
  h.lang = lang;
  return renderToStaticMarkup(await WebsiteLinkCard({ org: o, lang, paid, paymentFailed }));
};
const status = (html: string) => html.match(/data-status="([^"]+)"/)?.[1];

beforeEach(() => {
  h.clicks = { last30: 3, total: 12 };
});

describe("the dashboard 'Your website link' card", () => {
  it("a paying member 14+ days in: followed, unlocked by the plan, no upsell", async () => {
    const html = await render(org({ link_paid: true, link_earned_at: "2026-11-02T12:00:00Z" }), true);
    expect(status(html)).toBe("followed");
    expect(html).toContain(">Followed link<");
    expect(html).toContain("Unlocked by your paid plan.");
    expect(html).toContain("Followed since November 2, 2026.");
    expect(html).not.toContain('href="/pricing"');
    expect(html).toContain("3 visits to your website from PMRFP");
  });

  it("paid since the last daily sync: says the link switches over at the next update", async () => {
    const html = await render(org({ link_paid: false }), true);
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("met the conditions. The link switches to followed at our next daily update.");
  });

  it("the last payment failed, plan still on or off: no promise that the link is about to switch, and no plan to buy", async () => {
    // The daily sync follows a link only for a plan that is paid (lib/links/sync).
    for (const paid of [true, false]) {
      const html = await render(org({ link_paid: false }), paid, "en", true);
      expect(status(html)).toBe("nofollow");
      expect(html).not.toContain("met the conditions");
      expect(html).not.toContain('href="/pricing"');
      // While the plan is on, "you need an active paid plan" alone would puzzle them: the card says what is missing.
      expect(html.includes("so the link is on hold until it does.")).toBe(paid);
    }
    expect(await render(org(), true, "fr", true)).toContain("le lien est en pause");
    expect(await render(org(), true, "es", true)).toContain("el enlace queda en pausa");
  });

  it("our badge alone, 40 days live: nofollow, and the card points to a paid plan, never the badge", async () => {
    const html = await render(org({ link_badge: true }), false);
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("you have an active paid plan (Trade Pro).");
    expect(html).not.toMatch(/badge/i);
    expect(html).toContain("Trade Pro also makes this a followed link.");
    expect(html).toContain('href="/pricing"');
  });

  it("a plan on a 5-day-old profile: waits out the 14 days", async () => {
    const html = await render(org({ link_paid: true, approved_at: h.daysAgo(5) }), true);
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("Your profile has been live 5 of 14 days.");
    expect(html).not.toContain("met the conditions");
  });

  it("a trusted listing: followed from day one, says why", async () => {
    const html = await render(org({ link_trusted: true, approved_at: h.daysAgo(0) }), false);
    expect(status(html)).toBe("followed");
    expect(html).toContain("Marked trusted by PMRFP.");
  });

  it("paid but flagged by the spam check: nofollow until the check passes", async () => {
    const html = await render(org({ link_paid: true, risk_flagged: true }), true);
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("Your profile is waiting on a PMRFP check");
    expect(html).not.toContain("met the conditions");
  });

  it("no website: asks for one", async () => {
    const html = await render(org({ website: null }), false);
    expect(status(html)).toBe("no-website");
    expect(html).toContain('href="/dashboard/company"');
    expect(html).not.toContain("visits to your website");
  });

  it("French and Spanish name the paid plan, not the badge", async () => {
    const fr = await render(org({ link_badge: true }), false, "fr");
    expect(fr).toContain("avec un forfait payant actif (Trade Pro).");
    expect(fr).not.toMatch(/badge/i);
    const es = await render(org({ link_badge: true }), false, "es");
    expect(es).toContain("con un plan de pago activo (Trade Pro).");
    expect(es).not.toMatch(/insignia/i);
  });
});
