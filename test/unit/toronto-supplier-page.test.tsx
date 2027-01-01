import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

/** The Toronto supplier page's two figures: the average is never above the largest published amount. */
const h = vi.hoisted(() => ({ supplier: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/components/v3/simple", () => ({
  SH2: ({ children }: { children?: React.ReactNode }) => <h2>{children}</h2>,
  SimplePage: ({ children }: { children?: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/growth/bid-alert-box", () => ({ BidAlertBox: () => null }));
vi.mock("@/lib/data/toronto-awards", async (original) => ({
  ...(await original<typeof import("@/lib/data/toronto-awards")>()),
  getTorontoSupplier: async () => h.supplier,
}));

import SupplierPage from "@/app/[lang]/(v3)/toronto-contracts/[slug]/page";
import { aggregateSuppliers, type TorontoRow } from "@/lib/data/toronto-awards";

const row = (doc: string, amount: number | null): TorontoRow => ({
  supplier: "Fixture Roofing Ltd.", doc, type: "RFT", category: "Construction Services", amount,
  date: "2025-03-01", division: "Fixture Division", description: "Roof replacement", wards: 0,
});
async function figures(rows: TorontoRow[]) {
  [h.supplier] = aggregateSuppliers(rows);
  const html = renderToStaticMarkup(await SupplierPage({ params: Promise.resolve({ lang: "en", slug: "fixture-roofing-ltd" }) }));
  return html.match(/Largest published amount[^<]*/)?.[0];
}
/** One award the City lists with five amounts. */
const lots = (doc: string) => [100_000, 101_000, 102_000, 103_000, 104_000].map((amount) => row(doc, amount));

describe("Toronto supplier page figures", () => {
  it("leaves awards with several amounts, or none, out of the average", async () => {
    expect(await figures([...lots("A"), ...lots("B"), row("C", 40_000), row("D", 60_000), row("E", null)]))
      .toBe("Largest published amount: $104K · Average of 2 awards with one published amount: $50K");
  });

  it("gives no average when fewer than two awards state one amount", async () => {
    expect(await figures([...lots("A"), ...lots("B"), row("C", 40_000)])).toBe("Largest published amount: $104K");
  });
});
