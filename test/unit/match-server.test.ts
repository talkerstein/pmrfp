import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/d1/http-binding", () => ({ vpsAppDatabase: vi.fn() }));
vi.mock("@/lib/d1/staging-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/d1/staging-config")>()),
  isVpsLiveCustomerAuth: () => true,
}));
vi.mock("@/lib/access/access", () => ({ isDemoMode: () => false }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/data/board-snapshot", () => ({ getBoardRows: vi.fn() }));
vi.mock("@/lib/data/taxonomy", () => ({ getTaxonomyRows: vi.fn() }));
vi.mock("@/lib/data/rfps", () => ({ listRfps: vi.fn() }));

import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { getBoardRows } from "@/lib/data/board-snapshot";
import { getTaxonomyRows } from "@/lib/data/taxonomy";
import { listRfps } from "@/lib/data/rfps";
import { loadCompanyMatches, nativeSelections } from "@/lib/alerts/match-server";
import type { SessionContext } from "@/lib/access/access";
import type { BoardRow } from "@/lib/d1/board-contracts";
import type { RfpListItem } from "@/lib/data/types";
import { sqliteD1 } from "./fixtures/sqlite-d1";

const ORG = "org-1";
const OTHER_ORG = "org-2";
const U1 = "user-1";
const SCHEMA = `
  CREATE TABLE _customer_app_authority(id INTEGER PRIMARY KEY,mode TEXT);
  CREATE TABLE users_profile(id TEXT PRIMARY KEY,status TEXT);
  CREATE TABLE organization_members(organization_id TEXT,user_id TEXT);
  CREATE TABLE organization_categories(organization_id TEXT,category_id TEXT);
  CREATE TABLE organization_regions(organization_id TEXT,region_id TEXT);
  INSERT INTO _customer_app_authority VALUES(1,'native-v1');
  INSERT INTO users_profile VALUES('${U1}','active'),('user-2','suspended');
  INSERT INTO organization_members VALUES('${ORG}','${U1}'),('${OTHER_ORG}','user-2');
  INSERT INTO organization_categories VALUES('${ORG}','c-roof'),('${ORG}','c-hvac'),('${OTHER_ORG}','c-roof');
  INSERT INTO organization_regions VALUES('${ORG}','r-on');
`;

const REGIONS = [
  { id: "r-ca", slug: "canada", name: "Canada", parent_id: null, country: "Canada", active: true },
  { id: "r-on", slug: "ontario", name: "Ontario", parent_id: "r-ca", country: "Canada", active: true },
  { id: "r-to", slug: "toronto", name: "Toronto", parent_id: "r-on", country: "Canada", active: true },
  { id: "r-qc", slug: "quebec", name: "Quebec", parent_id: "r-ca", country: "Canada", active: true },
  { id: "r-us", slug: "united-states", name: "United States", parent_id: null, country: "USA", active: true },
  { id: "r-tx", slug: "texas", name: "Texas", parent_id: "r-us", country: "USA", active: true },
];
const TRADES = [
  { id: "c-roof", slug: "roofing", name: "Roofing", active: true },
  { id: "c-hvac", slug: "hvac", name: "HVAC", active: true },
  { id: "c-paint", slug: "painting", name: "Painting", active: true },
];
const row = (slug: string, over: Partial<BoardRow> = {}): BoardRow => ({
  id: slug, slug, title: slug, summary: null, regionId: "r-to", propertyTypeId: null, city: null, province: "Ontario",
  deadline: "2026-12-20", isDemo: false, sourceType: null, gcProjectName: null, awardedRfpId: null, publishedAt: null, createdAt: null,
  categoryIds: ["c-roof"], ...over,
});
const BOARD = [
  row("roof-toronto", { deadline: "2026-12-12" }),
  row("hvac-ontario", { regionId: "r-on", categoryIds: ["c-hvac", "c-paint"], deadline: "2026-12-09" }),
  row("roof-no-region", { regionId: null, deadline: null }),
  row("roof-quebec", { regionId: "r-qc", province: "Quebec" }),
  row("paint-toronto", { categoryIds: ["c-paint"] }),
  row("roof-texas", { regionId: "r-tx", province: "Texas" }),
  row("roof-closed", { deadline: "2026-12-01" }),
  row("roof-sample", { isDemo: true }),
];
const item = (r: BoardRow): RfpListItem => ({
  slug: r.slug, title: r.title, summary: null, categories: [], regionName: null, propertyTypeName: null, city: null,
  province: r.province, deadline: r.deadline, isDemo: r.isDemo, photoUrls: [], status: "open", sourceType: r.sourceType,
});
const session = (orgId: string | null, userId = U1) =>
  ({ userId, organization: orgId ? { id: orgId, slug: "acme" } : null }) as unknown as SessionContext;
const NOW = new Date("2026-12-06T15:00:00Z");

beforeEach(() => {
  vi.mocked(vpsAppDatabase).mockReturnValue(sqliteD1(SCHEMA).db as never);
  vi.mocked(getBoardRows).mockResolvedValue(BOARD);
  vi.mocked(getTaxonomyRows).mockImplementation(async (table) => (table === "regions" ? REGIONS : TRADES) as never);
  vi.mocked(listRfps).mockResolvedValue(BOARD.map(item));
});

describe("the company's saved trades and regions on the live server (D1)", () => {
  it("reads them for an active member of the company", async () => {
    const s = await nativeSelections(ORG, U1);
    expect(s?.categoryIds.sort()).toEqual(["c-hvac", "c-roof"]);
    expect(s?.regionIds).toEqual(["r-on"]);
  });

  it("an empty list is empty, not missing", async () => {
    expect(await nativeSelections(OTHER_ORG, U1)).toBeNull(); // not a member
    expect(await nativeSelections(OTHER_ORG, "user-2")).toBeNull(); // suspended member
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec(`INSERT INTO organization_members VALUES('org-3','${U1}')`);
    vi.mocked(vpsAppDatabase).mockReturnValue(db as never);
    expect(await nativeSelections("org-3", U1)).toEqual({ categoryIds: [], regionIds: [] });
  });

  it("reads nothing unless this app is in charge of the data", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec("DELETE FROM _customer_app_authority");
    vi.mocked(vpsAppDatabase).mockReturnValue(db as never);
    expect(await nativeSelections(ORG, U1)).toBeNull();
  });
});

describe("loadCompanyMatches on the live server", () => {
  it("returns every open matching tender in the country, soonest first, with why", async () => {
    const r = await loadCompanyMatches(session(ORG), "CA", NOW);
    expect(r.state).toBe("ready");
    if (r.state !== "ready") return;
    expect(r.country).toBe("CA");
    expect(r.matches.map((m) => m.item.slug)).toEqual(["hvac-ontario", "roof-toronto", "roof-no-region"]);
    expect(r.matches[0]).toMatchObject({ trades: ["HVAC"], region: "Ontario" });
    expect(r.matches[1]).toMatchObject({ trades: ["Roofing"], region: "Ontario" });
    expect(r.matches[2]).toMatchObject({ trades: ["Roofing"], region: null });
  });

  it("drops a tender when its closing day ends where the job is, as the board does", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec(`INSERT INTO organization_regions VALUES('${ORG}','r-bc')`);
    vi.mocked(vpsAppDatabase).mockReturnValue(db as never);
    const regions = [...REGIONS.map((r) => ({ ...r, province: r.id === "r-ca" || r.id === "r-us" ? null : r.name })), { id: "r-bc", slug: "british-columbia", name: "British Columbia", parent_id: "r-ca", country: "Canada", active: true, province: "British Columbia" }];
    vi.mocked(getTaxonomyRows).mockImplementation(async (table) => (table === "regions" ? regions : TRADES) as never);
    const day = { deadline: "2026-12-31" };
    const board = [row("ontario", day), row("bc", { ...day, regionId: "r-bc", province: "British Columbia" }), row("bc-region-only", { ...day, regionId: "r-bc", province: null })];
    vi.mocked(getBoardRows).mockResolvedValue(board);
    vi.mocked(listRfps).mockResolvedValue(board.map(item));
    const at = async (iso: string) => {
      const r = await loadCompanyMatches(session(ORG), "CA", new Date(iso));
      return r.state === "ready" ? r.matches.map((m) => m.item.slug).sort() : r.state;
    };
    expect(await at("2027-01-01T04:30:00Z")).toEqual(["bc", "bc-region-only", "ontario"]); // 11:30 pm in Toronto
    expect(await at("2027-01-01T05:30:00Z")).toEqual(["bc"]); // 9:30 pm in Vancouver; no province named goes by Toronto
    expect(await at("2027-01-01T08:30:00Z")).toEqual([]);
  });

  it("never mixes in the other country", async () => {
    const r = await loadCompanyMatches(session(ORG), "US", NOW);
    expect(r).toMatchObject({ state: "ready", country: "US", matches: [] });
  });

  it("asks for trades or regions when either is missing, instead of counting 0", async () => {
    const { sqlite, db } = sqliteD1(SCHEMA);
    sqlite.exec(`INSERT INTO organization_members VALUES('org-3','${U1}'); INSERT INTO organization_categories VALUES('org-3','c-roof')`);
    vi.mocked(vpsAppDatabase).mockReturnValue(db as never);
    expect(await loadCompanyMatches(session("org-3"), "CA", NOW)).toEqual({ state: "needs_profile", missing: { trades: false, regions: true } });
  });

  it("says unavailable (shown as nothing) when it can't read, and never throws", async () => {
    expect(await loadCompanyMatches(session(null), "CA", NOW)).toEqual({ state: "unavailable" });
    expect(await loadCompanyMatches(session(OTHER_ORG), "CA", NOW)).toEqual({ state: "unavailable" });
    vi.mocked(getBoardRows).mockRejectedValueOnce(new Error("board down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await loadCompanyMatches(session(ORG), "CA", NOW)).toEqual({ state: "unavailable" });
    warn.mockRestore();
  });
});
