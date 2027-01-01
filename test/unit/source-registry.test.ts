import { describe, expect, it } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { PUBLIC_TENDER_SOURCES } from "@/lib/tenders/sources";
import { PERISCOPE_SITES } from "@/lib/tenders/periscope-sites";
import { CITY_SOURCES } from "@/lib/tenders/city-sources";
import { CANADABUYS_FEED_KEYS } from "@/lib/tenders/canadabuys-access";
import { publicTenderCountry } from "@/lib/tenders/sources";
import { IMPORT_JOBS } from "@/lib/feeds/schedule";
import { TENDER_FEEDS, feedsCovering } from "@/lib/feeds/tender-feeds";
import { sourceRegistry } from "@/lib/feeds/source-registry";

const FILE = resolve(__dirname, "../../docs/authority/source-registry.json");
const sorted = (keys: Iterable<string>) => [...new Set(keys)].sort();

describe("tender feeds", () => {
  it("has exactly one entry for every source a tender can carry", () => {
    const known = sorted([...PUBLIC_TENDER_SOURCES.map((s) => s.key), ...PERISCOPE_SITES.map((s) => s.key), ...CITY_SOURCES.map((c) => c.key)]);
    expect(sorted(TENDER_FEEDS.map((f) => f.key))).toEqual(known);
    expect(TENDER_FEEDS).toHaveLength(known.length);
  });

  it("names a real scheduled job for each", () => {
    for (const f of TENDER_FEEDS) expect(Object.keys(IMPORT_JOBS), f.key).toContain(f.job);
  });

  it("marks the files the publisher bars bots from as uploads, and nothing else", () => {
    expect(sorted(TENDER_FEEDS.filter((f) => f.state === "upload").map((f) => f.key))).toEqual(sorted(CANADABUYS_FEED_KEYS));
  });

  it("agrees with the country the listing pages use", () => {
    expect(publicTenderCountry("roof-repair-tor-5830241025")).toBe(TENDER_FEEDS.find((f) => f.key === "toronto")?.country);
    expect(publicTenderCountry("roof-repair-nyc-20261231001")).toBe(TENDER_FEEDS.find((f) => f.key === "nyc")?.country);
    expect(publicTenderCountry("roof-repair-webs-57805")).toBe(TENDER_FEEDS.find((f) => f.key === "wa-webs")?.country);
  });
});

describe("feedsCovering", () => {
  const keys = (country: "CA" | "US", province: string | null) => feedsCovering(country, province).map((f) => f.key);

  it("gives a province its own feeds and the federal ones, never another province's or the other country's", () => {
    const ontario = keys("CA", "Ontario");
    expect(ontario).toEqual(expect.arrayContaining(["canadabuys", "toronto", "ontario-northland"]));
    expect(ontario).not.toContain("seao");
    expect(ontario).not.toContain("sam");
  });

  it("never claims a feed that is switched off", () => {
    expect(keys("CA", "Saskatchewan")).not.toContain("sasktenders");
    expect(keys("CA", "Ontario")).not.toContain("muskoka");
  });

  it("gives a country page only the country-wide feeds", () => {
    expect(keys("US", null)).toEqual(["sam"]);
  });
});

describe("source registry", () => {
  const registry = sourceRegistry();

  it("lists each source once, with a credit", () => {
    expect(new Set(registry.map((s) => s.id)).size).toBe(registry.length);
    for (const s of registry.filter((r) => r.state !== "off")) expect(s.credit, s.id).not.toBe("");
  });

  it("covers every import job, so a new scheduled source can't go unrecorded", () => {
    const jobs = new Set(registry.map((s) => s.job));
    for (const job of Object.keys(IMPORT_JOBS)) expect(jobs.has(job), job).toBe(true);
  });

  it("never shows records from a source that is switched off", () => {
    expect(registry.filter((s) => s.state === "off" && s.public)).toEqual([]);
  });

  it("matches docs/authority/source-registry.json (UPDATE_SOURCE_REGISTRY=1 rewrites it)", () => {
    const text = `${JSON.stringify(registry, null, 2)}\n`;
    if (process.env.UPDATE_SOURCE_REGISTRY === "1") {
      mkdirSync(dirname(FILE), { recursive: true });
      writeFileSync(FILE, text);
    }
    expect(readFileSync(FILE, "utf8").replace(/\r\n/g, "\n")).toBe(text);
  });
});
