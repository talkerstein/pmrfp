import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * The check-your-email page knows where the sign-up link went from a
 * short-lived cookie the sign-up action set (lib/auth/check-email), never
 * from its own address. Links made before the change still carry ?email=:
 * the page reads it once and never puts it back in a link it builds.
 */

const EMAIL = "pat.example@gmail.com";

const h = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  sets: [] as { name: string; value: string; options: Record<string, unknown> }[],
  lang: "en" as "en" | "fr" | "es",
  native: false,
  live: false,
}));

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "__Host-pmrfp-check-email" && h.cookie !== undefined ? { name, value: h.cookie } : undefined),
    set: (name: string, value: string, options: Record<string, unknown>) => void h.sets.push({ name, value, options }),
  }),
}));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsNativeAccountSignup: () => h.native,
  isVpsLiveCustomerAuth: () => h.live,
  authTurnstileSiteKey: () => undefined,
}));
vi.mock("@/components/v3-pages/directory.css", () => ({}));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("@/lib/data/list-counts", () => ({ getVisitorListCounts: async () => ({ open: 120, closing7: 14 }) }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [{ slug: "electrical" }], getRegions: async () => [{ slug: "ontario" }] }));
// The resend / open-inbox block is a client component: here it only shows what it was handed.
vi.mock("@/components/auth/check-email-actions", () => ({
  CheckEmailActions: (p: { email: string; startOverHref: string; next: string | null; t: { linkNote: string } }) => (
    <div data-testid="check-email-actions" data-email={p.email} data-next={p.next ?? ""}>
      <a href={p.startOverHref}>start over</a><p>{p.t.linkNote}</p>
    </div>
  ),
}));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => h.lang,
    getT: (ns: string) => (getDictionary(h.lang) as unknown as Record<string, unknown>)[ns],
    setLangFrom: async (p: Promise<{ lang?: string }>) => {
      h.lang = ((await p).lang ?? "en") as "en" | "fr" | "es";
      return h.lang;
    },
  };
});

import { CHECK_EMAIL_COOKIE, CHECK_EMAIL_MAX_AGE, checkEmailAddress, checkEmailAddressFor, checkEmailPath } from "@/lib/auth/check-email";
import CheckEmailPage from "@/app/[lang]/(v3)/check-email/page";
import { getDictionary } from "@/i18n/dictionaries";

beforeEach(() => {
  h.cookie = undefined;
  h.sets = [];
  h.lang = "en";
  h.native = false;
  h.live = false;
});

describe("checkEmailPath (the sign-up action's side)", () => {
  it("remembers the address in a short-lived server-only cookie and leaves it out of the page address", async () => {
    const path = await checkEmailPath(EMAIL, { role: "trade", method: "link", plan: "pro", next: "/rfps/roof-repair" });
    expect(h.sets).toEqual([{
      name: CHECK_EMAIL_COOKIE,
      value: EMAIL,
      options: { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: CHECK_EMAIL_MAX_AGE },
    }]);
    expect(CHECK_EMAIL_MAX_AGE).toBe(900);
    expect(path).toBe("/check-email?role=trade&method=link&plan=pro&next=%2Frfps%2Froof-repair");
    expect(path).not.toMatch(/@|%40|email=/i);
  });

  it("leaves out a plan and a return path that weren't given", async () => {
    expect(await checkEmailPath(EMAIL, { role: "property_manager", method: "password" })).toBe("/check-email?role=property_manager&method=password");
    expect(await checkEmailPath(EMAIL, { role: "supplier", method: "link", plan: null, next: null })).toBe("/check-email?role=supplier&method=link");
  });
});

describe("checkEmailAddressFor (the page's side)", () => {
  it("reads this browser's cookie first", async () => {
    h.cookie = EMAIL;
    expect(await checkEmailAddressFor("someone.else@example.com")).toBe(EMAIL);
  });

  it("falls back to an older link's ?email=", async () => {
    expect(await checkEmailAddressFor("older.link@example.com")).toBe("older.link@example.com");
  });

  it("ignores junk in either place", async () => {
    h.cookie = "not an address";
    expect(await checkEmailAddressFor(undefined)).toBeNull();
    expect(await checkEmailAddressFor(["a@b.ca", "c@d.ca"])).toBeNull();
    expect(await checkEmailAddressFor("<script>@x")).toBeNull();
    expect(checkEmailAddress(`${"a".repeat(250)}@b.ca`)).toBeNull();
    expect(checkEmailAddress("  spaced@example.com ")).toBe("spaced@example.com");
  });
});

async function page(query: Record<string, string>, lang = "en") {
  const element = await CheckEmailPage({ searchParams: Promise.resolve(query), params: Promise.resolve({ lang }) });
  return renderToStaticMarkup(element);
}

/** Every link the page builds (href attributes, entities decoded). */
const hrefs = (html: string) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

describe("the check-your-email page", () => {
  it("shows the address from the cookie and offers the resend, with no address in any link", async () => {
    h.cookie = EMAIL;
    const html = await page({ role: "trade", method: "link", plan: "pro", next: "/rfps/roof-repair" });
    expect(html).toContain(`data-email="${EMAIL}"`);
    expect(html).toContain(EMAIL); // "We sent a link to ..." names it on the page itself
    expect(html).toContain('data-next="/rfps/roof-repair"');
    const links = hrefs(html);
    expect(links.length).toBeGreaterThan(3);
    for (const href of links) expect(href).not.toMatch(/@|%40|email=/i);
    // Wrong address? Back to the form with the same role and return path.
    expect(links).toContain("/sign-up?role=trade&next=%2Frfps%2Froof-repair");
  });

  it("still works for a link made before the change (?email= in the address), and does not pass it on", async () => {
    const html = await page({ email: "older.link@example.com", role: "property_manager", method: "link" });
    expect(html).toContain('data-email="older.link@example.com"');
    for (const href of hrefs(html)) expect(href).not.toMatch(/@|%40|email=/i);
  });

  it("without the cookie or an old link: the general message, no resend block", async () => {
    const html = await page({ role: "trade", method: "link" });
    expect(html).not.toContain("check-email-actions");
    expect(html).not.toContain("@");
  });

  it("speaks the page's language and keeps the address out of its links there too", async () => {
    h.cookie = EMAIL;
    const html = await page({ role: "supplier", method: "link" }, "fr");
    expect(html).toContain(`data-email="${EMAIL}"`);
    expect(hrefs(html).some((href) => href.startsWith("/fr/"))).toBe(true);
    for (const href of hrefs(html)) expect(href).not.toMatch(/@|%40|email=/i);
  });
});

describe("signed up from a free trial button", () => {
  const START = "/start-trial?source=pricing";
  const text = (s: string) => renderToStaticMarkup(<>{s}</>);

  it.each(["en", "fr", "es"] as const)("%s: says the trial is next, not that the plan is free", async (lang) => {
    const t = getDictionary(lang).v3Pages.signup;
    h.live = true;
    h.cookie = EMAIL;
    const html = await page({ role: "trade", method: "link", next: START }, lang);
    for (const s of [t.trial.plan, t.trial.nextHead, t.trial.nextBody, t.getPro]) expect(html).toContain(text(s));
    expect(html).not.toContain(text(t.planFree));
  });

  it("stays on the free plan's wording for a supplier (no trial for them), another next step, or closed trials", async () => {
    const t = getDictionary("en").v3Pages.signup;
    h.cookie = EMAIL;
    h.live = true;
    const others: Record<string, string>[] = [{ role: "supplier", next: START }, { role: "trade", next: "/rfps/roof-repair" }, { role: "trade" }];
    for (const q of others) {
      const html = await page({ method: "link", ...q });
      expect(html).toContain(t.planFree);
      expect(html).not.toContain(t.trial.nextHead);
    }
    h.live = false;
    expect(await page({ role: "trade", method: "link", next: START })).not.toContain(t.trial.nextHead);
  });
});

describe("how long the link works", () => {
  const sameBrowser = (lang: "en" | "fr" | "es") => getDictionary(lang).v3Pages.signup.sameBrowser;

  it.each([["en", "15 minutes"], ["fr", "15 minutes"], ["es", "15 minutos"]] as const)(
    "on the live site, says it in %s next to the resend, and drops the same-browser rule (any device works)",
    async (lang, minutes) => {
      h.native = true;
      h.cookie = EMAIL;
      const html = await page({ role: "trade", method: "link" }, lang);
      expect(html).toContain("check-email-actions");
      expect(html).toContain(minutes);
      expect(html).not.toContain("{minutes}");
      expect(html).not.toContain(sameBrowser(lang).replace(/'/g, "&#x27;"));
    },
  );

  it("still says it once the 15-minute cookie is gone (no resend block, no address)", async () => {
    h.native = true;
    const html = await page({ role: "trade", method: "link" });
    expect(html).not.toContain("check-email-actions");
    expect(html).toContain("15 minutes");
    expect(html).not.toContain("@");
  });

  it("keeps the old account service's same-browser line, with no minutes", async () => {
    h.cookie = EMAIL;
    const html = await page({ role: "trade", method: "link" });
    expect(html).toContain(sameBrowser("en"));
    expect(html).not.toContain("15 minutes");
  });
});
