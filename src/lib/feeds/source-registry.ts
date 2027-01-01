/**
 * One list of every data source PMRFP knows about, built from the lists the
 * importers already use. It holds no facts of its own, so it can't drift from
 * them: tender feeds (lib/tenders/sources + ./tender-feeds), award history,
 * open data and permits, major projects, council agendas and the project
 * intelligence sources.
 *
 * Written to docs/authority/source-registry.json by
 * `UPDATE_SOURCE_REGISTRY=1 npx vitest run test/unit/source-registry.test.ts`;
 * the same test fails when that file is out of date.
 *
 * Server and test use only (it imports the collectors). Pages use ./tender-feeds.
 */
import { AGENDA_FEED, AGENDA_JOB } from "@/lib/agendas/run";
import { HISTORY_SOURCES } from "@/lib/contract-history/registry";
import { isUsState } from "@/lib/geo";
import { ALL_SOURCES } from "@/lib/major-projects/registry";
import { ARCGIS_CITIES } from "@/lib/open-data/arcgis-permits";
import { SOCRATA_CITIES } from "@/lib/open-data/socrata-permits";
import { OPEN_DATA_SOURCES } from "@/lib/open-data/sources";
import { LIVE_SOURCES, SOURCE_REGISTRY as INTEL_SOURCES } from "@/lib/project-intel/sources/registry";
import { PUBLIC_TENDER_SOURCES } from "@/lib/tenders/sources";
import { IMPORT_JOBS } from "./schedule";
import { TENDER_FEEDS } from "./tender-feeds";

export interface RegisteredSource {
  /** Unique: "<kind>/<key>". */
  id: string;
  kind: "tender" | "award-history" | "open-data" | "major-projects" | "council-agendas" | "project-intel";
  /** The feed_health key, where the job records one. */
  key: string;
  label: string;
  country: "CA" | "US";
  /** One province or state; null for a whole country, or when the source's own list does not record it. */
  province: string | null;
  /** The credit shown with the data, or where to find it. */
  credit: string;
  /** true = licence text read; false = a person still has to confirm it; null = not tracked in that source's list. */
  licenceChecked: boolean | null;
  approval: string;
  /** on = read on schedule; upload / local = a person supplies the file; off = never read. */
  state: "on" | "upload" | "local" | "off";
  job: string | null;
  cadence: string | null;
  /** Can its records appear on a page a signed-out visitor can open? */
  public: boolean;
  note?: string;
}

const cadence = (job: string | null) => (job ? IMPORT_JOBS[job] ?? null : null);

function tenderSources(): RegisteredSource[] {
  const labels = new Map(PUBLIC_TENDER_SOURCES.map((s) => [s.key, s]));
  return TENDER_FEEDS.map((f) => {
    const label = labels.get(f.key);
    return {
      id: `tender/${f.key}`, kind: "tender", key: f.key,
      label: label?.badge ?? f.key, country: f.country, province: f.province,
      credit: label?.attribution ?? "", licenceChecked: f.approval === "open-licence" ? true : null, approval: f.approval,
      state: f.state, job: f.job, cadence: cadence(f.job), public: f.state !== "off",
      ...(f.note ? { note: f.note } : {}),
    };
  });
}

function historySources(): RegisteredSource[] {
  const openData = new Map(OPEN_DATA_SOURCES.map((s) => [s.key, s]));
  return HISTORY_SOURCES.map((s) => {
    const job = s.mode === "cron" && s.group ? `award-history/${s.group}` : null;
    const open = openData.get(s.key);
    return {
      id: `award-history/${s.key}`, kind: "award-history", key: s.key, label: s.label, country: s.country, province: null,
      credit: s.attribution, licenceChecked: open ? open.licenceChecked : null, approval: s.licence,
      state: s.mode === "cron" ? "on" : s.mode, job, cadence: cadence(job), public: true,
      ...(open?.note ? { note: open.note } : {}),
    };
  });
}

/** The permit cities name their province or state; the other open-data sources are Canadian. */
const CITIES = new Map([...ARCGIS_CITIES, ...SOCRATA_CITIES].map((c) => [c.source, c]));

function openDataSources(): RegisteredSource[] {
  const history = new Set(HISTORY_SOURCES.map((s) => s.key));
  const listed = OPEN_DATA_SOURCES.filter((s) => !history.has(s.key)).map((s): RegisteredSource => {
    const city = CITIES.get(s.key);
    const job = s.how === "cron" && s.group ? `open-data/${s.group}` : null;
    return {
      id: `open-data/${s.key}`, kind: "open-data", key: s.key, label: s.label,
      country: isUsState(city?.province) ? "US" : "CA", province: city?.province ?? null,
      credit: s.attribution, licenceChecked: s.licenceChecked, approval: s.licence,
      state: s.how === "cron" ? "on" : "local", job, cadence: cadence(job), public: true,
      ...(s.note ? { note: s.note } : {}),
    };
  });
  // Built but switched off: kept in the list so nobody rediscovers them as new.
  const off = [...CITIES.values()].filter((c) => !c.enabled).map((c): RegisteredSource => ({
    id: `open-data/${c.source}`, kind: "open-data", key: c.source, label: `${c.city}: building permits (${c.province})`,
    country: isUsState(c.province) ? "US" : "CA", province: c.province, credit: c.attribution,
    licenceChecked: c.licenceChecked, approval: c.licence, state: "off", job: null, cadence: null, public: false,
  }));
  return [...listed, ...off];
}

function majorProjectSources(): RegisteredSource[] {
  return ALL_SOURCES.map((s) => {
    const job = (s.group ?? "core") === "core" ? "major-projects" : `major-projects/${s.group}`;
    return {
      id: `major-projects/${s.key}`, kind: "major-projects", key: s.key, label: s.label, country: "CA", province: null,
      credit: "Stored with each record (major_projects.license) and shown on its page.",
      licenceChecked: null, approval: "open-licence", state: "on", job, cadence: cadence(job), public: true,
    };
  });
}

/** Collected and looked-up sources, plus the ones ruled out. Ideas nobody has researched ("proposed") stay in their own catalogue. */
function intelSources(): RegisteredSource[] {
  const live = new Set(LIVE_SOURCES.map((s) => s.id));
  return INTEL_SOURCES.filter((s) => s.status !== "proposed").map((s) => {
    const collected = s.status === "integrated" && !s.catalogueId;
    const used = collected || live.has(s.id);
    const note = s.note ?? (used ? "Its pages are kept out of Google." : undefined);
    return {
      id: `project-intel/${s.id}`, kind: "project-intel", key: s.id, label: s.name, country: s.country, province: null,
      credit: s.licence.attribution ?? s.licence.name, licenceChecked: null, approval: s.status,
      state: used ? "on" : s.status === "manual" ? "upload" : "off",
      job: collected ? "project-intel" : null,
      cadence: collected ? "twice daily" : live.has(s.id) ? "looked up on request" : null,
      public: used,
      ...(note ? { note } : {}),
    };
  });
}

export function sourceRegistry(): RegisteredSource[] {
  return [
    ...tenderSources(),
    ...historySources(),
    ...openDataSources(),
    ...majorProjectSources(),
    {
      id: `council-agendas/${AGENDA_FEED}`, kind: "council-agendas", key: AGENDA_FEED, label: "Council agenda items (eScribe portals)",
      country: "CA", province: null, credit: "Each item links to the municipality's own agenda.", licenceChecked: null,
      approval: "public-notice", state: "on", job: AGENDA_JOB, cadence: cadence(AGENDA_JOB), public: true,
    },
    ...intelSources(),
  ];
}
