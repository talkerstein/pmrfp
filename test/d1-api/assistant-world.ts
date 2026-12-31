/**
 * A small PMRFP for the plugin's tests: the live database's own tables, both
 * of them, in memory, with a handful of made-up members. The tests run the
 * real SQL and the real routes against it.
 */
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { BoardRow } from "@/lib/d1/board-contracts";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import type { TaxonomyRow } from "@/lib/d1/taxonomy-contracts";
import type { RfpListItem } from "@/lib/data/types";

export const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Members. `PRO` has our own company's address, so the pilot is open to them and to nobody else here. */
export const PRO = id(1), RIVAL = id(2), FREE = id(3), TRIAL = id(4), ENDED = id(5), SUPPLIER = id(6), MANAGER = id(7), TWO = id(8), GOOGLE = id(9);
export const orgOf = (user: string) => id(Number(user.slice(-3)) + 100);
const ONTARIO = id(901), TORONTO = id(902), ROOFING = id(903);
export const TEXAS = id(904);

type Value = string | number | null;
/** Between the statements of one batch, in what `before` is told. */
export const NEXT = "\n-- next --\n";

/** What the door of the live database refuses before it reads anything (workers/d1-api/vps-d1-transport.ts). A plain ";" in a statement is enough. */
const refused = (sql: string, params: readonly unknown[]) =>
  sql.length > 48_000 || sql.includes(";") || !/^\s*(?:SELECT|INSERT|UPDATE|DELETE|WITH)\b/i.test(sql) || params.length > 100 ||
  !params.every((v) => v === null || typeof v === "string" || (typeof v === "number" && Number.isFinite(v)));

/**
 * The same four ways to ask as the live database, and the same statements
 * refused. `before` runs at the start of each trip, with its SQL: to count
 * trips, to fail one, or to let something else happen first. A batch is all
 * or nothing and nothing gets in between, like on the live one.
 */
export function binding(sqlite: DatabaseSync, before?: (sql: string) => void | Promise<void>): D1Binding {
  interface Asked extends D1Statement { sql: string; now: () => { success: true; results: Record<string, unknown>[]; meta: { changes: number } } }
  const prepare = (sql: string, params: Value[] = []): Asked => {
    const now = () => {
      if (refused(sql, params)) throw new Error(`The live database refuses this statement: ${sql}`);
      const results = sqlite.prepare(sql).all(...params);
      return { success: true as const, results, meta: { changes: Number(sqlite.prepare("SELECT changes() AS n").get()?.n) } };
    };
    const trip = async () => { await before?.(sql); return now(); };
    return {
      sql, now,
      bind: (...values) => prepare(sql, values),
      first: async <T>() => ((await trip()).results[0] ?? null) as T | null,
      all: async <T>() => (await trip()) as { success: true; results: T[]; meta: { changes: number } },
      run: trip,
    };
  };
  return {
    prepare,
    async batch<T>(statements: D1Statement[]) {
      const asked = statements as Asked[];
      await before?.(asked.map((s) => s.sql).join(NEXT));
      sqlite.exec("BEGIN");
      try {
        const out = asked.map((s) => s.now());
        sqlite.exec("COMMIT");
        return out as unknown as { success: true; results: T[]; meta: { changes: number } }[];
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

/** A day in Toronto, "2026-12-24", counted on the calendar: also in the week the clocks change. */
export const daysFromNow = (n: number) =>
  new Date(Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date())) + n * 86_400_000).toISOString().slice(0, 10);

export interface World {
  app: DatabaseSync;
  auth: DatabaseSync;
  /** What the public board's shared copy has. */
  board: Map<string, RfpListItem>;
  run: (sql: string, ...params: Value[]) => void;
  plan: (user: string, tier: string | null, status?: string) => void;
  trial: (user: string, endsInDays: number) => void;
  /** A job, on the public board when it is published. */
  job: (n: number, slug: string, over?: Record<string, Value>) => void;
  save: (user: string, n: number) => void;
}

export function newWorld(): World {
  const app = new DatabaseSync(":memory:");
  const auth = new DatabaseSync(":memory:");
  app.exec("PRAGMA foreign_keys=ON");
  app.exec(readFileSync("d1/production-staging-copy-2026-11-05.sql", "utf8"));
  app.exec(readFileSync("deploy/vps/customer-app-authority.sql", "utf8"));
  app.exec("INSERT INTO _customer_app_authority VALUES(1,'native-v1')");
  auth.exec(readFileSync("workers/auth-preview/schema.sql", "utf8").split("-- Explicit sandbox marker")[0]);
  auth.exec(readFileSync("deploy/vps/customer-auth-authority.sql", "utf8"));
  auth.exec("INSERT INTO _auth_native_authority VALUES(1,'native-v1')");

  const run = (sql: string, ...params: Value[]) => void app.prepare(sql).run(...params);
  run("INSERT INTO regions(id,name,slug,country,province) VALUES(?,'Ontario','ontario','Canada','Ontario')", ONTARIO);
  run("INSERT INTO regions(id,name,slug,country,province,parent_id) VALUES(?,'Toronto','toronto','Canada','Ontario',?)", TORONTO, ONTARIO);
  run("INSERT INTO regions(id,name,slug,country,province) VALUES(?,'Texas','texas','United States','Texas')", TEXAS);
  run("INSERT INTO trade_categories(id,name,slug) VALUES(?,'Roofing','roofing')", ROOFING);
  const member = (user: string, name: string, slug: string, type = "trade_company", role = "trade", password = true) => {
    const at = "2026-11-01T10:00:00.000Z";
    auth.prepare("INSERT INTO user(id,name,email,emailVerified,createdAt,updatedAt,banned) VALUES(?,?,?,1,?,?,0)").run(user, name, `${slug}@example.test`, at, at);
    auth.prepare("INSERT INTO account(id,accountId,providerId,userId,password,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?)")
      .run(`a-${user}`, user, password ? "credential" : "google", user, password ? "hash" : null, at, at);
    run("INSERT INTO _auth_users(id) VALUES(?)", user);
    run("INSERT INTO users_profile(id,email,primary_role,full_name,onboarding_completed) VALUES(?,?,?,?,1)", user, `${slug}@example.test`, role, name);
    const org = orgOf(user);
    run("INSERT INTO organizations(id,name,slug,organization_type,province,country) VALUES(?,?,?,?,'Ontario','Canada')", org, name, slug, type);
    run("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES(?,?,?,'owner')", `m-${user}`, org, user);
    run("INSERT INTO organization_categories(id,organization_id,category_id) VALUES(?,?,?)", `c-${user}`, org, ROOFING);
    run("INSERT INTO organization_regions(id,organization_id,region_id) VALUES(?,?,?)", `r-${user}`, org, TORONTO);
  };
  member(PRO, "Fixture Roofing", "talkerstein-consulting-f3196592");
  member(RIVAL, "Rival Roofing", "rival-roofing");
  member(FREE, "Free Roofing", "free-roofing");
  member(TRIAL, "Trial Roofing", "trial-roofing");
  member(ENDED, "Ended Roofing", "ended-roofing");
  member(SUPPLIER, "Shingle Supply", "shingle-supply", "supplier", "supplier");
  member(MANAGER, "Maple Property Management", "maple-pm", "property_manager", "property_manager");
  member(TWO, "First Company", "first-company");
  run("INSERT INTO organization_members(id,organization_id,user_id,role) VALUES('m-second',?,?,'member')", orgOf(FREE), TWO);
  member(GOOGLE, "Google Roofing", "google-roofing", "trade_company", "trade", false);

  const plan: World["plan"] = (user, tier, status = "active") => {
    run("DELETE FROM subscriptions WHERE organization_id=?", orgOf(user));
    if (tier) run("INSERT INTO subscriptions(id,organization_id,status,tier) VALUES(?,?,?,?)", `s-${user}`, orgOf(user), status, tier);
  };
  const trial: World["trial"] = (user, endsInDays) => {
    run("DELETE FROM trade_trials WHERE organization_id=?", orgOf(user));
    const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
    run("INSERT INTO trade_trials(organization_id,started_at,ends_at,source) VALUES(?,?,?,'bid_room')", orgOf(user), at(-20), at(endsInDays));
  };
  plan(PRO, "pro");
  plan(RIVAL, "featured");
  plan(TWO, "pro");
  plan(GOOGLE, "pro");
  trial(TRIAL, 5);
  trial(ENDED, -1);

  const board = new Map<string, RfpListItem>();
  const job: World["job"] = (n, slug, over = {}) => {
    const row: Record<string, Value> = {
      id: id(n), slug, title: `Title of ${slug}`, summary: `Public tender from City of Toronto. Work on ${slug}.`, status: "published", source_type: "public_source",
      city: "Toronto", province: "Ontario", region_id: TORONTO, deadline: daysFromNow(20), keep_alive_token: `keep-${n}`, ...over,
    };
    run(`INSERT INTO rfp_posts(${Object.keys(row).join(",")}) VALUES(${Object.keys(row).map(() => "?").join(",")})`, ...Object.values(row));
    run("INSERT INTO rfp_categories(id,rfp_id,category_id) VALUES(?,?,?)", `rc-${n}`, row.id, ROOFING);
    if (row.status === "published") {
      board.set(slug, {
        slug, title: String(row.title), summary: row.summary as string | null, categories: ["Roofing"], regionName: row.region_id === TEXAS ? "Texas" : "Toronto", propertyTypeName: null,
        city: row.city as string, province: row.province as string, deadline: row.deadline as string | null, isDemo: false, photoUrls: [], status: "open", sourceType: String(row.source_type),
      });
    }
  };
  const save: World["save"] = (user, n) => run("INSERT INTO saved_rfps(id,user_id,organization_id,rfp_id) VALUES(?,?,?,?)", `sv-${user}-${n}`, user, orgOf(user), id(n));
  return { app, auth, board, run, plan, trial, job, save };
}

/** The same board as the rows the company matches are made from. */
export const boardRows = (w: World): BoardRow[] =>
  [...w.board.values()].map((r, n) => ({
    id: id(5000 + n), slug: r.slug, title: r.title, summary: r.summary, regionId: r.regionName === "Texas" ? TEXAS : TORONTO, propertyTypeId: null, city: r.city, province: r.province, deadline: r.deadline,
    isDemo: false, sourceType: r.sourceType ?? null, gcProjectName: null, awardedRfpId: null, publishedAt: null, createdAt: null, categoryIds: [ROOFING],
  }));
export const taxonomy = (table: string): TaxonomyRow[] =>
  table === "regions"
    ? [
        { id: ONTARIO, slug: "ontario", name: "Ontario", active: true, province: "Ontario", country: "Canada", parent_id: null },
        { id: TORONTO, slug: "toronto", name: "Toronto", active: true, province: "Ontario", country: "Canada", parent_id: ONTARIO },
        { id: TEXAS, slug: "texas", name: "Texas", active: true, province: "Texas", country: "United States", parent_id: null },
      ]
    : table === "trade_categories" ? [{ id: ROOFING, slug: "roofing", name: "Roofing", active: true }] : [];

/** What an app brings to Connect, and what it keeps to itself until it collects its keys. */
export const CLAUDE = { client: "https://claude.ai/oauth/mcp-oauth-client-metadata", returnTo: "https://claude.ai/api/mcp/auth_callback" };
export const CHATGPT = { client: "https://chatgpt.com/oauth/client.json", returnTo: "https://chatgpt.com/connector_platform_oauth_redirect" };
export const CLAUDE_CODE = { client: "https://claude.ai/oauth/claude-code-client-metadata", returnTo: "http://localhost:53123/callback" };

export function proof() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}
