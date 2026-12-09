/**
 * CKAN datastore adapter: one adapter for every publisher on CKAN (Toronto
 * today; Ottawa, Calgary-style portals and open.canada.ca resources later),
 * configured per source by its endpoint.
 */
import { SourceHttpError, fetchJson, type FetchJsonOptions } from "./http";
import { sha256 } from "../util";

export interface CkanEndpoint {
  actionBase: string;
  resourceId: string;
}

/** "https://host/api/3/action/datastore_search?resource_id=…" -> base + resource id. */
export function parseCkanEndpoint(endpoint: string): CkanEndpoint {
  const url = new URL(endpoint);
  const resourceId = url.searchParams.get("resource_id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(resourceId) || !url.pathname.endsWith("/datastore_search")) {
    throw new Error(`not a CKAN datastore_search endpoint: ${endpoint}`);
  }
  return { actionBase: `${url.origin}${url.pathname.replace(/\/datastore_search$/, "")}`, resourceId };
}

function envelope(json: unknown): Record<string, unknown> {
  const o = json as { success?: unknown; result?: unknown };
  if (!o || o.success !== true || !o.result || typeof o.result !== "object") {
    throw new SourceHttpError(200, "CKAN response did not have success=true and a result", false);
  }
  return o.result as Record<string, unknown>;
}

export interface ResourceVersion {
  /** Changes whenever the publisher reloads the resource. */
  version: string;
  modified: string | null;
}

export async function ckanResourceVersion(ep: CkanEndpoint, opts: FetchJsonOptions): Promise<ResourceVersion> {
  const res = await fetchJson(`${ep.actionBase}/resource_show?id=${encodeURIComponent(ep.resourceId)}`, opts);
  if (res.status !== "ok") throw new SourceHttpError(304, "resource_show returned 304 without validators", true);
  const r = envelope(res.json);
  const modified = [r.last_modified, r.metadata_modified].find((v): v is string => typeof v === "string" && v.length >= 10) ?? null;
  if (!modified) throw new SourceHttpError(200, "resource_show gave no last_modified or metadata_modified", false);
  return { version: modified, modified };
}

export interface CkanPage {
  records: Record<string, unknown>[];
  columns: string[];
  total: number;
}

export async function ckanPage(ep: CkanEndpoint, offset: number, limit: number, opts: FetchJsonOptions): Promise<CkanPage> {
  const url = `${ep.actionBase}/datastore_search?resource_id=${encodeURIComponent(ep.resourceId)}&limit=${limit}&offset=${offset}&sort=_id`;
  const res = await fetchJson(url, opts);
  if (res.status !== "ok") throw new SourceHttpError(304, "datastore_search returned 304", true);
  const r = envelope(res.json);
  if (!Array.isArray(r.records) || !Array.isArray(r.fields)) {
    throw new SourceHttpError(200, "datastore_search result had no records/fields arrays", false);
  }
  const columns = (r.fields as { id?: unknown }[]).map((f) => String(f?.id ?? ""));
  return {
    records: r.records.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x)),
    columns,
    total: typeof r.total === "number" ? r.total : Number(r.total ?? 0),
  };
}

export interface SchemaCheck {
  hash: string;
  missing: string[];
  added: string[];
}

/** Compare published columns with the registry's expected list. */
export function checkSchema(columns: string[], expected: string[] = []): SchemaCheck {
  const have = new Set(columns);
  const want = new Set(expected);
  return {
    hash: sha256([...columns].sort().join("\u0001")),
    missing: expected.filter((c) => !have.has(c)),
    added: columns.filter((c) => !want.has(c)),
  };
}
