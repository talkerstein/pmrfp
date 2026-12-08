import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The smaller pieces of the link rule (lib/links/policy): emails, robots, the proxy matcher, admin gating, the click-out lookup, the agencies page copy. */
const h = vi.hoisted(() => ({
  isAdmin: false,
  serviceCalls: 0,
  rows: [] as Record<string, unknown>[],
  readQueries: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/access/access", () => ({
  requireRole: async () => {
    if (!h.isAdmin) throw new Error("forbidden");
    return { userId: "admin-1" };
  },
}));
vi.mock("@/lib/supabase/service", () => ({
  createServiceClient: () => {
    h.serviceCalls++;
    throw new Error("service client must not be reached without the admin check");
  },
}));
vi.mock("@/lib/supabase/config", () => ({ isSupabaseConfigured: () => true, isServiceConfigured: () => true }));
vi.mock("@/lib/karma/sync", () => ({ karmaSyncAfter: async () => undefined }));
vi.mock("@/lib/audit", () => ({ logAudit: async () => undefined }));
vi.mock("@/lib/supabase/read", () => ({
  createReadClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => {
          h.readQueries++;
          return { data: h.rows[0] ?? null, error: null };
        },
      };
      return q;
    },
  }),
}));

import robots from "@/app/robots";
import { config as proxyConfig } from "@/proxy";
import { trackablePath } from "@/lib/tracking/privacy";
import { getOutTarget } from "@/lib/links/data";
import { renderStep, sampleCopyData } from "@/lib/lifecycle/copy";
import { BADGE_STRINGS } from "@/lib/lifecycle/badge-copy";
import agencies from "@/i18n/messages/agencies";
import dash from "@/i18n/messages/dash";
import {
  addBlockedDomainAction,
  removeBlockedDomainAction,
  resolveHeldOrganizationAction,
  screenExistingOrganizationsAction,
  setLinkTrustedAction,
} from "@/lib/admin/org-actions";

const CTX = { base: "https://pmrfp.com", unsubscribeUrl: "https://pmrfp.com/api/email/lifecycle-unsubscribe?u=u1&t=abc" };

/**
 * The old promise, in the words PMRFP used for it until 2026-12-07: a paid plan
 * or our badge turns PMRFP's link to a member's site into a followed link.
 * Google counts both as link spam (paying for a link; "link to me and I'll
 * link to you"), so none of these may come back, in any language.
 */
const FOLLOWED_PROMISE = new RegExp(
  [
    "becomes a (normal )?followed link", "make it a followed link", "switches to followed", "unlock(s|ed)? a followed link",
    "unlocked by (your paid plan|the badge)", "earns? (the|a) followed link", "followed (website )?link is earned", "website link that is earned",
    "devien(t|ne|nent) (un lien )?suivi", "d[ée]bloque[rz]? (un|le) lien suivi", "m[ée]riter (un|le) lien suivi",
    'lien suivi[^."]{0,30} se m[ée]rite', "lien vers le site, à m[ée]riter",
    "pasa a ser un enlace seguido", "activar (un|el) enlace seguido", "ganar (un|el) enlace seguido",
    'enlace seguido[^."]{0,30} se gana', "enlace a su web que se gana",
  ].join("|"),
  "i",
);

describe("badge emails carry one honest line: the badge doesn't change PMRFP's link", () => {
  const LINE: Record<"en" | "fr" | "es", RegExp> = {
    en: /The badge doesn't change PMRFP's own link to your website\./,
    fr: /Le badge ne change rien au lien de PMRFP vers votre site\./,
    es: /La insignia no cambia el enlace de PMRFP a su sitio\./,
  };
  for (const lang of ["en", "fr", "es"] as const) {
    for (const step of ["badge", "welcome_back"] as const) {
      for (const country of ["CA", "US"] as const) {
        it(`${step}/${lang}/${country}: the line is there, under 150 words, no followed-link or ranking promise`, () => {
          const e = renderStep(step, sampleCopyData(step, lang, country, "specialty", { reward: true, website: true }), CTX);
          expect(e.text).toMatch(LINE[lang]);
          expect(e.words).toBeLessThan(150);
          expect(e.text).not.toMatch(FOLLOWED_PROMISE);
          expect(e.html).not.toMatch(FOLLOWED_PROMISE);
          expect(e.text).not.toMatch(/guarante[ée]|garantiz|top of google|first page|more traffic/i);
        });
      }
    }
  }

  it("the strings exist in all three languages", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      expect(BADGE_STRINGS[lang].badge.why, lang).toMatch(LINE[lang]);
      expect(JSON.stringify(BADGE_STRINGS[lang]), lang).not.toMatch(FOLLOWED_PROMISE);
    }
  });
});

describe("agencies page and dashboard copy (en / fr / es)", () => {
  it("no language promises a followed link for a paid plan or our badge", () => {
    for (const lang of ["en", "fr", "es"] as const) {
      const a = agencies[lang];
      const all = JSON.stringify(a);
      expect(all, lang).not.toMatch(/we do not add nofollow|no nofollow attribute|sans attribut nofollow|nous n'y ajoutons pas de nofollow|no le añadimos nofollow|sin atributo nofollow/i);
      expect(all, lang).not.toMatch(FOLLOWED_PROMISE);
      expect(a.forAgencies.faq[0].a, lang).toMatch(/nofollow/);
      expect(a.supplierLink.body, lang).toMatch(/nofollow/);
      expect(a.forAgencies.meta.title, lang).not.toMatch(/backlinks?/i);
    }
  });

  it("the dashboard 'Your website link' card has every string in all three languages", () => {
    const keys = Object.keys(dash.en.linkCard).sort();
    for (const lang of ["fr", "es"] as const) expect(Object.keys(dash[lang].linkCard).sort()).toEqual(keys);
    // The card's old "how to unlock it" lines (a plan, the badge, 14 days) stay gone.
    for (const gone of ["reasonPaid", "reasonBadge", "pendingBody", "stepBadge", "stepPaid", "stepAge", "upgrade", "upgradeCta"]) expect(keys).not.toContain(gone);
    for (const lang of ["en", "fr", "es"] as const) {
      const c = dash[lang].linkCard;
      expect(c.nofollowBody, lang).toMatch(/nofollow/);
      expect(c.nofollowBody, lang).toContain("{domain}");
      expect(JSON.stringify(c), lang).not.toMatch(FOLLOWED_PROMISE);
      expect(c.clicks).toContain("{n}");
      expect(c.followedBody).toContain("{domain}");
    }
  });

  it("no message file and no lifecycle email copy promises a followed link", () => {
    const dirs = ["src/i18n/messages", "src/lib/lifecycle"];
    const files = dirs.flatMap((d) => readdirSync(join(process.cwd(), d)).filter((f) => f.endsWith(".ts")).map((f) => join(d, f)));
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(readFileSync(join(process.cwd(), f), "utf8"), f).not.toMatch(FOLLOWED_PROMISE);
  });
});

describe("robots, proxy and analytics", () => {
  it("robots.txt disallows /out/", () => {
    const rules = robots().rules;
    const first = Array.isArray(rules) ? rules[0] : rules;
    expect(first.disallow).toEqual(expect.arrayContaining(["/out/", "/go/"]));
  });

  it("the proxy matcher skips /out/ (no session refresh, no rate-limit call there)", () => {
    const re = new RegExp(`^${proxyConfig.matcher[0]}$`);
    expect(re.test("/out/acme-paving")).toBe(false);
    expect(re.test("/directory/acme-paving")).toBe(true);
    expect(re.test("/outdoor-tools")).toBe(true);
  });

  it("page-view tracking ignores /out", () => {
    expect(trackablePath("/out/acme-paving")).toBe(false);
    expect(trackablePath("/directory/acme-paving")).toBe(true);
  });
});

describe("getOutTarget: one lookup, only live companies, valid slugs", () => {
  beforeEach(() => {
    h.rows = [];
    h.readQueries = 0;
  });

  it("a live company resolves to its normalized website", async () => {
    h.rows = [{ website: "acmepaving.ca", profile_status: "approved", status: "active", is_demo: false }];
    expect(await getOutTarget("acme-paving")).toBe("https://acmepaving.ca/");
    expect(h.readQueries).toBe(1);
  });

  it("held, rejected, suspended and demo companies resolve to nothing", async () => {
    for (const row of [
      { website: "https://x.ca", profile_status: "pending_review", status: "active", is_demo: false },
      { website: "https://x.ca", profile_status: "rejected", status: "active", is_demo: false },
      { website: "https://x.ca", profile_status: "suspended", status: "active", is_demo: false },
      { website: "https://x.ca", profile_status: "approved", status: "suspended", is_demo: false },
      { website: "https://x.ca", profile_status: "approved", status: "active", is_demo: true },
    ]) {
      h.rows = [row];
      expect(await getOutTarget("some-slug")).toBeNull();
    }
  });

  it("a stored value that isn't an http(s) website never becomes a redirect", async () => {
    for (const website of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "ftp://x.ca", "", null]) {
      h.rows = [{ website, profile_status: "approved", status: "active", is_demo: false }];
      expect(await getOutTarget("acme"), String(website)).toBeNull();
    }
  });

  it("slugs that aren't slugs never reach the database", async () => {
    for (const slug of ["", "../x", "a b", "https://evil.example", "x".repeat(200), "a/b"]) {
      expect(await getOutTarget(slug), slug).toBeNull();
    }
    expect(h.readQueries).toBe(0);
  });
});

describe("admin gating: the spam-check and link actions need an admin", () => {
  beforeEach(() => {
    h.isAdmin = false;
    h.serviceCalls = 0;
  });

  const fd = (o: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(o)) f.set(k, v);
    return f;
  };

  it("a non-admin is stopped before any database client is created", async () => {
    await expect(resolveHeldOrganizationAction(fd({ id: "o1", decision: "approved" }))).rejects.toThrow("forbidden");
    await expect(setLinkTrustedAction(fd({ id: "o1", trusted: "1" }))).rejects.toThrow("forbidden");
    await expect(screenExistingOrganizationsAction()).rejects.toThrow("forbidden");
    await expect(addBlockedDomainAction(fd({ domain: "bad-seo.com" }))).rejects.toThrow("forbidden");
    await expect(removeBlockedDomainAction(fd({ domain: "bad-seo.com" }))).rejects.toThrow("forbidden");
    expect(h.serviceCalls).toBe(0);
  });

  it("an admin with a bad decision or domain is sent back without touching the database", async () => {
    h.isAdmin = true;
    await expect(resolveHeldOrganizationAction(fd({ id: "o1", decision: "pending_review" }))).rejects.toThrow("redirect:/admin/organizations?view=held");
    await expect(addBlockedDomainAction(fd({ domain: "not a domain" }))).rejects.toThrow("redirect:/admin/blocked-domains?error=domain");
    expect(h.serviceCalls).toBe(0);
  });
});
