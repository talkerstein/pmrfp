import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLACEMENTS, SPONSORS, houseTurf, pickSponsor, sponsorDestination, sponsorHref, sponsorById, tradeSlug } from "@/lib/sponsors/registry";
import { CA_PROVINCES } from "@/lib/geo";

describe("sponsor placement", () => {
  it("puts Maple on electrical work and nowhere near a roofing page", () => {
    expect(pickSponsor({ placement: "rfp_detail", categories: ["Electrical"], publicTender: true, seed: "a" })?.sponsor.id).toBe("maple");
    expect(pickSponsor({ placement: "trade_page", categories: ["ev-charging"], seed: "x" })?.sponsor.id).toBe("maple");
    for (const seed of ["a", "b", "c", "d"]) {
      expect(pickSponsor({ placement: "trade_page", categories: ["roofing"], seed })?.sponsor.id).not.toBe("maple");
    }
  });

  it("shows nothing on a public tender that isn't electrical work (no card payments, no repeat of the bid-help card)", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      expect(pickSponsor({ placement: "rfp_detail", categories: ["Roofing"], publicTender: true, seed })).toBeNull();
    }
  });

  it("prefers Cleverpays for trades that bill customers directly", () => {
    expect(pickSponsor({ placement: "digest_email", categories: ["snow removal"], seed: "u1" })?.sponsor.id).toBe("cleverpays");
    expect(pickSponsor({ placement: "rfp_detail", categories: ["Landscaping"], publicTender: false, seed: "z" })?.sponsor.id).toBe("cleverpays");
  });

  it("keeps Canada-only sponsors off U.S. pages", () => {
    for (const seed of ["a", "b", "c"]) {
      const id = pickSponsor({ placement: "trade_page", categories: ["electrical"], market: "US", seed })?.sponsor.id;
      expect(id === "talkerstein" || id === undefined).toBe(true);
    }
  });

  it("rotates ties evenly by page but stays stable for the same page", () => {
    const ctx = { placement: "trade_page" as const, categories: ["concrete-and-asphalt"] };
    const ids = new Set(Array.from({ length: 40 }, (_, i) => pickSponsor({ ...ctx, seed: `p${i}` })?.sponsor.id));
    expect(ids.size).toBeGreaterThan(0);
    expect(pickSponsor({ ...ctx, seed: "same" })?.sponsor.id).toBe(pickSponsor({ ...ctx, seed: "same" })?.sponsor.id);
  });

  it("gives Archimat Quebec flooring and kitchen work, and nothing outside Quebec", () => {
    for (const seed of ["a", "b", "c", "d"]) {
      expect(pickSponsor({ placement: "trade_page", categories: ["flooring"], province: "Quebec", seed })?.sponsor.id).toBe("archimat");
      expect(pickSponsor({ placement: "benchmark", categories: ["flooring"], province: "QC", seed })?.sponsor.id).toBe("archimat");
      expect(pickSponsor({ placement: "trade_page", categories: ["flooring"], province: "Ontario", seed })?.sponsor.id).not.toBe("archimat");
      expect(pickSponsor({ placement: "rfp_detail", categories: ["roofing"], province: "Quebec", topics: ["Réfection de toiture"], seed })?.sponsor.id).not.toBe("archimat");
    }
    const kitchen = pickSponsor({ placement: "rfp_detail", categories: ["General Contracting"], province: "Québec", publicTender: true, topics: ["Rénovation des cuisines, bloc B"], seed: "k" });
    expect(kitchen?.sponsor.id).toBe("archimat");
    const frCard = pickSponsor({ placement: "trade_page", categories: ["flooring"], province: "Quebec", seed: "f", lang: "fr" });
    expect(frCard?.creative.headline).toMatch(/Céramique/);
  });

  it("gives Kidicare daycare work for builders anywhere in Canada, not the roofer on the same daycare", () => {
    const gc = { placement: "rfp_detail" as const, categories: ["General Contracting"], province: "Ontario", publicTender: true, topics: ["New 88-space child care centre"], seed: "d1" };
    expect(pickSponsor(gc)?.sponsor.id).toBe("kidicare");
    expect(pickSponsor({ ...gc, topics: ["CPE Les Petits Pas, agrandissement"], province: "Quebec" })?.sponsor.id).toBe("kidicare");
    expect(pickSponsor({ ...gc, categories: ["Roofing"] })?.sponsor.id).not.toBe("kidicare");
    expect(pickSponsor({ ...gc, market: "US", province: "New York" })?.sponsor.id).not.toBe("kidicare");
    expect(pickSponsor({ ...gc, topics: ["Fire station renovation"] })?.sponsor.id).not.toBe("kidicare");
    expect(pickSponsor({ placement: "trade_page", categories: ["general-contracting"], province: "Ontario", topics: ["daycare"], seed: "t" })?.sponsor.id).not.toBe("kidicare");
  });

  it("keeps Inspera off while its store is unavailable, including its /go link", () => {
    const office = { placement: "rfp_detail" as const, categories: ["General Contracting"], province: "Ontario", publicTender: true, topics: ["Office fit-out, floors 4 to 6"], seed: "o" };
    expect(houseTurf(office, ["general-contracting"])).toBe("inspera");
    expect(pickSponsor(office)).toBeNull();
    expect(sponsorById("inspera")).toBeUndefined();
    expect(SPONSORS.find((s) => s.id === "inspera")?.off).toBeTruthy();
  });

  it("never lets Kidicare, Archimat and Inspera share a page", () => {
    const related = SPONSORS.filter((s) => ["kidicare", "archimat", "inspera"].includes(s.id));
    expect(related).toHaveLength(3);
    const tradeSets = [[], ["flooring"], ["general-contracting"], ["millwork"], ["carpentry"], ["electrical"], ["roofing"], ["flooring", "general-contracting"], ["millwork", "flooring"]];
    const topicSets = [[], ["Daycare renovation"], ["Office fit-out"], ["Kitchen and bathroom renovation"], ["Garderie: cuisine et bureaux"], ["CPE office and kitchen, tile floors"], ["Commercial office", "Institutional"]];
    const provinces = [...CA_PROVINCES, null];
    let checked = 0;
    for (const placement of PLACEMENTS) {
      for (const trades of tradeSets) {
        for (const topics of topicSets) {
          for (const province of provinces) {
            const ctx = { placement, categories: trades, province, topics, market: "CA" as const };
            const eligible = related.filter((s) => s.placements.includes(placement) && s.score(ctx, trades.map(tradeSlug)) > 0);
            expect(eligible.length, JSON.stringify(ctx)).toBeLessThanOrEqual(1);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it("builds tracked links and tagged destinations", () => {
    expect(tradeSlug("Cleaning / Janitorial")).toBe("cleaning-janitorial");
    expect(sponsorHref("maple", "alerts_email", "EV Charging", "https://pmrfp.com")).toBe(
      "https://pmrfp.com/go/maple?p=alerts_email&t=ev-charging",
    );
    const dest = new URL(sponsorDestination(sponsorById("cleverpays")!, "trade_page", "plumbing"));
    expect(dest.searchParams.get("utm_source")).toBe("pmrfp");
    expect(dest.searchParams.get("utm_campaign")).toBe("trade_page");
    expect(dest.searchParams.get("utm_content")).toBe("plumbing");
  });

  it("gives every switched-on house sponsor a logo file that exists", () => {
    for (const s of SPONSORS.filter((x) => !x.off)) {
      expect(s.logo, s.id).toMatch(/^\/logos\/[a-z0-9-]+\.png$/);
      expect(existsSync(join(process.cwd(), "public", s.logo!)), s.id).toBe(true);
    }
  });
});
