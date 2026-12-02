import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clearLookupCache, lookupProperty, RANGE_WINDOW, rangeStarts } from "@/lib/property-intel/lookup";
import { parseAddress, type ParsedAddress } from "@/lib/property-intel/address";
import { rangesContaining, resolvePoints } from "@/lib/property-intel/resolve";
import type { FetchLike } from "@/lib/property-intel/toronto/ckan";
import { TORONTO_SOURCES } from "@/lib/property-intel/toronto/sources";

/** Recorded on 2026-11-29 from the City's API (builder name replaced with a synthetic one). */
const FIX = JSON.parse(readFileSync(join(__dirname, "..", "fixtures", "property-intel", "stratheden.json"), "utf8"));
const R = Object.fromEntries(Object.values(TORONTO_SOURCES).map((s) => [s.resourceId, s.id]));
const empty = JSON.stringify({ success: true, result: { records: [], total: 0 } });

const reply = (body: string, status = 200): Awaited<ReturnType<FetchLike>> => ({ ok: status < 300, status, headers: { get: () => "application/json" }, text: async () => body });

function cityFake(opts: { failApps?: boolean } = {}) {
  const calls: { source: string; filters: Record<string, unknown>; q: Record<string, unknown> | null; fields: string[] }[] = [];
  const fetchImpl: FetchLike = async (url) => {
    const u = new URL(url);
    const source = R[u.searchParams.get("resource_id") ?? ""];
    const filters = JSON.parse(u.searchParams.get("filters") ?? "{}");
    const q = u.searchParams.get("q") ? JSON.parse(u.searchParams.get("q")!) : null;
    calls.push({ source, filters, q, fields: (u.searchParams.get("fields") ?? "").split(",").filter(Boolean) });
    if (source === "toronto-address-points") {
      return reply(filters.ADDRESS_NUMBER === "5" && q?.LINEAR_NAME === "stratheden" ? JSON.stringify(FIX.points) : empty);
    }
    if (source === "toronto-permits-active") {
      const byGeo = Array.isArray(filters.GEO_ID) && filters.GEO_ID.includes("565995");
      const byStreet = filters.STREET_NAME === "STRATHEDEN" && (filters.STREET_NUM as string[] | undefined)?.includes("5");
      return reply(byGeo || byStreet ? JSON.stringify(FIX.permitsActive) : empty);
    }
    if (source === "toronto-dev-applications" && opts.failApps) return reply("<html>503</html>", 200);
    return reply(empty);
  };
  return { fetchImpl, calls };
}

const NOW = () => new Date("2026-11-29T12:00:00Z");
beforeEach(() => clearLookupCache());

describe("lookupProperty: the competitor example, end to end on recorded City data", () => {
  it("reproduces the job, its permits and stages from the City record", async () => {
    const { fetchImpl } = cityFake();
    const r = await lookupProperty("5 Stratheden Road, Toronto ON", { fetchImpl, now: NOW, fresh: true });
    expect(r.resolution.status).toBe("resolved");
    expect(r.summary).toMatchObject({ permits: 5, projects: 2, openPermits: 5, firstApplied: "2026-09-09", unitsCreated: 1 });
    const job = r.projects.find((p) => p.key === "26 234799")!;
    expect(job.lead.permitNum).toBe("26 234799 BLD");
    expect(job.valueCad).toBe(2_500_000);
    expect(job.permits.map((p) => `${p.permitNum}:${p.stage}`)).toEqual([
      "26 234799 BLD:issued",
      "26 234799 DRN:issued",
      "26 234799 HVA:application",
      "26 234799 PLB:issued",
    ]);
    // The HVAC permit has no issue date: it must stay blank, not borrow another date.
    expect(job.permits.find((p) => p.permitNum.endsWith("HVA"))?.issuedOn).toBeNull();
    // Found by the City's address id AND by the filed street address, deduped to one record each.
    expect(r.permits.every((p) => p.matchedBy.join() === "geo_id,street_address")).toBe(true);
  });

  it("grounds every finding in evidence the report actually holds", async () => {
    const { fetchImpl } = cityFake();
    const r = await lookupProperty("5 Stratheden Rd", { fetchImpl, now: NOW, fresh: true });
    const held = new Set([...r.permits.map((p) => p.evidenceId), ...r.applications.map((a) => a.evidenceId)]);
    expect(r.findings.length).toBeGreaterThan(0);
    for (const f of r.findings) {
      expect(f.evidence.length).toBeGreaterThan(0);
      for (const e of f.evidence) expect(held.has(e)).toBe(true);
    }
    expect(r.findings.map((f) => f.code)).toEqual(expect.arrayContaining(["open_permits", "new_build", "large_value", "demolition", "units_created"]));
    // The coverage gaps are always said out loud.
    expect(r.gaps.map((g) => g.code)).toEqual(expect.arrayContaining(["cleared_before_2017", "no_inspection_results"]));
    expect(r.attribution.text).toContain("Open Government Licence");
  });

  it("names a business builder", async () => {
    const { fetchImpl } = cityFake();
    const r = await lookupProperty("5 Stratheden Rd", { fetchImpl, now: NOW, fresh: true });
    expect(r.summary.builders).toEqual(["Example Luxury Builds"]);
    expect(r.findings.find((f) => f.code === "builder_named")?.params).toMatchObject({ builder: "Example Luxury Builds" });
  });

  it("says which source failed instead of pretending it was empty, and does not cache the answer", async () => {
    const fake = cityFake({ failApps: true });
    const r = await lookupProperty("5 Stratheden Rd", { fetchImpl: fake.fetchImpl, now: NOW });
    const apps = r.sources.find((s) => s.id === "toronto-dev-applications")!;
    expect(apps.ok).toBe(false);
    expect(apps.error).toContain("not-json");
    expect(r.gaps).toContainEqual({ code: "source_failed", source: "toronto-dev-applications" });
    expect(r.summary.permits).toBe(5);
    const before = fake.calls.length;
    await lookupProperty("5 Stratheden Rd", { fetchImpl: fake.fetchImpl, now: NOW });
    expect(fake.calls.length).toBeGreaterThan(before);
  });

  it("caches a complete answer", async () => {
    const fake = cityFake();
    await lookupProperty("5 Stratheden Rd", { fetchImpl: fake.fetchImpl, now: NOW });
    const n = fake.calls.length;
    const again = await lookupProperty("5 STRATHEDEN ROAD", { fetchImpl: fake.fetchImpl, now: NOW });
    expect(fake.calls.length).toBe(n);
    expect(again.query).toBe("5 STRATHEDEN ROAD");
  });

  it("never asks the City for planner contact fields", async () => {
    const fake = cityFake();
    await lookupProperty("5 Stratheden Rd", { fetchImpl: fake.fetchImpl, now: NOW, fresh: true });
    expect(TORONTO_SOURCES["toronto-dev-applications"].fields).toContain("CONTACT_EMAIL");
    expect(fake.calls.length).toBeGreaterThan(0);
    for (const c of fake.calls) {
      expect(c.fields.length).toBeGreaterThan(0);
      expect(c.fields.filter((f) => f.startsWith("CONTACT_"))).toEqual([]);
    }
  });

  it("refuses input that is not an address without calling the City", async () => {
    const fake = cityFake();
    const r = await lookupProperty("hello", { fetchImpl: fake.fetchImpl, now: NOW, fresh: true });
    expect(r.parseError).toBe("no-civic-number");
    expect(fake.calls).toHaveLength(0);
  });
});

const parse = (s: string): ParsedAddress => {
  const r = parseAddress(s);
  if (!r.ok) throw new Error(r.reason);
  return r.address;
};
const pt = (id: number, num: string, name: string, type: string | null, dir: string | null, cls = "Land") => ({
  _id: id, ADDRESS_POINT_ID: id, ADDRESS_NUMBER: num, LINEAR_NAME: name, LINEAR_NAME_TYPE: type ?? "None", LINEAR_NAME_DIR: dir ?? "None",
  LINEAR_NAME_FULL: [name, type, dir].filter(Boolean).join(" "), ADDRESS_FULL: `${num} ${[name, type, dir].filter(Boolean).join(" ")}`, ADDRESS_CLASS_DESC: cls,
});
/** A range point as the City stores a complex: ADDRESS_NUMBER "lo-hi" with LO_NUM and HI_NUM set. */
const range = (id: number, lo: number, hi: number, name: string, type: string | null, dir: string | null = null) => ({
  ...pt(id, `${lo}-${hi}`, name, type, dir),
  LO_NUM: lo,
  HI_NUM: hi,
});

describe("resolvePoints: strict where the search is loose", () => {
  const king = [pt(1, "100", "King", "St", "E"), pt(2, "100", "King", "St", "W"), pt(3, "100", "Kingsway", "None", null)];
  it("asks instead of guessing when East and West both exist", () => {
    const r = resolvePoints(king, parse("100 King St"));
    expect(r.status).toBe("ambiguous");
    if (r.status === "ambiguous") expect(r.candidates.map((c) => c.addressFull)).toEqual(["100 King St E", "100 King St W"]);
  });
  it("resolves when the direction is typed", () => {
    const r = resolvePoints(king, parse("100 King Street West"));
    expect(r).toMatchObject({ status: "resolved", points: [{ geoId: "2" }] });
  });
  it("merges every point of one street address (land + structure)", () => {
    const r = resolvePoints([pt(30130512, "2", "St Clair", "Ave", "W"), pt(871395, "2", "St Clair", "Ave", "W", "Structure")], parse("2 St Clair Ave W"));
    expect(r.status).toBe("resolved");
    if (r.status === "resolved") expect(r.points.map((p) => p.geoId).sort()).toEqual(["30130512", "871395"]);
  });
  it("does not accept a different number or a street that merely contains the words", () => {
    expect(resolvePoints([pt(9, "50", "King", "St", "W")], parse("5 King St W")).status).toBe("not_found");
    expect(resolvePoints([pt(9, "5", "Kingsbury", "Cres", null)], parse("5 King")).status).toBe("not_found");
  });
  it("treats 12A and 12 as different addresses", () => {
    expect(resolvePoints([pt(7, "12", "Balsam", "Ave", null)], parse("12A Balsam Ave")).status).toBe("not_found");
    expect(resolvePoints([pt(8, "12A", "Balsam", "Ave", null)], parse("12A Balsam Ave")).status).toBe("resolved");
  });

  it("matches a complex the City stores as one range point (cycle 3: 1-87 Bredonhill Crt)", () => {
    const complex = range(14188765, 1, 87, "Bredonhill", "Crt");
    expect(resolvePoints([complex], parse("1-87 Bredonhill Court"))).toMatchObject({ status: "resolved", points: [{ geoId: "14188765", number: "1-87" }] });
    expect(resolvePoints([range(5, 104, 110, "Queen", "St", "E")], parse("104-110 Queen St E")).status).toBe("resolved");
  });
});

describe("rangesContaining: a number inside a complex is suggested, never resolved", () => {
  const rows = [range(14188765, 1, 87, "Bredonhill", "Crt"), range(5, 104, 110, "Queen", "St", "E"), pt(6, "51", "Bredon", "Ave", null)];
  it("suggests the complex on the same street and side", () => {
    expect(rangesContaining(rows, parse("51 Bredonhill Crt"))).toEqual([{ addressFull: "1-87 Bredonhill Crt", street: "Bredonhill Crt" }]);
    expect(rangesContaining(rows, parse("106 Queen St E")).map((c) => c.addressFull)).toEqual(["104-110 Queen St E"]);
  });
  it("does not suggest across the road, outside the range, or on another street", () => {
    expect(rangesContaining(rows, parse("105 Queen St E"))).toEqual([]);
    expect(rangesContaining(rows, parse("50 Bredonhill Crt"))).toEqual([]);
    expect(rangesContaining(rows, parse("89 Bredonhill Crt"))).toEqual([]);
    expect(rangesContaining(rows, parse("106 Queen St W"))).toEqual([]);
    expect(rangesContaining(rows, parse("51 Bredon Ave"))).toEqual([]);
  });
});

describe("lookupProperty: complexes (cycle 3)", () => {
  // Shape recorded live on 2026-11-29: one Land point "1-87", LO_NUM 1, HI_NUM 87.
  const complex = { ...range(14188765, 1, 87, "Bredonhill", "Crt"), ADDRESS_POINT_ID: 14188765 };
  const permit = { _id: 77, PERMIT_NUM: "24 137483 ALT", REVISION_NUM: "00", PERMIT_TYPE: "Small Residential Projects", WORK: "Interior Alterations", STATUS: "Closed", APPLICATION_DATE: "2024-05-01", STREET_NUM: "1-87", STREET_NAME: "BREDONHILL", STREET_TYPE: "CRT", STREET_DIRECTION: " ", GEO_ID: "14188765" };
  function fake() {
    const calls: { source: string; filters: Record<string, unknown> }[] = [];
    const fetchImpl: FetchLike = async (url) => {
      const u = new URL(url);
      const source = R[u.searchParams.get("resource_id") ?? ""];
      const filters = JSON.parse(u.searchParams.get("filters") ?? "{}");
      calls.push({ source, filters });
      const body = (records: unknown[]) => reply(JSON.stringify({ success: true, result: { records, total: records.length } }));
      if (source === "toronto-address-points") {
        const n = filters.ADDRESS_NUMBER;
        const lo = filters.LO_NUM;
        const hit = n === "1-87" || (Array.isArray(n) && n.includes("1-87")) || (Array.isArray(lo) && lo.includes(1));
        return body(hit ? [complex] : []);
      }
      if (source === "toronto-permits-cleared") {
        const byGeo = Array.isArray(filters.GEO_ID) && filters.GEO_ID.includes("14188765");
        const byStreet = (filters.STREET_NUM as string[] | undefined)?.includes("1-87");
        return body(byGeo || byStreet ? [permit] : []);
      }
      return body([]);
    };
    return { fetchImpl, calls };
  }

  it("resolves the dash form to the complex and does not call it unit 1", async () => {
    const f = fake();
    const r = await lookupProperty("1-87 Bredonhill Court", { fetchImpl: f.fetchImpl, now: NOW, fresh: true });
    expect(f.calls[0].filters.ADDRESS_NUMBER).toEqual(["87", "1-87"]);
    expect(r.resolution).toMatchObject({ status: "resolved", points: [{ number: "1-87" }] });
    expect(r.permits.map((p) => p.matchedBy.join())).toEqual(["geo_id,street_address"]);
  });

  it("offers the complex for a single number inside it, and keeps the typed address's own (empty) record", async () => {
    const f = fake();
    const r = await lookupProperty("51 Bredonhill Crt", { fetchImpl: f.fetchImpl, now: NOW, fresh: true });
    expect(r.resolution).toEqual({ status: "not_found", within: [{ addressFull: "1-87 Bredonhill Crt", street: "Bredonhill Crt" }] });
    expect(r.permits).toEqual([]);
    // One extra call, counted on the address-points source, which stays ok and complete.
    const pts = r.sources.find((s) => s.id === "toronto-address-points")!;
    expect(pts).toMatchObject({ ok: true, truncated: false, calls: 2 });
    // It asks for ranges that START at or below the number (attempt 2), not the whole street.
    const scan = f.calls.filter((c) => c.source === "toronto-address-points")[1];
    expect(scan.filters.LO_NUM).toEqual(rangeStarts(51));
    expect(scan.filters.ADDRESS_NUMBER).toBeUndefined();
  });

  it("looks no more than RANGE_WINDOW numbers below a number for where a complex starts", () => {
    expect(rangeStarts(51)).toEqual(Array.from({ length: 51 }, (_, i) => i + 1));
    const far = rangeStarts(5651);
    expect([far[0], far.at(-1), far.length]).toEqual([5651 - RANGE_WINDOW, 5651, RANGE_WINDOW + 1]);
  });

  it("skips the complex check for 12A or a typed range (they cannot sit inside one)", async () => {
    const f = fake();
    await lookupProperty("12A Bredonhill Crt", { fetchImpl: f.fetchImpl, now: NOW, fresh: true });
    expect(f.calls.filter((c) => c.source === "toronto-address-points")).toHaveLength(1);
  });

  it("does not scan the street when the address resolved", async () => {
    const f = fake();
    await lookupProperty("1-87 Bredonhill Crt", { fetchImpl: f.fetchImpl, now: NOW, fresh: true });
    expect(f.calls.filter((c) => c.source === "toronto-address-points")).toHaveLength(1);
  });
});
