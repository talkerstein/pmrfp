/**
 * Shared data access for supplier ads (D1 / node:sqlite, same SQL).
 * Every write is guarded by the live write-authority row, the same rule the
 * rest of the live app follows, and every advertiser read is scoped by an
 * advertiser id that came from the signed-in member's own membership row.
 */
import { randomUUID } from "node:crypto";
import { customerAppAuthority, type D1Binding, type D1Statement } from "@/lib/d1/contracts";
import type { DeliveryCampaign } from "./decision";
import type { AdCountry } from "./geo";

export type Value = string | number | null;
export type Row = Record<string, unknown>;

export const W = customerAppAuthority;
export const newId = () => randomUUID();
export const nowIso = (d = new Date()) => d.toISOString();

/** Milliseconds now (a function, so server components stay lint-pure). */
export const nowMs = () => Date.now();

/** UTC calendar day, offset by whole days from now (pages call this instead of Date.now during render). */
export const dayIso = (offsetDays = 0, now = Date.now()) => new Date(now + offsetDays * 86_400_000).toISOString().slice(0, 10);

export class AdsError extends Error {
  constructor(public readonly code: string, message?: string) {
    super(message ?? code);
  }
}

/** INSERT ... SELECT ... WHERE <authority>: a no-op (0 changes) unless the live app owns writes. */
export function insert(db: D1Binding, table: string, row: Record<string, Value>, tail = "", orIgnore = false): D1Statement {
  const cols = Object.keys(row);
  return db
    .prepare(`INSERT ${orIgnore ? "OR IGNORE " : ""}INTO ${table} (${cols.join(", ")}) SELECT ${cols.map(() => "?").join(", ")} WHERE ${W}${tail ? ` ${tail}` : ""}`)
    .bind(...cols.map((c) => row[c]));
}

export function audit(db: D1Binding, e: { actorType: "system" | "advertiser" | "admin" | "provider"; actorId: string | null; action: string; subjectType: string; subjectId: string; reason?: string | null; details?: unknown }): D1Statement {
  return insert(db, "ad_audit_log", {
    id: newId(), actor_type: e.actorType, actor_id: e.actorId, action: e.action.slice(0, 80), subject_type: e.subjectType, subject_id: e.subjectId,
    reason: e.reason?.slice(0, 500) ?? null, details: JSON.stringify(e.details ?? {}), created_at: nowIso(),
  });
}

export async function all<T = Row>(db: D1Binding, sql: string, ...params: Value[]): Promise<T[]> {
  return (await db.prepare(sql).bind(...params).all<T>()).results ?? [];
}

export async function first<T = Row>(db: D1Binding, sql: string, ...params: Value[]): Promise<T | null> {
  return db.prepare(sql).bind(...params).first<T>();
}

/** Runs statements atomically and fails loudly when the authority guard blocked a required write. */
export async function commit(db: D1Binding, statements: D1Statement[], required: number[] = [0]) {
  const results = await db.batch(statements);
  for (const i of required) if (!results[i]?.meta?.changes) throw new AdsError("write_blocked");
  return results;
}

/* ------------------------------------------------------------------ delivery snapshot */

const parseJson = <T>(s: unknown, fallback: T): T => {
  try {
    return typeof s === "string" ? (JSON.parse(s) as T) : fallback;
  } catch {
    return fallback;
  }
};

let cache: { at: number; value: DeliverySnapshot } | null = null;
const TTL_MS = 30_000;

export interface DeliverySnapshot {
  campaigns: DeliveryCampaign[];
  flags: Map<string, boolean>;
}

export function invalidateDelivery() {
  cache = null;
}

/** Campaigns with an approved ad (delivery-relevant), their branch, paid entitlement and product families. */
export async function loadDelivery(db: D1Binding, now = Date.now()): Promise<DeliverySnapshot> {
  if (cache && now - cache.at < TTL_MS) return cache.value;
  const [rows, families, flags] = await Promise.all([
    all(db, `SELECT c.id, c.advertiser_id, a.display_name, a.status AS adv_status, c.country, c.region_code, c.trade, c.scope, c.inventory_key,
        c.delivery_paused, c.emergency_disabled, c.start_date, c.end_date, c.offer_expires_at, c.targeting_version,
        v.id AS v_id, v.version, v.headline, v.body, v.cta_type, v.cta_label, v.destination_url, v.language, v.review_status,
        ia.id AS v_image, v.image_alt, ia.dominant AS v_dominant, la.id AS v_logo,
        b.id AS b_id, b.name AS b_name, b.region_code AS b_region, b.city AS b_city, b.markets, b.coverage_verified,
        r.id AS r_id, r.status AS r_status, r.paid_through
      FROM ad_campaigns c
      JOIN ad_advertisers a ON a.id = c.advertiser_id
      JOIN ad_creative_versions v ON v.id = c.approved_creative_version_id
      LEFT JOIN ad_creative_assets ia ON ia.id = v.image_asset_id AND ia.advertiser_id = c.advertiser_id AND ia.status = 'ready'
      LEFT JOIN ad_creative_assets la ON la.id = v.logo_asset_id AND la.advertiser_id = c.advertiser_id AND la.status = 'ready'
      LEFT JOIN ad_branches b ON b.id = v.branch_id
      LEFT JOIN ad_reservations r ON r.campaign_id = c.id AND r.status IN ('held','reserved','release_scheduled')
      WHERE c.config_status <> 'archived'`),
    all<{ advertiser_id: string; product_family: string; evidence_status: string }>(db, "SELECT advertiser_id, product_family, evidence_status FROM ad_product_mappings WHERE evidence_status <> 'rejected'"),
    all<{ placement_id: string; enabled: number }>(db, "SELECT placement_id, enabled FROM ad_placement_flags"),
  ]);
  const fam = new Map<string, { family: string; verified: boolean }[]>();
  for (const f of families) {
    const list = fam.get(f.advertiser_id) ?? [];
    list.push({ family: f.product_family, verified: f.evidence_status === "verified" });
    fam.set(f.advertiser_id, list);
  }
  const campaigns: DeliveryCampaign[] = rows.map((r) => ({
    campaignId: String(r.id),
    advertiserId: String(r.advertiser_id),
    advertiserName: String(r.display_name),
    advertiserStatus: r.adv_status === "active" ? "active" : "suspended",
    country: r.country as AdCountry,
    regionCode: String(r.region_code),
    trade: String(r.trade),
    scope: r.scope === "national" ? "national" : "provincial",
    inventoryKey: String(r.inventory_key),
    configStatus: "approved",
    deliveryPaused: Number(r.delivery_paused) === 1,
    emergencyDisabled: Number(r.emergency_disabled) === 1,
    startDate: (r.start_date as string) ?? null,
    endDate: (r.end_date as string) ?? null,
    offerExpiresAt: (r.offer_expires_at as string) ?? null,
    targetingVersion: Number(r.targeting_version ?? 1),
    creative: {
      id: String(r.v_id), version: Number(r.version), headline: String(r.headline), body: String(r.body),
      ctaType: r.cta_type as "materials_quote", ctaLabel: String(r.cta_label), destinationUrl: String(r.destination_url),
      language: r.language as "en", reviewStatus: String(r.review_status),
      imageAssetId: (r.v_image as string) ?? null, imageAlt: (r.image_alt as string) ?? null, imageDominant: (r.v_dominant as string) ?? null, logoAssetId: (r.v_logo as string) ?? null,
    },
    branch: r.b_id
      ? { id: String(r.b_id), name: String(r.b_name), regionCode: String(r.b_region), city: (r.b_city as string) ?? null, markets: parseJson<string[]>(r.markets, []), coverageVerified: Number(r.coverage_verified) === 1 }
      : null,
    productFamilies: fam.get(String(r.advertiser_id)) ?? [],
    reservation: r.r_id ? { id: String(r.r_id), status: r.r_status as "reserved", paidThrough: (r.paid_through as string) ?? null } : null,
  }));
  const value = { campaigns, flags: new Map(flags.map((f) => [f.placement_id, Number(f.enabled) === 1])) };
  cache = { at: now, value };
  return value;
}

/* ------------------------------------------------------------------ decisions, health, events */

export interface DecisionRecord {
  id: string;
  placement: string;
  campaignId: string;
  creativeVersionId: string;
  advertiserId: string;
  inventoryKey: string;
  regionCode: string;
  score: number;
  evidence: string;
  reasonCodes: string[];
  components: unknown;
  algorithmVersion: string;
  taxonomyVersion: string;
  targetingVersion: number;
  preview: boolean;
  environment: string;
  expiresAt: string;
}

export function decisionStatement(db: D1Binding, d: DecisionRecord): D1Statement {
  return insert(db, "ad_decisions", {
    id: d.id, placement: d.placement, campaign_id: d.campaignId, creative_version_id: d.creativeVersionId, advertiser_id: d.advertiserId,
    inventory_key: d.inventoryKey, region_code: d.regionCode, score: d.score, evidence_strength: d.evidence,
    reason_codes: JSON.stringify(d.reasonCodes.slice(0, 20)), components: JSON.stringify(d.components ?? {}),
    algorithm_version: d.algorithmVersion, taxonomy_version: d.taxonomyVersion, targeting_version: d.targetingVersion,
    preview: d.preview ? 1 : 0, environment: d.environment, expires_at: d.expiresAt, created_at: nowIso(),
  }, "", true);
}

export function healthStatement(db: D1Binding, day: string, placement: string, outcome: "served" | "no_fill" | "legacy" | "eligible", reason: string): D1Statement {
  return db
    .prepare(`INSERT INTO ad_delivery_health (day, placement, outcome, reason, n) SELECT ?, ?, ?, ?, 1 WHERE ${W} ON CONFLICT(day, placement, outcome, reason) DO UPDATE SET n = n + 1`)
    .bind(day, placement, outcome, reason.slice(0, 80));
}

export type EventKind = "rendered" | "measurable" | "viewable" | "click_candidate" | "click_valid" | "hidden";
export const FILTER_VERSION = "ivt-2026-12-02.1";

export interface EventRecord {
  decisionId: string;
  kind: EventKind;
  idempotencyKey: string;
  campaignId: string;
  creativeVersionId: string;
  advertiserId: string;
  placement: string;
  regionCode: string;
  valid: boolean;
  filterReason: string | null;
  environment: string;
  clientTime: string | null;
}

/** Returns true when this observation was new (false = a duplicate, counted once already). */
export async function recordEvent(db: D1Binding, e: EventRecord): Promise<boolean> {
  const res = await insert(db, "ad_events", {
    id: newId(), decision_id: e.decisionId, kind: e.kind, idempotency_key: e.idempotencyKey.slice(0, 200), campaign_id: e.campaignId,
    creative_version_id: e.creativeVersionId, advertiser_id: e.advertiserId, placement: e.placement, region_code: e.regionCode,
    valid: e.valid ? 1 : 0, filter_reason: e.filterReason, filter_version: FILTER_VERSION, environment: e.environment,
    client_time: e.clientTime, received_at: nowIso(),
  }, "", true).run();
  return Boolean(res.meta?.changes);
}
