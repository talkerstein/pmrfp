import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { Organization } from "@/types/db";

/**
 * The dashboard "Your website link" card: what each member sees about PMRFP's
 * link to their site (lib/links/policy). A paid plan (after 14 days live) or a
 * trusted mark makes it followed; our badge no longer does, so the card never
 * points to the badge as a way there. The public profile prints the website
 * only under "Show contact details publicly", which is not what sign-up starts
 * with: for everyone else the card says the website is hidden.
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
vi.mock("@/lib/dashboard/actions", () => ({ updateCompanyProfileAction: async () => ({}) }));
vi.mock("@/components/forms/logo-uploader", () => ({ LogoUploader: () => null }));
vi.mock("@/components/forms/portfolio-uploader", () => ({ PortfolioUploader: () => null }));

import { WebsiteLinkCard } from "@/components/dashboard/website-link-card";
import { CompanyProfileForm } from "@/components/forms/company-profile-form";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import { I18nProvider } from "@/i18n/provider";

const org = (over: Record<string, unknown> = {}) =>
  ({
    id: "org-1",
    slug: "acme-paving",
    name: "Acme Paving",
    website: "https://acmepaving.ca",
    public_contact_visibility: "show_contact",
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

describe("the card when the public profile hides the website", () => {
  const hidden = (over: Record<string, unknown> = {}) => org({ public_contact_visibility: "request_intro", ...over });
  const earned = { link_paid: true, link_earned_at: "2026-11-02T12:00:00Z" };

  it("a paying member who earned the link reads that it is hidden, not that it is followed", async () => {
    for (const public_contact_visibility of ["request_intro", "hide_contact"]) {
      const html = await render(hidden({ ...earned, public_contact_visibility }), true);
      expect(status(html), public_contact_visibility).toBe("hidden");
      expect(html).toContain(">Hidden on your public profile<");
      expect(html).toContain("Your public profile doesn&#x27;t show acmepaving.ca or link to it.");
      expect(html).not.toMatch(/>Followed link<|is a normal followed link|Followed since/);
      // The reason a member may say no, said before they change it.
      expect(html).toContain("Your phone and email will show too.");
      // The plan has done its part: the public pages follow the link from the moment it shows.
      expect(html).toContain("Once it shows, it&#x27;s a followed link.");
      expect(html).toContain("We can&#x27;t promise search rankings.");
    }
    // A listing an admin trusts has it earned too, with no plan to buy.
    const trusted = await render(hidden({ link_trusted: true }), false);
    expect(status(trusted)).toBe("hidden");
    expect(trusted).toContain("Once it shows, it&#x27;s a followed link.");
    expect(trusted).not.toContain('href="/pricing"');
  });

  it("no followed link yet, whatever the reason: hidden comes first, with no promise and no plan to buy for it", async () => {
    const cases: [string, Record<string, unknown>, boolean, boolean][] = [
      ["free", {}, false, false],
      ["paid since the last daily sync", {}, true, false],
      ["5 days old", { link_paid: true, approved_at: h.daysAgo(5) }, true, false],
      ["flagged by the spam check", { link_paid: true, risk_flagged: true }, true, false],
      ["last payment failed", {}, true, true],
    ];
    for (const [name, over, paid, paymentFailed] of cases) {
      const html = await render(hidden(over), paid, "en", paymentFailed);
      expect(status(html), name).toBe("hidden");
      expect(html, name).toContain(">Hidden on your public profile<");
      expect(html, name).not.toMatch(/followed|search rankings/i);
      expect(html, name).not.toContain('href="/pricing"');
    }
  });

  it("no website yet: that still comes first", async () => {
    expect(status(await render(hidden({ website: null }), false))).toBe("no-website");
  });

  it("names the setting and the choice as the Company Profile form does, in all three languages", async () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const { visibility, showContact } = getDictionary(lang).dashClient.company;
      const html = await render(hidden(earned), true, lang);
      expect(status(html), lang).toBe("hidden");
      expect(html, lang).toContain(visibility);
      expect(html, lang).toContain(showContact);
      expect(html, lang).toContain("acmepaving.ca");
      expect(html, lang).not.toContain("{");
    }
  });

  it("its button opens the Company Profile form at that setting", async () => {
    const html = await render(hidden(), false);
    const anchor = html.match(/href="\/dashboard\/company#([^"]+)"/)?.[1];
    expect(anchor).toBeTruthy();
    const form = renderToStaticMarkup(
      <I18nProvider lang="en" messages={clientMessages("en")}>
        <CompanyProfileForm defaults={{}} organizationId="org-1" categories={[]} regions={[]} propertyTypes={[]} />
      </I18nProvider>,
    );
    // The one section with that id, from its heading up to the next section's.
    const section = form.slice(form.indexOf(`id="${anchor}"`)).split("<h2")[1];
    expect(section).toContain('name="publicContactVisibility"');
  });
});
