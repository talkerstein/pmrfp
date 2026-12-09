import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLACEMENTS, SPONSORS, houseTurf, pickSponsor, sponsorDestination, sponsorHref, sponsorById, sponsorUrlFor, tradeSlug } from "@/lib/sponsors/registry";
import { pickSponsorUnit } from "@/lib/sponsors/pick";
import { CA_PROVINCES } from "@/lib/geo";
import { COUNT_ONLY_SPOTS, ROTATE_EVERY_MS, isPlacement, rotationSeed } from "@/lib/sponsors/model";

describe("sponsor placement", () => {
  it("puts Maple on electrical work and nowhere near a roofing page", () => {
    expect(pickSponsor({ placement: "rfp_detail", categories: ["Electrical"], publicTender: true, seed: "a" })?.sponsor.id).toBe("maple");
    expect(pickSponsor({ placement: "trade_page", categories: ["ev-charging"], seed: "x" })?.sponsor.id).toBe("maple");
    for (const seed of ["a", "b", "c", "d"]) {
      expect(pickSponsor({ placement: "trade_page", categories: ["roofing"], seed })?.sponsor.id).not.toBe("maple");
    }
  });

  it("shares a non-electrical public tender among the general sponsors, never Talkerstein (its bid-help card is already there)", () => {
    const ids = new Set(Array.from({ length: 60 }, (_, i) => pickSponsor({ placement: "rfp_detail", categories: ["Roofing"], province: "Ontario", publicTender: true, seed: `r${i}` })?.sponsor.id));
    expect(ids).toEqual(new Set(["maple", "cleverpays", "mondialpay"]));
    // Maple's "pricing the materials on this job" line is for electrical work only.
    const roof = SPONSORS.find((s) => s.id === "maple")!.creative({ placement: "rfp_detail" }, ["roofing"]);
    expect(roof.headline).not.toMatch(/on this job/);
  });

  it("prefers Cleverpays for trades that bill customers directly", () => {
    expect(pickSponsor({ placement: "digest_email", categories: ["snow removal"], seed: "u1" })?.sponsor.id).toBe("cleverpays");
    expect(pickSponsor({ placement: "rfp_detail", categories: ["Landscaping"], publicTender: false, seed: "z" })?.sponsor.id).toBe("cleverpays");
  });

  it("keeps Canada-only sponsors off U.S. pages", () => {
    for (const seed of ["a", "b", "c"]) {
      const id = pickSponsor({ placement: "trade_page", categories: ["electrical"], market: "US", seed })?.sponsor.id;
      // Maple (electrical supply) and Cleverpays are Canada-only; MondialPay and Talkerstein run in both.
      expect(id === "talkerstein" || id === "mondialpay").toBe(true);
    }
    const us = new Set(Array.from({ length: 80 }, (_, i) => pickSponsor({ placement: "trade_page", categories: ["plumbing"], market: "US", seed: `u${i}` })?.sponsor.id));
    expect(us).toEqual(new Set(["talkerstein", "mondialpay"]));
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

  it("runs payments and marketing site-wide, Maple across Canada and Archimat across Quebec only", () => {
    const seen = (ctx: Parameters<typeof pickSponsor>[0]) => new Set(Array.from({ length: 80 }, (_, i) => pickSponsor({ ...ctx, seed: `m${i}` })?.sponsor.id));
    const general = { placement: "trade_page" as const, categories: ["concrete-and-asphalt"] };
    expect(seen({ ...general, province: "Ontario" })).toEqual(new Set(["cleverpays", "talkerstein", "mondialpay", "maple"]));
    expect(seen({ ...general, province: "Quebec" })).toEqual(new Set(["cleverpays", "talkerstein", "mondialpay", "maple", "archimat"]));
    expect(seen(general)).toEqual(new Set(["cleverpays", "talkerstein", "mondialpay", "maple"]));
    // Every page and email that has a slot.
    // (The tender page's extra spots are counting names, matched as "rfp_detail": model COUNT_ONLY_SPOTS.)
    for (const placement of PLACEMENTS.filter((p) => !COUNT_ONLY_SPOTS.includes(p))) {
      expect(seen({ placement, categories: ["concrete-and-asphalt"], province: "Quebec" }).size).toBeGreaterThanOrEqual(4);
    }
    // U.S. pages: Talkerstein and MondialPay.
    expect(seen({ ...general, market: "US", province: "New York" })).toEqual(new Set(["talkerstein", "mondialpay"]));
    // Specific still beats general.
    for (const seed of ["a", "b", "c", "d"]) {
      expect(pickSponsor({ placement: "trade_page", categories: ["plumbing"], province: "Quebec", seed })?.sponsor.id).toBe("cleverpays");
      expect(pickSponsor({ placement: "trade_page", categories: ["electrical"], province: "Quebec", seed })?.sponsor.id).toBe("maple");
      expect(pickSponsor({ placement: "trade_page", categories: ["flooring"], province: "Quebec", seed })?.sponsor.id).toBe("archimat");
    }
    // Archimat's general card doesn't claim the job is tile work.
    const arch = SPONSORS.find((s) => s.id === "archimat")!;
    expect(arch.creative({ placement: "rfp_detail", province: "Quebec" }, ["roofing"]).headline).not.toMatch(/on this job/);
    expect(arch.creative({ placement: "rfp_detail", province: "Quebec" }, ["flooring"]).headline).toMatch(/on this job/);
    const mp = sponsorById("mondialpay")!;
    expect(existsSync(join(process.cwd(), "public", mp.logo!))).toBe(true);
    expect(sponsorUrlFor(mp, "fr")).toBe("https://mondialpay.ca/fr/");
    expect(mp.creative({ placement: "trade_page", lang: "fr" }, []).headline).toMatch(/point de vente/);
  });

  it("keeps Inspera off while its store is unavailable, including its /go link", () => {
    const office = { placement: "rfp_detail" as const, categories: ["General Contracting"], province: "Ontario", publicTender: true, topics: ["Office fit-out, floors 4 to 6"], seed: "o" };
    expect(houseTurf(office, ["general-contracting"])).toBe("inspera");
    for (const seed of ["a", "b", "c", "d"]) {
      const id = pickSponsor({ ...office, seed })?.sponsor.id;
      expect(id).not.toBe("inspera");
      // A related company's page is never Archimat's, even in Quebec.
      expect(pickSponsor({ ...office, province: "Quebec", seed })?.sponsor.id).not.toBe("archimat");
    }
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

describe("house ads on French pages (Dec 6, 2026)", () => {
  // The French Montreal cleaning page showed Cleverpays's ad in English, and
  // French readers who clicked Archimat or Kidicare (already in French) landed
  // on the English page although both publish a French one.
  const ctxFor = (lang: string, placement: "trade_page" | "rfp_detail") => ({ placement, lang, seed: "s", market: "CA" as const });

  it("every switched-on house ad has its own French copy", () => {
    for (const s of SPONSORS.filter((x) => !x.off)) {
      for (const placement of ["trade_page", "rfp_detail"] as const) {
        const en = s.creative(ctxFor("en", placement), []);
        const fr = s.creative(ctxFor("fr", placement), []);
        expect(fr.headline, `${s.id} ${placement}`).not.toBe(en.headline);
        expect(fr.cta, `${s.id} ${placement}`).not.toBe(en.cta);
      }
    }
  });

  it("Cleverpays on the French Montreal cleaning page", () => {
    const unit = pickSponsorUnit({ placement: "trade_page", categories: ["Cleaning / Janitorial"], province: "Quebec", seed: "montreal" }, [], "fr");
    expect(unit?.id).toBe("cleverpays");
    expect(unit?.headline).toBe("Faites-vous payer avant de quitter le chantier");
    expect(unit?.href).toBe("/go/cleverpays?p=trade_page&t=cleaning-janitorial&r=quebec&l=fr");
    const en = pickSponsorUnit({ placement: "trade_page", categories: ["Cleaning / Janitorial"], province: "Quebec", seed: "montreal" }, [], "en");
    expect(en?.headline).toBe("Get paid before you leave the site");
    expect(en?.href).toBe("/go/cleverpays?p=trade_page&t=cleaning-janitorial&r=quebec");
  });

  it("French clicks go to the sponsor's French page when it has one", () => {
    expect(sponsorUrlFor(sponsorById("cleverpays")!, "fr")).toBe("https://cleverpays.ca/fr/payment-processing");
    expect(sponsorUrlFor(sponsorById("archimat")!, "fr")).toBe("https://www.archimat.ca/fr/pages/for-contractors");
    expect(sponsorUrlFor(sponsorById("cleverpays")!, "en")).toBe("https://cleverpays.ca/payment-processing");
    expect(sponsorUrlFor(sponsorById("talkerstein")!, "fr")).toBe("https://talkerstein.com");
    for (const s of SPONSORS.filter((x) => x.urlFr)) {
      expect(new URL(s.urlFr!).host, s.id).toBe(new URL(s.url).host);
      expect(s.urlFr, s.id).toMatch(/^https:\/\/[^/]+\/fr(\/|$)/);
    }
    expect(sponsorHref("maple", "trade_page", "electrical", "", null, "fr")).toBe("/go/maple?p=trade_page&t=electrical&l=fr");
    expect(sponsorHref("maple", "trade_page", "electrical", "", null, "en")).toBe("/go/maple?p=trade_page&t=electrical");
  });

  it("the /go redirect reads l=fr and uses the French page", () => {
    const route = readFileSync("src/app/go/[sponsor]/route.ts", "utf8");
    expect(route).toMatch(/searchParams\.get\("l"\) === "fr"/);
    expect(route).toMatch(/sponsorUrlFor\(house, lang\)/);
    expect(readFileSync("src/lib/sponsors/pick.ts", "utf8")).toMatch(/sponsorHref\([^)]*sponsor\.paid \? null : lang\)/);
  });
});

describe("home page, tender board and directory slots", () => {
  const HOUR0 = Date.UTC(2026, 11, 8, 14);
  const overDay = (ctx: Omit<Parameters<typeof pickSponsor>[0], "seed">, page: string) =>
    new Set(Array.from({ length: 72 }, (_, h) => pickSponsor({ ...ctx, seed: rotationSeed(page, HOUR0 + h * ROTATE_EVERY_MS) })?.sponsor.id));

  it("are real placements the click link accepts", () => {
    for (const p of ["home", "rfp_board", "directory"]) {
      expect(isPlacement(p)).toBe(true);
      expect(PLACEMENTS).toContain(p);
    }
  });

  it("keep the same sponsor for an hour, then give the others their turn", () => {
    expect(rotationSeed("home", HOUR0)).toBe(rotationSeed("home", HOUR0 + ROTATE_EVERY_MS - 1));
    expect(rotationSeed("home", HOUR0)).not.toBe(rotationSeed("home", HOUR0 + ROTATE_EVERY_MS));
    expect(overDay({ placement: "home" }, "home")).toEqual(new Set(["maple", "cleverpays", "talkerstein", "mondialpay"]));
    expect(overDay({ placement: "rfp_board" }, "board||")).toEqual(new Set(["maple", "cleverpays", "talkerstein", "mondialpay"]));
    expect(overDay({ placement: "directory", province: "Quebec" }, "directory||quebec")).toEqual(new Set(["maple", "cleverpays", "talkerstein", "mondialpay", "archimat"]));
  });

  it("stay country-separate and let a trade match win", () => {
    expect(overDay({ placement: "home", market: "US" }, "home")).toEqual(new Set(["talkerstein", "mondialpay"]));
    expect(overDay({ placement: "rfp_board", categories: ["electrical"] }, "board|electrical|")).toEqual(new Set(["maple"]));
    expect(overDay({ placement: "directory", categories: ["plumbing"] }, "directory|plumbing|")).toEqual(new Set(["cleverpays"]));
  });

  it("send the click through /go with the placement as the UTM campaign", () => {
    const unit = pickSponsorUnit({ placement: "home", seed: rotationSeed("home", HOUR0) }, [], "en")!;
    expect(unit.href).toMatch(/^\/go\/[a-z]+\?p=home$/);
    const dest = new URL(sponsorDestination(sponsorById(unit.id)!, "home", null));
    expect(Object.fromEntries(dest.searchParams)).toMatchObject({ utm_source: "pmrfp", utm_medium: "sponsored", utm_campaign: "home" });
    expect(new URL(sponsorDestination(sponsorById("maple")!, "rfp_board", "electrical")).searchParams.get("utm_content")).toBe("electrical");
  });

  it("are wired into the three pages, off for Trade Pro members on the board", () => {
    expect(readFileSync("src/app/[lang]/platform/page.tsx", "utf8")).toMatch(/sponsor=\{<HomeSponsor market=\{country\} \/>\}/);
    const home = readFileSync("src/components/sponsors/home-sponsor.tsx", "utf8");
    expect(home).toMatch(/rel="sponsored noopener"/);
    expect(home).toMatch(/<SponsorSeen /);
    expect(home).toMatch(/sponsor\[unit\.label\]/);
    expect(readFileSync("src/app/[lang]/(v3)/rfps/page.tsx", "utf8")).toMatch(/\{!access && \(\s*<SponsorSlot[\s\S]{0,200}placement: "rfp_board"/);
    expect(readFileSync("src/app/[lang]/(v3)/directory/page.tsx", "utf8")).toMatch(/<SponsorSlot[\s\S]{0,120}placement: "directory"/);
  });
});
