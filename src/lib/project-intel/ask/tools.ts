/**
 * Step 4 of Ask: bounded research. Most of what an answer needs is already in
 * the dossier (records, links, changes, buyer history, comparables, all from
 * PMRFP's own store). The one outside call is the live permit and planning
 * lookup for a street address named in the solicitation, through the same
 * City open-data path the permit-history page uses. At most two addresses,
 * a hard time limit, and the City's own per-lookup call budget.
 *
 * Results at the same address are reported as "at the same address", never
 * as part of the project: an address can host many unrelated jobs.
 */
import { lookupProperty, type LookupOpts } from "@/lib/property-intel/lookup";
import type { PropertyReport } from "@/lib/property-intel/report";
import type { Dossier } from "../dossier";

export interface SiteLookup {
  key: string;
  label: string;
  url?: string;
  quote?: string;
}

export interface SiteRecordsResult {
  summary: string;
  lookups: SiteLookup[];
  externalCalls: number;
  sites: { address: string; ok: boolean; openPermits: number; recentPermits: number; openApplications: number; error?: string }[];
}

export const MAX_SITES = 2;
export const SITE_TIME_LIMIT_MS = 12_000;

const PERMITS_URL = "https://open.toronto.ca/dataset/building-permits-active-permits/";
const APPS_URL = "https://open.toronto.ca/dataset/development-applications/";

function within(day: string | null, from: string): boolean {
  return !!day && day >= from;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | "timeout"> {
  return Promise.race([p, new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), ms))]);
}

/** Pure: what one property report says that matters to a bidder, as evidence. */
export function summarizeSite(address: string, report: PropertyReport, today: string): { lookups: SiteLookup[]; line: string; openPermits: number; recentPermits: number; openApplications: number } {
  const from = `${Number(today.slice(0, 4)) - 3}${today.slice(4)}`;
  const recent = report.projects.filter((p) => p.open || within(p.lastDate, from));
  const openApps = report.applications.filter((a) => a.open);
  const lookups: SiteLookup[] = [];
  for (const p of recent.slice(0, 4)) {
    const lead = p.lead;
    lookups.push({
      key: `L:${lead.evidenceId}`,
      label: `City building permit ${lead.permitNum} at ${lead.filedAddress}${lead.statusNative ? ` (${lead.statusNative})` : ""}`,
      url: PERMITS_URL,
      quote: [lead.work, lead.description].filter(Boolean).join(": ").slice(0, 300) || undefined,
    });
  }
  for (const a of openApps.slice(0, 2)) {
    lookups.push({
      key: `L:${a.evidenceId}`,
      label: `City planning application ${a.applicationNum} (${a.typeLabel}${a.statusNative ? `, ${a.statusNative}` : ""})`,
      url: a.url ?? APPS_URL,
      quote: a.description?.slice(0, 300) ?? undefined,
    });
  }
  const openPermits = recent.filter((p) => p.open).length;
  const parts: string[] = [];
  if (recent.length) parts.push(`${recent.length} permit job${recent.length === 1 ? "" : "s"} open or active in the last three years${openPermits ? ` (${openPermits} still open)` : ""}`);
  if (openApps.length) parts.push(`${openApps.length} open planning application${openApps.length === 1 ? "" : "s"}`);
  const line = parts.length ? `At ${address}: ${parts.join("; ")}.` : `At ${address}: no permit activity in the last three years and no open planning applications in the City's data.`;
  return { lookups, line, openPermits, recentPermits: recent.length, openApplications: openApps.length };
}

export async function siteRecords(d: Dossier, opts: { lookup?: typeof lookupProperty; lookupOpts?: LookupOpts; timeLimitMs?: number } = {}): Promise<SiteRecordsResult> {
  const lookup = opts.lookup ?? lookupProperty;
  const addresses = [...new Set(d.facts.sites.map((s) => s.value.address).filter(Boolean))].slice(0, MAX_SITES);
  const out: SiteRecordsResult = { summary: "", lookups: [], externalCalls: 0, sites: [] };
  const lines: string[] = [];
  const results = await Promise.all(addresses.map(async (address) => {
    try {
      const r = await withTimeout(lookup(address, opts.lookupOpts), opts.timeLimitMs ?? SITE_TIME_LIMIT_MS);
      return { address, r };
    } catch (e) {
      return { address, r: e instanceof Error ? e : new Error(String(e)) };
    }
  }));
  for (const { address, r } of results) {
    if (r === "timeout" || r instanceof Error) {
      out.sites.push({ address, ok: false, openPermits: 0, recentPermits: 0, openApplications: 0, error: r === "timeout" ? "timeout" : r.message.slice(0, 200) });
      lines.push(`At ${address}: the City's data did not answer in time, so this address was not checked.`);
      continue;
    }
    out.externalCalls += r.sources.reduce((n, s) => n + s.calls, 0);
    if (r.parseError || r.resolution.status !== "resolved") {
      out.sites.push({ address, ok: false, openPermits: 0, recentPermits: 0, openApplications: 0, error: r.parseError ?? `address ${r.resolution.status}` });
      lines.push(`At ${address}: the address could not be matched to exactly one City address point, so it was not checked.`);
      continue;
    }
    const s = summarizeSite(address, r, d.today);
    out.lookups.push(...s.lookups);
    out.sites.push({ address, ok: r.sources.every((x) => x.ok), openPermits: s.openPermits, recentPermits: s.recentPermits, openApplications: s.openApplications });
    lines.push(s.line);
  }
  out.summary = lines.join(" ");
  return out;
}
