import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

let LANG: "en" | "fr" | "es" = "en";
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return {
    getLang: () => LANG,
    getT: (ns: string) => (getDictionary(LANG) as unknown as Record<string, unknown>)[ns],
  };
});
vi.mock("@/i18n/link", () => ({
  default: ({ href, children, prefetch: _prefetch, ...rest }: { href: string; children: React.ReactNode; prefetch?: boolean }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT ${to}`); },
}));
vi.mock("@/components/public/directory-card", () => ({
  DirectoryCard: ({ vendor }: { vendor: { name: string } }) => <article data-vendor={vendor.name} />,
}));
vi.mock("@/components/trusted/quote-request", () => ({
  QuoteRequest: ({ tradeName }: { tradeName: string }) => <button data-quote={tradeName} />,
}));

type Page = { list: Record<string, unknown>; trades: { organizationId: string; note: string | null; vendor: { name: string; categories: string[] } }[]; pro: boolean };
let PAGE: Page | null = null;
vi.mock("@/lib/trusted/data", () => ({ getPublicTrustedList: async () => PAGE }));

import { renderToStaticMarkup } from "react-dom/server";
import { TrustedPageView, trustedPageMetadata } from "@/components/trusted/trusted-page-view";

const trade = (name: string, ...categories: string[]) => ({ organizationId: name, note: null, vendor: { name, categories } });
const view = async (service?: string) => renderToStaticMarkup(await TrustedPageView({ handle: "dana-cohen", service }));
const shown = (html: string) => [...html.matchAll(/data-vendor="([^"]+)"/g)].map((m) => m[1]);

beforeEach(() => {
  LANG = "en";
  PAGE = {
    list: { handle: "dana-cohen", displayName: "Dana Cohen", brokerage: null, headline: null, contactPhone: null, contactEmail: null },
    trades: [trade("Birch Painting", "Painting"), trade("Vale Painters", "Painting", "Drywall"), trade("Flow Plumbing", "Plumbing")],
    pro: false,
  };
});

describe("one-service link on a trusted-trades page", () => {
  it("shows every trade on the main page, with a shortcut per service", async () => {
    const html = await view();
    expect(shown(html)).toEqual(["Birch Painting", "Vale Painters", "Flow Plumbing"]);
    expect(html).toContain('href="/trusted/dana-cohen/painting"');
    expect(html).toContain('href="/trusted/dana-cohen/plumbing"');
    expect(html).toContain('href="/trusted/dana-cohen/drywall"');
  });

  it("shows only that service's trades, each still with its quote button", async () => {
    const html = await view("painting");
    expect(shown(html)).toEqual(["Birch Painting", "Vale Painters"]);
    expect(html).not.toContain('data-quote="Flow Plumbing"');
    expect(html).toContain('data-quote="Birch Painting"');
    // The way back to the whole page.
    expect(html).toContain('href="/trusted/dana-cohen"');
  });

  it("sends an old or mistyped service link to the agent's page, and a hidden page nowhere", async () => {
    await expect(view("roofing")).rejects.toThrow("REDIRECT /trusted/dana-cohen");
    LANG = "fr";
    await expect(view("roofing")).rejects.toThrow("REDIRECT /fr/trusted/dana-cohen");
    PAGE = null;
    await expect(view("painting")).rejects.toThrow("NOT_FOUND");
  });

  it("has no shortcuts when the page has one service", async () => {
    PAGE!.trades = [trade("Birch Painting", "Painting"), trade("Vale Painters", "Painting")];
    expect(await view()).not.toContain("/trusted/dana-cohen/painting");
  });

  it("stays out of search and names the service in the title", async () => {
    const meta = await trustedPageMetadata("dana-cohen", "en", "painting");
    expect(meta.robots).toEqual({ index: false, follow: true });
    expect(meta.title).toBe("Painting: Dana Cohen's trusted trades");
    expect((await trustedPageMetadata("dana-cohen", "en")).robots).toEqual({ index: false, follow: true });
  });
});
