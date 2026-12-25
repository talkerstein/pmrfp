import { getRedirectUrl, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import nextConfig from "../../next.config";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { newHomeAtRoot } from "@/lib/home-v2/config";
import { HOME_OPENED, shapeHomeUsage } from "@/lib/home-v2/steps";
import { parseBeacon } from "@/lib/tracking/beacon";
import { trackablePath } from "@/lib/tracking/privacy";

const h = vi.hoisted(() => ({ session: null as null | { userId: string }, fail: false, views: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", () => ({
  getSession: async () => {
    if (h.fail) throw new Error("no database");
    return h.session;
  },
}));
vi.mock("@/lib/visitor-geo.server", () => ({ getVisitorMarket: async () => "CA" }));
vi.mock("@/lib/fx", () => ({ getUsdPerCad: async () => ({ usdPerCad: 0.7 }) }));
vi.mock("@/components/platform/platform-shell", () => ({ PlatformShell: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/app/[lang]/platform/page", () => ({ default: () => <p>feed</p> }));
vi.mock("@/app/[lang]/(home)/home-v2", () => ({ default: () => <p>new home</p> }));
vi.mock("@/lib/tracking/client", () => ({ trackPageView: (path: string) => h.views.push(path) }));

const load = () => import("@/app/[lang]/(home)/page");
const show = async (lang: string) => {
  const { default: HomePage } = await load();
  return renderToStaticMarkup(await HomePage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({}) }));
};

beforeEach(() => {
  h.session = null;
  h.fail = false;
  h.views.length = 0;
  vi.unstubAllEnvs();
});

describe("who sees which home at /", () => {
  it("signed out in English: the new one", async () => {
    expect(await show("en")).toBe("<p>new home</p>");
  });

  it("members keep the feed matched to them", async () => {
    h.session = { userId: "u1" };
    expect(await show("en")).toContain("feed");
    expect(await show("en")).not.toContain("new home");
  });

  it("French and Spanish keep the translated home", async () => {
    for (const lang of ["fr", "es"]) expect(await show(lang)).toContain("feed");
  });

  it("still answers when the session can't be read", async () => {
    h.fail = true;
    expect(await show("en")).toBe("<p>new home</p>");
  });

  it("goes back for everyone when the switch is off", async () => {
    vi.stubEnv("PMRFP_HOME_V2", "off");
    expect(await show("en")).toContain("feed");
    expect(newHomeAtRoot({ lang: "en", signedIn: false }, { PMRFP_HOME_V2: "off" })).toBe(false);
  });
});

describe("what Google reads at /", () => {
  it("keeps the title, description, canonical and language links, and stays indexable", async () => {
    const { generateMetadata } = await load();
    const m = await generateMetadata({ params: Promise.resolve({ lang: "en" }) });
    expect(JSON.stringify(m.title)).toMatch(/Commercial Property RFPs & Public Tenders in Canada and the US/);
    expect(m.description).toMatch(/^Open commercial property contracts across Canada and the U\.S\./);
    expect(m.alternates).toEqual({ canonical: "/", languages: { en: "/", fr: "/fr", es: "/es", "x-default": "/" } });
    expect(m.robots).toBeUndefined();
  });

  it.each([
    ["/home-v2?utm_source=preview", "/?utm_source=preview"],
    ["/en/home-v2", "/"],
    ["/fr/home-v2", "/fr"],
    ["/es/home-v2", "/es"],
  ])("permanently redirects %s to its homepage", async (source, destination) => {
    const response = await unstable_getResponseFromNextConfig({
      url: `https://pmrfp.com${source}`, nextConfig,
    });
    expect(response.status).toBe(308);
    expect(getRedirectUrl(response)).toBe(`https://pmrfp.com${destination}`);
  });
});

describe("counting that it was shown", () => {
  it("is one page view of its own, once per page load, and never twice at /home-v2", async () => {
    vi.resetModules();
    const { homeOpened } = await import("@/lib/home-v2/track");
    homeOpened("/home-v2");
    homeOpened("/fr/home-v2");
    expect(h.views).toEqual([]);
    homeOpened("/");
    homeOpened("/");
    expect(h.views).toEqual([HOME_OPENED]);
  });

  it("is a path the live counter takes, and adds to the opened row", () => {
    expect(trackablePath(HOME_OPENED)).toBe(true);
    const pv = parseBeacon(JSON.stringify({ v: 1, items: [{ t: "pv", p: HOME_OPENED }] }));
    expect(pv.ok && pv.items).toEqual([{ t: "pv", path: HOME_OPENED, ref: "" }]);
    const rows = shapeHomeUsage([{ path: HOME_OPENED, views: 40 }, { path: "/home-v2", views: 2 }, { path: "/", views: 900 }]);
    expect(rows).toEqual([{ key: "/home-v2", label: "Opened the page", detail: "", taps: 42 }]);
  });
});
