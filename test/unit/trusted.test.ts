import { describe, expect, it } from "vitest";
import {
  FREE_LIMIT, applyOrder, canAddTrade, handleFromName, normalizeHandle, serviceSlug, servicesOf, telHref, tradesForService, visibleTrades,
} from "@/lib/trusted/rules";

describe("trusted-trades rules", () => {
  it("normalizes handles to the same shape the database enforces", () => {
    expect(normalizeHandle("Dana Cohen")).toBe("dana-cohen");
    expect(normalizeHandle("  Élise Tremblay-Roy! ")).toBe("elise-tremblay-roy");
    expect(normalizeHandle("ab")).toBeNull();
    expect(normalizeHandle("admin")).toBeNull();
    expect(normalizeHandle("x".repeat(60))).toHaveLength(40);
    // Same pattern as the trusted_lists.handle check constraint.
    for (const h of ["dana-cohen", "abc", "a1b"]) expect(h).toMatch(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/);
  });

  it("builds a first handle from the name, then the company", () => {
    expect(handleFromName("Dana Cohen", "RE/MAX Hallmark")).toBe("dana-cohen");
    expect(handleFromName(null, "RE/MAX Hallmark")).toBe("re-max-hallmark");
    expect(handleFromName("", "")).toBe("my-trusted-trades");
  });

  it("caps free pages and lets Realtor Pro go unlimited", () => {
    expect(canAddTrade(FREE_LIMIT - 1, false)).toBe(true);
    expect(canAddTrade(FREE_LIMIT, false)).toBe(false);
    expect(canAddTrade(40, true)).toBe(true);
    const items = Array.from({ length: 8 }, (_, i) => i);
    expect(visibleTrades(items, false)).toHaveLength(FREE_LIMIT);
    expect(visibleTrades(items, true)).toHaveLength(8);
  });

  it("only makes a call link from something that looks like a phone number", () => {
    expect(telHref("(416) 555-0199")).toBe("tel:4165550199");
    expect(telHref("+1 416 555 0199")).toBe("tel:+14165550199");
    expect(telHref("call me")).toBeNull();
  });

  it("reorders the trades the editor shows and leaves hidden ones in their slots", () => {
    expect(applyOrder(["a", "b", "c"], ["c", "a", "b"])).toEqual(["c", "a", "b"]);
    // "b" is saved but not shown in the editor (its listing is hidden): it stays second.
    expect(applyOrder(["a", "b", "c", "d"], ["d", "c", "a"])).toEqual(["d", "b", "c", "a"]);
    expect(applyOrder(["a", "b"], [])).toEqual(["a", "b"]);
    expect(applyOrder(["a", "b"], ["a", "z"])).toBeNull();
    expect(applyOrder(["a", "b"], ["a", "a"])).toBeNull();
  });

  it("builds one-service links only from the trades a page shows", () => {
    const trade = (...categories: string[]) => ({ vendor: { categories } });
    const trades = [trade("Painting & Decorating", "Drywall"), trade("Plumbing"), trade("Painting & Decorating"), trade("Roofing")];
    expect(serviceSlug("Painting & Decorating")).toBe("painting-decorating");
    expect(serviceSlug("  Électricité ")).toBe("electricite");
    expect(servicesOf(trades)).toEqual([
      { slug: "painting-decorating", name: "Painting & Decorating", count: 2 },
      { slug: "drywall", name: "Drywall", count: 1 },
      { slug: "plumbing", name: "Plumbing", count: 1 },
      { slug: "roofing", name: "Roofing", count: 1 },
    ]);
    expect(tradesForService(trades, "painting-decorating")).toEqual([trades[0], trades[2]]);
    expect(tradesForService(trades, "electrical")).toEqual([]);
    // A free page shows its first five: a service only the sixth trade offers gets no link.
    const six = [...Array.from({ length: 5 }, () => trade("Plumbing")), trade("Roofing")];
    expect(servicesOf(visibleTrades(six, false)).map((s) => s.slug)).toEqual(["plumbing"]);
    expect(servicesOf(visibleTrades(six, true)).map((s) => s.slug)).toEqual(["plumbing", "roofing"]);
  });
});
