/**
 * Supplier ad creatives: one upload cut to every aspect ratio, and the link
 * tags (affiliate ids, the advertiser's own utm_ tags, {macros}) added to the
 * advertiser's own link. Pure helpers plus the sharp image pipeline.
 */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { AD_RATIOS, clampPct, cropBox, sizeAdvice } from "@/lib/ads/creative-shape";
import { checkLinkTags, expandMacros, type LinkTag, parseLinkTags, trackedUrl } from "@/lib/ads/destination";
import { normalizeAdImage, renderAdImage } from "@/lib/ads/media";
import { AdsError } from "@/lib/ads/store";

const problems = (tags: LinkTag[], dest = "https://example.com/contractors", mode: "pmrfp" | "own" = "pmrfp") => checkLinkTags(tags, dest, mode).map((p) => `${p.index ?? "*"}:${p.problem}`);

describe("cropBox: the same crop the browser preview shows", () => {
  it("takes the largest box of the ratio and places it like CSS object-position", () => {
    expect(cropBox(2000, 1000, "square", 50, 50)).toEqual({ left: 500, top: 0, width: 1000, height: 1000 });
    expect(cropBox(2000, 1000, "square", 0, 50)).toMatchObject({ left: 0 });
    expect(cropBox(2000, 1000, "square", 100, 50)).toMatchObject({ left: 1000 });
    const tall = cropBox(1000, 2000, "landscape", 50, 0);
    expect(tall).toMatchObject({ left: 0, top: 0, width: 1000, height: 523 });
    expect(cropBox(1000, 2000, "landscape", 50, 100).top).toBe(2000 - 523);
    const p = cropBox(3000, 3000, "portrait");
    expect(p.width / p.height).toBeCloseTo(AD_RATIOS.portrait.w / AD_RATIOS.portrait.h, 2);
  });
  it("clamps bad focal values instead of failing", () => {
    expect(clampPct(-20)).toBe(0);
    expect(clampPct(140)).toBe(100);
    expect(clampPct("abc")).toBe(50);
    expect(cropBox(2000, 1000, "square", 999, -5)).toMatchObject({ left: 1000, top: 0 });
  });
  it("gives plain size advice", () => {
    expect(sizeAdvice(200, 900).ok).toBe(false);
    expect(sizeAdvice(800, 600)).toMatchObject({ ok: true });
    expect(sizeAdvice(800, 600).note).toMatch(/sharper/);
    expect(sizeAdvice(2400, 1400)).toEqual({ ok: true, note: null });
  });
});

describe("image uploads are normalized on PMRFP's side", () => {
  const solid = (w: number, h: number, color: string) => sharp({ create: { width: w, height: h, channels: 3, background: color } });

  it("refuses non-images, SVG and tiny images", async () => {
    await expect(normalizeAdImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image")).rejects.toMatchObject({ code: "invalid_image" });
    await expect(normalizeAdImage(Buffer.from("GIF89a....not really"), "image")).rejects.toBeInstanceOf(AdsError);
    await expect(normalizeAdImage(await solid(200, 200, "#888888").png().toBuffer(), "image")).rejects.toMatchObject({ code: "image_too_small" });
    await expect(normalizeAdImage(Buffer.alloc(0), "image")).rejects.toMatchObject({ code: "file_too_large" });
  });

  it("re-encodes to WebP, drops EXIF and finds a background colour", async () => {
    const jpeg = await solid(1600, 900, "#c03020").jpeg().withExif({ IFD0: { Copyright: "camera owner", Artist: "someone" } }).toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeTruthy();
    const out = await normalizeAdImage(jpeg, "image");
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect([out.width, out.height]).toEqual([1600, 900]);
    expect(out.dominant).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("cuts every ratio at its exact size, around the focal point", async () => {
    // Left half red, right half blue.
    const left = await solid(800, 800, "#ff0000").png().toBuffer();
    const src = await solid(1600, 800, "#0000ff").composite([{ input: left, left: 0, top: 0 }]).png().toBuffer();
    const master = await normalizeAdImage(src, "image");
    const asset = { id: "crop-test", width: master.width, height: master.height, dominant: master.dominant };
    for (const r of ["landscape", "square", "portrait"] as const) {
      const out = await renderAdImage(master.data, { ...asset, id: `crop-${r}` }, r, { x: 50, y: 50 }, "cover");
      const m = await sharp(out).metadata();
      expect([m.width, m.height, m.format]).toEqual([AD_RATIOS[r].w, AD_RATIOS[r].h, "webp"]);
    }
    const redSide = await sharp(await renderAdImage(master.data, { ...asset, id: "crop-left" }, "square", { x: 0, y: 50 }, "cover")).stats();
    const blueSide = await sharp(await renderAdImage(master.data, { ...asset, id: "crop-right" }, "square", { x: 100, y: 50 }, "cover")).stats();
    expect(redSide.channels[0].mean).toBeGreaterThan(200);
    expect(blueSide.channels[2].mean).toBeGreaterThan(200);
    // "Show whole picture" keeps both halves and pads with a background colour.
    const whole = await sharp(await renderAdImage(master.data, { ...asset, id: "crop-contain" }, "square", { x: 0, y: 50 }, "contain")).stats();
    expect(whole.channels[0].mean).toBeGreaterThan(40);
    expect(whole.channels[2].mean).toBeGreaterThan(40);
  });
});

describe("link tags", () => {
  it("accepts affiliate ids, sub-ids and macros", () => {
    expect(problems([["ref", "pmrfp-{region}"], ["aff_id", "48213"], ["sub", "{click_id}"]])).toEqual([]);
  });
  it("keeps utm_ for PMRFP unless the supplier chose their own tags", () => {
    expect(problems([["utm_source", "pmrfp"]])).toEqual(["0:reserved_key"]);
    expect(problems([["utm_source", "pmrfp"], ["utm_medium", "display"]], undefined, "own")).toEqual([]);
  });
  it("refuses redirect names, URLs, unsafe characters, unknown macros, duplicates and clashes", () => {
    expect(problems([["url", "x"]])).toEqual(["0:redirect_key"]);
    expect(problems([["Next", "x"]])).toEqual(["0:redirect_key"]);
    expect(problems([["sub", "https://evil.example"]])).toEqual(["0:url_value"]);
    expect(problems([["sub", "www.evil.example"]])).toEqual(["0:url_value"]);
    expect(problems([["sub", "a&b=c"]])).toEqual(["0:bad_value"]);
    expect(problems([["sub", "<script>"]])).toEqual(["0:bad_value"]);
    expect(problems([["sub", " padded"]])).toEqual(["0:bad_value"]);
    expect(problems([["sub", "{email}"]])).toEqual(["0:unknown_macro"]);
    expect(problems([["sub", "{region"]])).toEqual(["0:bad_value"]);
    expect(problems([["bad key", "x"]])).toEqual(["0:bad_key"]);
    expect(problems([["ref", "a"], ["REF", "b"]])).toEqual(["1:duplicate_key"]);
    expect(problems([["ref", "a"]], "https://example.com/p?ref=old")).toEqual(["0:in_link"]);
    expect(problems(Array.from({ length: 11 }, (_, i) => [`k${i}`, "v"] as LinkTag))).toContain("*:too_many");
  });
  it("refuses a set that could make the link too long", () => {
    const long = Array.from({ length: 10 }, (_, i) => [`k${i}`, `{trade}{placement}{campaign}{click_id}`] as LinkTag);
    expect(problems(long, `https://example.com/${"p".repeat(600)}`)).toContain("*:too_long");
  });
  it("builds the landing link: own tags only, macros filled, fragment kept", () => {
    const u = new URL(trackedUrl("https://example.com/c?src=web#top", {
      campaignId: "camp-1", placement: "opportunity_list_inline", medium: "display", mode: "own",
      tags: [["aff", "pmrfp-{region}-{trade}"], ["sub", "{click_id}"], ["utm_source", "pmrfp"], ["c", "{campaign}/{placement}"]],
      macros: { region: "ON", trade: "electrical", click_id: "dec-9" },
    }));
    expect(Object.fromEntries(u.searchParams)).toEqual({ src: "web", aff: "pmrfp-ON-electrical", sub: "dec-9", utm_source: "pmrfp", c: "camp-1/opportunity_list_inline" });
    expect(u.hash).toBe("#top");
    expect(u.searchParams.get("utm_campaign")).toBeNull();
  });
  it("adds PMRFP's tags first in the default mode, then the supplier's", () => {
    const u = new URL(trackedUrl("https://example.com/", { campaignId: "camp-1", placement: "trade_region_sponsor", medium: "display", tags: [["ref", "x"]] }));
    expect([...u.searchParams.keys()]).toEqual(["utm_source", "utm_medium", "utm_campaign", "utm_content", "ref"]);
  });
  it("leaves unknown braces alone and parses form input without throwing", () => {
    expect(expandMacros("{region}-{nope}", { region: "QC" })).toBe("QC-{nope}");
    expect(parseLinkTags("not json")).toEqual([]);
    expect(parseLinkTags('{"a":1}')).toEqual([]);
    expect(parseLinkTags('[["ref","x"],["",""],["sub",3],[1]]')).toEqual([["ref", "x"], ["sub", "3"]]);
  });
});


it("allows restricted Stripe keys only in their matching ads environment", async () => {
  const { paymentAdapter } = await import("@/lib/ads/config");
  const env = { NODE_ENV: "production" };
  expect(paymentAdapter({ ...env, PMRFP_ADS_ENVIRONMENT: "live", STRIPE_SECRET_KEY: "rk_live_fixture" })).toBe("stripe_live");
  expect(paymentAdapter({ ...env, PMRFP_ADS_ENVIRONMENT: "live", STRIPE_SECRET_KEY: "rk_test_fixture" })).toBe("unavailable");
  expect(paymentAdapter({ ...env, STRIPE_SECRET_KEY: "rk_test_fixture" })).toBe("stripe_test");
  expect(paymentAdapter({ ...env, STRIPE_SECRET_KEY: "rk_live_fixture" })).toBe("unavailable");
});
