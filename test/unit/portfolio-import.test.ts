/**
 * Portfolio importer: the pure crawl helpers (robots, original-size URLs,
 * duplicate photos, curation checks, holding photos back) and the store the
 * site reads imported work from (only for listed companies, RFP prefill).
 */
import { describe, expect, it } from "vitest";
import * as lib from "../../scripts/portfolio-import/lib.mjs";
import { listWork, parseSimilar, relatedWork, splitBeforeAfter, spreadAcrossCompanies, workPath, workSummary } from "@/lib/portfolio-imports/store";
import { similarWorkDefaults } from "@/lib/portfolio-imports/rfp";
import type { ImportedEntry, ImportedImage, ImportedPortfolio } from "@/lib/portfolio-imports/types";

const img = (id: string, role: ImportedImage["role"] = null): ImportedImage => ({
  id, alt: `Photo ${id}`, role, width: 1600, height: 1200, src: `/portfolio/x/${id}-1600.webp`, thumb: `/portfolio/x/${id}-640.webp`,
  sourceUrl: `https://example.test/${id}.jpg`, sourcePage: "https://example.test/work",
});
const entry = (slug: string, o: Partial<ImportedEntry> = {}): ImportedEntry => ({
  slug, kind: "project", title: `Title ${slug}`, description: "d", trade: "Plumbing", tradeSlug: "plumbing", service: "Drain repair",
  sector: "commercial", propertyType: null, city: null, workPerformed: [], materials: [], tags: [], cover: "a", images: [img("a")],
  sourcePages: [], importedAt: "2026-12-10T14:00:00.000Z", ...o,
});
const portfolio = (slug: string, entries: ImportedEntry[]): ImportedPortfolio => ({
  slug, site: `https://${slug}.test`, importId: `${slug}-1`, importedAt: "2026-12-10T14:00:00.000Z", updatedAt: "2026-12-10T14:00:00.000Z",
  crawledAt: "2026-12-10T13:00:00.000Z", reviewedBy: "t", permission: { basis: "b", confirmedBy: "c", confirmedOn: "2026-12-10" },
  flagged: [], profileSuggestions: {}, counts: { imagesDiscovered: 1, imagesUnique: 1, imagesApproved: 1, rejected: 0 }, entries,
});
const ALL = [
  portfolio("acme-plumbing", [entry("drain"), entry("riser", { service: "Riser replacement" }), entry("boiler", { kind: "showcase", service: "Drain repair" })]),
  portfolio("best-electric", [entry("panel", { trade: "Electrical", tradeSlug: "electrical", service: "Panel upgrade" })]),
  portfolio("city-plumbing", [entry("stack", { importedAt: "2026-12-11T09:00:00.000Z" })]),
];

describe("robots.txt", () => {
  const rules = lib.parseRobots("User-agent: *\nDisallow: /private/\nAllow: /private/gallery/\nCrawl-delay: 5\nSitemap: https://a.test/sitemap.xml\n\nUser-agent: badbot\nDisallow: /\n");
  it("reads the * group, its delay and the sitemap", () => {
    expect(rules.crawlDelay).toBe(5);
    expect(rules.sitemaps).toEqual(["https://a.test/sitemap.xml"]);
  });
  it("blocks a disallowed path and lets the longer Allow win", () => {
    expect(lib.robotsAllows(rules, "/private/notes")).toBe(false);
    expect(lib.robotsAllows(rules, "/private/gallery/1")).toBe(true);
    expect(lib.robotsAllows(rules, "/projects")).toBe(true);
  });
  it("uses our own group when the site names us", () => {
    const own = lib.parseRobots("User-agent: *\nAllow: /\n\nUser-agent: PMRFP-PortfolioImporter\nDisallow: /\n");
    expect(lib.robotsAllows(own, "/anything")).toBe(false);
  });
  it("honours wildcards and end anchors", () => {
    const wild = lib.parseRobots("User-agent: *\nDisallow: /*?print=\nDisallow: /*.pdf$\n");
    expect(lib.robotsAllows(wild, "/page?print=1")).toBe(false);
    expect(lib.robotsAllows(wild, "/file.pdf")).toBe(false);
    expect(lib.robotsAllows(wild, "/file.pdf.html")).toBe(true);
  });
});

describe("image URLs", () => {
  it("picks the widest srcset candidate", () => {
    expect(lib.largestFromSrcset("a-300.jpg 300w, a-1200.jpg 1200w, a-768.jpg 768w")).toBe("a-1200.jpg");
    expect(lib.largestFromSrcset("a.jpg 1x, a@2x.jpg 2x")).toBe("a@2x.jpg");
    expect(lib.largestFromSrcset("")).toBeNull();
  });
  it("finds the original behind common resized URLs", () => {
    expect(lib.originalImageUrl("https://a.test/wp-content/uploads/job-1024x683.jpg")).toBe("https://a.test/wp-content/uploads/job.jpg");
    expect(lib.originalImageUrl("https://cdn.prod.website-files.com/abc/panel-p-800.jpg")).toBe("https://cdn.prod.website-files.com/abc/panel.jpg");
    expect(lib.originalImageUrl("https://static.wixstatic.com/media/ab_cd.jpg/v1/fill/w_400,h_300/x.jpg")).toBe("https://static.wixstatic.com/media/ab_cd.jpg");
    expect(lib.originalImageUrl("https://a.test/_next/image?url=%2Fphotos%2Fjob.jpg&w=640&q=75")).toBe("https://a.test/photos/job.jpg");
    // No known pattern: unchanged, and a Webflow-style suffix on another host is left alone.
    expect(lib.originalImageUrl("https://a.test/photos/step-p-800.jpg")).toBe("https://a.test/photos/step-p-800.jpg");
  });
  it("spots site furniture by name", () => {
    expect(lib.looksLikeFurniture("https://a.test/img/logo-white.png")).toBe(true);
    expect(lib.looksLikeFurniture("https://a.test/img/hero.svg")).toBe(true);
    expect(lib.looksLikeFurniture("https://a.test/img/kitchen-renovation.jpg")).toBe(false);
  });
});

describe("duplicates and pages", () => {
  it("groups near-identical hashes and keeps the largest first", () => {
    const groups = lib.clusterDuplicates([
      { id: "small", hash: "ffff0000ffff0000", pixels: 100 },
      { id: "big", hash: "ffff0000ffff0001", pixels: 900 },
      { id: "other", hash: "0000ffff0000ffff", pixels: 500 },
    ]);
    expect(groups.map((g: { id: string }[]) => g.map((i) => i.id))).toEqual([["big", "small"], ["other"]]);
    expect(lib.hashDistance("ffff0000ffff0000", "ffff0000ffff0003")).toBe(2);
  });
  it("keeps crawling on the same site only, without tracking parameters or files", () => {
    expect(lib.pageKey("/projects?utm_source=x#top", "https://www.a.test/", "https://a.test")).toBe("https://www.a.test/projects");
    expect(lib.pageKey("https://other.test/projects", "https://a.test/", "https://a.test")).toBeNull();
    expect(lib.pageKey("/brochure.pdf", "https://a.test/", "https://a.test")).toBeNull();
    expect(lib.pageKey("/wp-admin/", "https://a.test/", "https://a.test")).toBeNull();
  });
  it("builds plain slugs", () => {
    expect(lib.slugify("Café & Bar: Plumbing Re-pipe!")).toBe("cafe-and-bar-plumbing-re-pipe");
  });
});

describe("curation checks", () => {
  const good = () => ({
    projects: [{
      title: "Balcony repair", kind: "project", description: "x".repeat(60), trade: "Building Restoration", service: "Balcony repair",
      sector: "residential", cover: "a", images: [{ id: "a", alt: "Balcony slab edge after repair" }, { id: "b", alt: "Scaffold on the east face", role: "progress" }],
    }],
    flagged: [{ id: "b", concern: "A worker's face is visible." }],
  });
  it("passes a complete curation", () => {
    expect(lib.curationProblems(good(), ["a", "b"])).toEqual([]);
  });
  it("catches an unknown photo, a missing cover, missing alt text and a reused photo", () => {
    const bad = good();
    bad.projects[0].cover = "zzz";
    bad.projects[0].images[1].alt = "";
    bad.projects.push({ ...bad.projects[0], title: "Second", cover: "a", images: [{ id: "a", alt: "Same photo again" }] });
    const problems = lib.curationProblems(bad, ["a"]).join("\n");
    expect(problems).toContain("cover must be one of its images");
    expect(problems).toContain("image b is not in the inventory");
    expect(problems).toContain("image b needs alt text");
    expect(problems).toContain("image a is already in");
  });
  it("holds a photo back: it leaves the entry, the cover moves, the reason is kept", () => {
    const result = lib.holdBack(good(), ["a", "nope"], "Third-party copyright mark.");
    expect(result.curation.projects[0].images.map((i: { id: string }) => i.id)).toEqual(["b"]);
    expect(result.curation.projects[0].cover).toBe("b");
    expect(result.curation.flagged).toContainEqual({ id: "a", concern: `${lib.HELD_PREFIX}Third-party copyright mark.` });
    expect(result.unknown).toEqual(["nope"]);
    expect(lib.curationProblems(result.curation, ["a", "b"])).toEqual([]);
  });
  it("drops an entry whose every photo is held, and marks an existing flag", () => {
    const result = lib.holdBack(good(), ["a", "b"], "Not their job.");
    expect(result.curation.projects).toEqual([]);
    expect(result.droppedEntries).toEqual(["Balcony repair"]);
    expect(result.curation.flagged.find((f: { id: string }) => f.id === "b").concern).toBe(`${lib.HELD_PREFIX}Not their job. A worker's face is visible.`);
  });
});

describe("imported work store", () => {
  it("never returns work of a company that is not listed", () => {
    const items = listWork(["acme-plumbing", "city-plumbing"], ALL);
    expect(items.some((i) => i.orgSlug === "best-electric")).toBe(false);
    expect(listWork([], ALL)).toEqual([]);
  });
  it("orders newest import first, projects before service examples", () => {
    const items = listWork(["acme-plumbing", "city-plumbing"], ALL);
    expect(items[0].entry.slug).toBe("stack");
    expect(items.at(-1)?.entry.kind).toBe("showcase");
  });
  it("spreads a strip across companies", () => {
    const strip = spreadAcrossCompanies(listWork(["acme-plumbing", "best-electric", "city-plumbing"], ALL), 4);
    expect(new Set(strip.slice(0, 3).map((i) => i.orgSlug)).size).toBe(3);
    expect(strip).toHaveLength(4);
  });
  it("relates same-company work and same-trade work from other companies", () => {
    const pool = listWork(["acme-plumbing", "best-electric", "city-plumbing"], ALL);
    const related = relatedWork({ orgSlug: "acme-plumbing", entry: ALL[0].entries[0] }, pool);
    expect(related.sameCompany.map((i) => i.entry.slug)).toEqual(["boiler", "riser"]);
    expect(related.otherCompanies.map((i) => i.orgSlug)).toEqual(["city-plumbing"]);
  });
  it("counts entries and thumbnails per company", () => {
    expect(workSummary(ALL).get("acme-plumbing")).toMatchObject({ count: 3 });
    expect(workSummary(ALL).get("acme-plumbing")?.thumbs).toHaveLength(3);
  });
  it("pairs before and after photos in order", () => {
    const { pairs, rest } = splitBeforeAfter([img("b1", "before"), img("x"), img("a1", "after"), img("b2", "before")]);
    expect(pairs.map((p) => [p.before.id, p.after.id])).toEqual([["b1", "a1"]]);
    expect(rest.map((i) => i.id)).toEqual(["x", "b2"]);
  });
  it("parses only well-formed 'similar' references to real entries", () => {
    expect(parseSimilar("acme-plumbing/drain", ALL)?.entry.slug).toBe("drain");
    expect(parseSimilar("acme-plumbing/nope", ALL)).toBeNull();
    expect(parseSimilar("../../etc/passwd", ALL)).toBeNull();
    expect(parseSimilar(undefined, ALL)).toBeNull();
    expect(workPath("acme-plumbing", "drain")).toBe("/directory/acme-plumbing/work/drain");
  });
});

describe("job-record imports", () => {
  it("reads quoted CSV cells with commas, doubled quotes and CRLF endings", () => {
    const rows = lib.parseCsv('File,Photo Taken,Note\r\na.jpg,"2026-09-16, 3:27 p.m.","say ""hi"""\r\n\r\nb.jpg,x,y');
    expect(rows).toEqual([["File", "Photo Taken", "Note"], ["a.jpg", "2026-09-16, 3:27 p.m.", 'say "hi"'], ["b.jpg", "x", "y"]]);
  });
  it("refuses text that names the source system, a job number or a technician", () => {
    expect(lib.jobRecordLeaks("Sump pump replacement in Etobicoke (M8Z)", ["Alex"])).toEqual([]);
    expect(lib.jobRecordLeaks("From ServiceTitan", [])).toEqual(["source system name"]);
    expect(lib.jobRecordLeaks("see job 12345678", [])).toEqual(["job number"]);
    expect(lib.jobRecordLeaks("Installed by Alex on site", ["Alex"])).toEqual(["name: Alex"]);
    expect(lib.jobRecordLeaks("Alexandria faucet", ["Alex"])).toEqual([]);
  });
  it("finds the photo inside a phone's dark bezel, and leaves a plain photo alone", () => {
    const w = 100, h = 160;
    const phone = new Uint8Array(w * h).fill(20);
    for (let y = 40; y < 120; y++) for (let x = 15; x < 85; x++) phone[y * w + x] = 180;
    const box = lib.findScreenCrop(phone, w, h);
    expect(box).not.toBeNull();
    expect(box!.left).toBeGreaterThanOrEqual(15);
    expect(box!.left + box!.width).toBeLessThanOrEqual(85);
    expect(box!.top).toBeGreaterThanOrEqual(40);
    expect(box!.top + box!.height).toBeLessThanOrEqual(120);
    expect(lib.findScreenCrop(new Uint8Array(w * h).fill(180), w, h)).toBeNull();
  });
  it("treats an orange phone case as frame in a colour image", () => {
    const w = 60, h = 100, rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const inside = x >= 10 && x < 50 && y >= 20 && y < 80;
      rgb.set(inside ? [170, 170, 170] : [230, 110, 30], (y * w + x) * 3);
    }
    const box = lib.findScreenCrop(rgb, w, h, { channels: 3 });
    expect(box && box.left >= 10 && box.left + box.width <= 50).toBe(true);
  });
  it("counts job-record entries alongside website entries on a profile", () => {
    const mixed = portfolio("mixed-plumbing", [entry("site"), entry("sump", { origin: "job-records", completed: "2026-09", city: "Etobicoke (M8Z)" })]);
    expect(workSummary([mixed]).get("mixed-plumbing")?.count).toBe(2);
  });
});

describe("RFP prefill from a work example", () => {
  const t = { title: "{service}: something like this", summary: "Like {name}: \"{title}\" ({url})." };
  const o = { all: ALL, vendorName: async (slug: string) => (slug === "acme-plumbing" ? "Acme Plumbing" : null) };
  it("fills title, summary and trade for a listed company", async () => {
    const d = await similarWorkDefaults("acme-plumbing/drain", ["plumbing", "electrical"], t, o);
    expect(d?.title).toBe("Drain repair: something like this");
    expect(d?.summary).toContain("Acme Plumbing");
    expect(d?.summary).toContain("/directory/acme-plumbing/work/drain");
    expect(d?.categories).toEqual(["plumbing"]);
  });
  it("leaves the trade out when the board has no such category", async () => {
    expect((await similarWorkDefaults("acme-plumbing/drain", ["roofing"], t, o))?.categories).toBeUndefined();
  });
  it("gives nothing for an unlisted company or a bad reference", async () => {
    expect(await similarWorkDefaults("best-electric/panel", ["electrical"], t, o)).toBeNull();
    expect(await similarWorkDefaults("garbage", ["electrical"], t, o)).toBeNull();
  });
});
