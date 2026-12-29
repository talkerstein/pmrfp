// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import postcss from "postcss";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * The cookie choice is one slim line at the very bottom (Dec 22, 2026). As a
 * box it covered the sign-up button on phones and a card on the home. It still
 * asks first: nothing loads until Accept.
 */
const nav = vi.hoisted(() => ({ lang: "en" as "en" | "fr" | "es", path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
vi.mock("next/script", () => ({ default: ({ src, id }: { src?: string; id?: string }) => <i data-script={src ?? id} /> }));
vi.mock("@/i18n/link", () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock("@/i18n/provider", () => ({ useT: () => getDictionary(nav.lang).sharedClient }));

const words = (lang: "en" | "fr" | "es") => getDictionary(lang).sharedClient.consent;
/** Loaded fresh each time: the component remembers an answer for as long as the page is open. */
const show = async () => {
  vi.resetModules();
  const { AnalyticsConsent } = await import("@/components/analytics-consent");
  return render(<AnalyticsConsent gaId="G-TEST1234" />);
};
const stored = () => window.localStorage.getItem("pmrfp-analytics-consent");
const reserved = () => document.documentElement.style.getPropertyValue("--consent-h");
const scripts = () => document.querySelectorAll("[data-script]").length;

beforeEach(() => {
  nav.lang = "en";
  nav.path = "/";
  window.localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_CLARITY_ID", "abc123");
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 47.2 } as DOMRect);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the cookie line", () => {
  it.each(["en", "fr", "es"] as const)("%s: says who gets the data and what for, links to privacy, and offers both choices", async (lang) => {
    nav.lang = lang;
    await show();
    const line = screen.getByRole("region");
    for (const said of ["Google Analytics", "Microsoft Clarity", lang === "fr" ? "enregistrements" : lang === "es" ? "grabaciones" : "recordings"]) expect(line.textContent).toContain(said);
    expect(line.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([words(lang).accept, words(lang).decline]);
    expect(words(lang).bodyBoth.length).toBeLessThan(160);
  });

  it("loads nothing before an answer or after Decline", async () => {
    await show();
    expect(scripts()).toBe(0);
    fireEvent.click(screen.getByText("Decline"));
    expect(screen.queryByRole("region")).toBeNull();
    expect(scripts()).toBe(0);
    expect(stored()).toBe("denied");
  });

  it("keeps room for itself while it shows, and gives it back after", async () => {
    await show();
    expect(reserved()).toBe("48px");
    expect(document.documentElement.hasAttribute("data-consent-line")).toBe(true);
    fireEvent.click(screen.getByText("Accept"));
    expect(reserved()).toBe("");
    expect(document.documentElement.hasAttribute("data-consent-line")).toBe(false);
    expect(scripts()).toBeGreaterThan(0);
    expect(stored()).toBe("granted");
  });

  it("a page opened with a private link loads nothing, also after Accept, and neither does the rest of that visit", async () => {
    window.localStorage.setItem("pmrfp-analytics-consent", "granted");
    nav.path = "/shared/k3y";
    vi.resetModules();
    const { AnalyticsConsent } = await import("@/components/analytics-consent");
    const page = render(<AnalyticsConsent gaId="G-TEST1234" />);
    expect(scripts()).toBe(0);
    nav.path = "/rfps";
    page.rerender(<AnalyticsConsent gaId="G-TEST1234" />);
    expect(scripts()).toBe(0);
    expect(screen.queryByRole("region")).toBeNull();
    cleanup();
    // A visit without such a link, for the same person.
    await show();
    expect(scripts()).toBeGreaterThan(0);
  });

  it("the privacy page names the button by its real label", () => {
    const quoted = { en: "“Accept”", fr: "« Accepter »", es: "“Aceptar”" };
    for (const lang of ["en", "fr", "es"] as const) {
      expect(JSON.stringify(getDictionary(lang).misc)).toContain(quoted[lang]);
      expect(quoted[lang]).toContain(words(lang).accept);
    }
  });
});

describe("bars at the bottom of a page sit above the line", () => {
  const src = join(process.cwd(), "src");
  const files = (ending: string) => readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(ending)).map((f) => [f.replaceAll("\\", "/"), readFileSync(join(src, f), "utf8")] as const);

  it("in the style files", () => {
    const sheets = files(".css").map(([f, css]) => [f, postcss.parse(css)] as const);
    // Every class that is fixed or sticky at the bottom somewhere, then every rule that sets its bottom.
    const bars = new Set<string>();
    const last = (selector: string) => selector.split(",").map((s) => s.trim().match(/\.[\w-]+(?=[^.\s>+~]*$)/)?.[0]).filter((c): c is string => !!c);
    const each = (fn: (file: string, rule: postcss.Rule, bottom: string | undefined, position: string | undefined) => void) => {
      for (const [f, root] of sheets) root.walkRules((r) => {
        const get = (p: string) => r.nodes.filter((n): n is postcss.Declaration => n.type === "decl" && n.prop === p).at(-1)?.value;
        fn(f, r, get("bottom"), get("position"));
      });
    };
    each((_f, r, bottom, position) => { if (bottom !== undefined && /fixed|sticky/.test(position ?? "")) last(r.selector).forEach((c) => bars.add(c)); });
    const under: string[] = [];
    each((f, r, bottom) => { if (bottom !== undefined && bottom !== "auto" && last(r.selector).some((c) => bars.has(c)) && !bottom.includes("--consent-h")) under.push(`${f}: ${r.selector} { bottom: ${bottom} }`); });
    expect([...bars]).toEqual(expect.arrayContaining([".ob-nav", ".pf-tabs", ".pw-sticky", ".v3-sticky", ".v3-toast"]));
    expect(under).toEqual([]);
  });

  it("on the first screen of the home: the lowest photo card is lifted, and the last row waits for the answer where there is no room", () => {
    const home = postcss.parse(readFileSync(join(src, "components/home-v2/home-v2.css"), "utf8"));
    const of = (selector: string, prop: string) => {
      const found: string[] = [];
      home.walkRules((r) => { if (r.selector === selector) r.walkDecls(prop, (d) => { found.push(d.value); }); });
      return found;
    };
    // his screenshot, Dec 22: "Materials and equipment" was under the box
    expect(of(".hs-supplier", "top")).toHaveLength(1);
    expect(of(".hs-supplier", "top")[0]).toContain("--consent-h");
    expect(of(".hv2", "--hv2-lift").some((v) => v.includes("--consent-h"))).toBe(true);
    expect(of("[data-consent-line] .hv2-ways", "visibility")).toEqual(["hidden"]);
    // phones slide the text up instead of re-laying the page, and only while the line shows
    expect(of(".hv2", "--hv2-rise")).toEqual(["0px"]);
    expect(of("[data-consent-line] .hv2", "--hv2-rise")[0]).toContain("--consent-h");
  });

  it("in the components", () => {
    // The email box waits for the cookie answer (consentPending), so the two are never up together.
    // The side panel opens over the whole page, the line included.
    const exempt = ["components/analytics-consent.tsx", "components/public/email-capture.tsx", "components/ui/sheet.tsx"];
    const under = files(".tsx").filter(([f]) => !exempt.includes(f)).flatMap(([f, code]) => (code.match(/"[^"\n]*\b(?:fixed|sticky)\b[^"\n]*\bbottom-\d[^"\n]*"/g) ?? []).map((c) => `${f}: ${c.slice(0, 80)}`));
    expect(under).toEqual([]);
  });
});
