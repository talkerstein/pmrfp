import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lang: "en", cached: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", async (original) => ({ ...await original<typeof import("@/i18n/server")>(), getLang: () => mocks.lang }));
vi.mock("next/cache", async (original) => ({ ...await original<typeof import("next/cache")>(),
  unstable_cache: (run: (...a: unknown[]) => unknown) => (...a: unknown[]) => { mocks.cached++; return run(...a); } }));
vi.mock("@/lib/d1/taxonomy-backend", () => ({ d1TaxonomyEnabled: () => true }));
vi.mock("@/lib/d1/taxonomy-server", () => ({ d1TaxonomyRows: async () => [{ slug: "roofing", name: "Roofing", active: true, sort_order: 1 }] }));

import { compareBids, type SheetBid } from "@/lib/bid-compare/rules";
import bidCompare from "@/i18n/messages/bidCompare";
import { SheetGrid, SheetSummary } from "@/components/bid-compare/sheet-grid";
import { buildSheet, type BidRow } from "@/lib/bid-compare/view";
import { getCategories } from "@/lib/data/taxonomy";
import NotFound from "@/app/[lang]/not-found";
import Missing, { dynamic } from "@/app/[lang]/[...missing]/page";

const bid = (id: string, price: number | null, linePrices: Record<string, number | null> = {}): SheetBid => ({ id, price, taxAmount: null, taxPercent: null, linePrices });
const items = [{ id: "roof", label: "Roof" }, { id: "drains", label: "Drains" }] as Parameters<typeof compareBids>[1];
const lacks = (...bids: SheetBid[]) => compareBids(bids, items).lowestLacks;

describe("the lowest bid", () => {
  it("is flagged when it has no price for an item another bid priced", () => {
    expect(lacks(bid("a", 100, { roof: 100 }), bid("b", 150, { roof: 90, drains: 60 }))).toEqual({ a: ["drains"] });
  });
  it("is not flagged when nobody priced the item, when it is complete, or when only a higher bid has gaps", () => {
    expect(lacks(bid("a", 100, { roof: 100 }), bid("b", 150, { roof: 150 }))).toEqual({});
    expect(lacks(bid("a", 100, { roof: 50, drains: 50 }), bid("b", 150, { roof: 150 }))).toEqual({});
  });
  it("is not flagged because of a bid without a total price", () => {
    expect(lacks(bid("a", 100, { roof: 100 }), bid("b", null, { drains: 60 }))).toEqual({});
  });
  it("says so in every language", () => {
    expect(JSON.stringify(bidCompare).match(/"lowestLacks"/g)).toHaveLength(6);
  });
});

describe("the sheet a board reads", () => {
  const row = (id: string, company_name: string, total_price: number, line_prices: Record<string, number>) =>
    ({ id, position: 0, created_at: "2026-12-29", company_name, total_price, line_prices, tax_amount: null, tax_percent: null }) as unknown as BidRow;
  const sheet = (lang: "en" | "fr" | "es", rows: BidRow[]) => {
    const view = buildSheet({ scopeItems: items, bids: rows, certs: [], orgs: [] as never, shared: true });
    const p = { view, country: "CA" as const, lang, t: bidCompare[lang].sheet };
    return renderToStaticMarkup(<><SheetSummary {...p} /><SheetGrid {...p} recommendedId={null} awardedId={null} board /></>);
  };
  it("names the item the lowest bid has no price for, in three languages", () => {
    const rows = [row("a", "Acme", 100, { roof: 100 }), row("b", "Beta", 150, { roof: 90, drains: 60 })];
    expect(sheet("en", rows)).toContain("Acme has no price for: Drains.");
    expect(sheet("en", rows)).toContain("Lowest, check the items");
    expect(sheet("fr", rows)).toContain("pas de prix pour : Drains.");
    expect(sheet("es", rows)).toContain("Acme no tiene precio para: Drains.");
  });
  it("stays as it was when the lowest bid is complete", () => {
    const html = sheet("en", [row("a", "Acme", 100, { roof: 50, drains: 50 }), row("b", "Beta", 150, { roof: 150 })]);
    expect(html).not.toContain("check the items");
    expect(html).not.toContain("has no price for");
  });
});

describe("the not-found page", () => {
  it.each([["en", "This page doesn&#x27;t exist"], ["fr", "Cette page n&#x27;existe pas"], ["es", "Esta página no existe"]])("offers ways on in %s", (lang, title) => {
    mocks.lang = lang;
    const html = renderToStaticMarkup(<NotFound />);
    expect(html).toContain(title);
    expect(html).toMatch(/href="[^"]*\/rfps"/);
  });
  it("answers unknown addresses with a 404 and keeps none of them", async () => {
    expect(dynamic).toBe("force-dynamic");
    await expect(Missing({ params: Promise.resolve({ lang: "en" }) })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
  });
});

it("keeps trades and regions for a few minutes on the live site, so hourly pages can renew", async () => {
  expect((await getCategories())[0].slug).toBe("roofing");
  expect(mocks.cached).toBe(1);
});

it("pages that show the board's open counts are not hourly pages: they could never renew", () => {
  const pages = ["become-a-supplier", "for-property-managers", "for-trades", "for/[vertical]"];
  for (const page of pages) {
    const source = readFileSync(`src/app/[lang]/(v3)/${page}/page.tsx`, "utf8");
    expect(source, page).toContain('export const dynamic = "force-dynamic"');
    expect(source, page).not.toContain("export const revalidate");
  }
});
