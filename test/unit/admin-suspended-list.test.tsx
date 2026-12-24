import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * /admin/organizations?view=suspended. Until Dec 24, 2026 the end of a paid
 * plan took the company off the site through organizations.status, and this
 * list only read profile_status: those companies were hidden with no Reinstate
 * button anywhere. Synthetic data only.
 */

const h = vi.hoisted(() => ({ rows: [] as object[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));
vi.mock("@/i18n/server", () => ({ setLangFrom: async () => "en", getLang: () => "en", getT: () => ({ status: {} }) }));
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock("@/lib/access/access", () => ({
  isDemoMode: () => false,
  requireRole: async () => ({ userId: "admin-1", profile: { status: "active" } }),
}));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: () => ({}) }));
vi.mock("@/lib/lifecycle/d1", () => ({ readD1: async (_db: object, sql: string) => (sql.includes("organization_risk") ? [] : h.rows) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/admin/org-actions", () => ({
  clearProfileReviewAction: vi.fn(), reinstateOrganizationAction: vi.fn(), resolveHeldOrganizationAction: vi.fn(),
  reviewOrganizationAction: vi.fn(), screenExistingOrganizationsAction: vi.fn(), setLinkTrustedAction: vi.fn(),
  suspendOrganizationAction: vi.fn(),
}));

import AdminOrganizationsPage from "@/app/[lang]/admin/organizations/page";

const company = (name: string, status: string, profile_status: string) => ({
  id: name, name, slug: name, organization_type: "trade_company", status, profile_status, verified: 0,
  profile_completion_score: 60, created_at: "2026-10-01", updated_at: "2026-10-01", approved_at: null,
  review_flagged_at: null, review_changes: null, website: null, link_trusted: 0, risk_flagged: 0, link_earned_at: null,
});
async function open(view?: string) {
  const html = renderToStaticMarkup(await AdminOrganizationsPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ view }) }));
  return {
    names: ["listed", "plan-ended", "banned", "merged"].filter((name) => html.includes(`>${name}<`)),
    row: (name: string) => new RegExp(`<tr[^>]*>(?:(?!</tr>).)*>${name}<.*?</tr>`, "s").exec(html)?.[0] ?? "",
    html,
  };
}

beforeEach(() => {
  h.rows = [
    company("listed", "active", "approved"),
    company("plan-ended", "suspended", "approved"),
    company("banned", "active", "suspended"),
    company("merged", "deleted", "suspended"),
  ];
});

describe("the admin's Suspended list", () => {
  it("shows every company that is off the site, however it got there, and never a merged one", async () => {
    const page = await open("suspended");
    expect(page.names).toEqual(["plan-ended", "banned"]);
    expect(page.html).toContain("Suspended (2)");
  });

  it("offers Reinstate on each, and says which one an admin banned: Reinstate lifts a ban too", async () => {
    const page = await open();
    for (const [name, says, not] of [["plan-ended", "plan ended", "suspended"], ["banned", "suspended", "plan ended"]]) {
      expect(page.row(name)).toContain("Reinstate");
      expect(page.row(name)).toContain(`>${says}<`);
      expect(page.row(name)).not.toContain(`>${not}<`);
      expect(page.row(name)).not.toContain("approved");
    }
    expect(page.row("listed")).toContain("approved");
    expect(page.row("listed")).not.toContain("Reinstate");
    expect(page.row("merged")).not.toContain("Reinstate");
  });
});
