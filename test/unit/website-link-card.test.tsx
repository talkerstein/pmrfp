import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Organization } from "@/types/db";

/**
 * The dashboard "Your website link" card: what each member sees about PMRFP's
 * link to their site (lib/links/policy). A paid plan or our badge never shows
 * up as a way to a followed link, because neither is one.
 */
const h = vi.hoisted(() => ({
  lang: "en" as "en" | "fr" | "es",
  clicks: null as null | { last30: number; total: number },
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
    link_trusted: false,
    link_paid: false,
    link_badge: false,
    link_earned_at: null,
    risk_flagged: false,
    ...over,
  }) as unknown as Organization;

const render = async (o: Organization, lang: "en" | "fr" | "es" = "en") => {
  h.lang = lang;
  return renderToStaticMarkup(await WebsiteLinkCard({ org: o, lang }));
};
const status = (html: string) => html.match(/data-status="([^"]+)"/)?.[1];

beforeEach(() => {
  h.clicks = { last30: 3, total: 12 };
});

describe("the dashboard 'Your website link' card", () => {
  it("a paying member with our badge: nofollow, and nothing offers a plan or the badge as a way to a followed link", async () => {
    const html = await render(org({ link_paid: true, link_badge: true }));
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("Linked from your profile");
    expect(html).toContain("Your profile links to acmepaving.ca");
    expect(html).toContain("nofollow");
    expect(html).not.toContain(">Followed link<");
    expect(html).not.toMatch(/Trade Pro|Unlocked|14 days/);
    expect(html).toContain("3 visits to your website from PMRFP");
  });

  it("a trusted listing: followed, says why and since when", async () => {
    const html = await render(org({ link_trusted: true, link_earned_at: "2026-11-02T12:00:00Z" }));
    expect(status(html)).toBe("followed");
    expect(html).toContain(">Followed link<");
    expect(html).toContain("Marked trusted by PMRFP.");
    expect(html).toContain("Followed since November 2, 2026.");
  });

  it("flagged by the spam check: nofollow, waiting on a check", async () => {
    const html = await render(org({ risk_flagged: true, link_paid: true }));
    expect(status(html)).toBe("nofollow");
    expect(html).toContain("Your profile is waiting on a PMRFP check.");
  });

  it("not approved yet: not shown, and the card doesn't claim the profile links anywhere", async () => {
    const html = await render(org({ profile_status: "pending_review", link_paid: true }));
    expect(html).toContain("Not shown yet");
    expect(html).toContain("approved yet, so your website");
    expect(html).not.toContain("Your profile links to");
  });

  it("no website: asks for one", async () => {
    const html = await render(org({ website: null }));
    expect(status(html)).toBe("no-website");
    expect(html).toContain('href="/dashboard/company"');
    expect(html).not.toContain("visits to your website");
  });

  it("French and Spanish say the same thing", async () => {
    const fr = await render(org({ link_paid: true }), "fr");
    expect(fr).toContain("Lien affiché sur votre profil");
    expect(fr).toContain("Votre profil renvoie vers acmepaving.ca");
    expect(fr).toContain("nofollow");
    const es = await render(org({ link_paid: true }), "es");
    expect(es).toContain("Enlazado desde su perfil");
    expect(es).toContain("Su perfil enlaza a acmepaving.ca");
    expect(es).toContain("nofollow");
  });
});
