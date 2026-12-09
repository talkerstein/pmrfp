/**
 * OPEN DATA: City of Regina building permits (openregina.ca, CKAN). Open
 * Government Licence – City of Regina: any lawful purpose, with the City's
 * attribution statement (licence page read 2026-12-07).
 *
 * The City posts one Excel file per year ("Building Permit Report"),
 * replaced every week (Thursdays) under a new file name but the same CKAN
 * resource id, so a run downloads each year's file by its resource id:
 * three files of ~250 KB, ten seconds apart (robots.txt: Crawl-Delay 10;
 * /api/ is disallowed and never used, and no web page is read). In January
 * the City starts a new year's file: add its resource id to REGINA_FILES
 * (the run refuses from February if the current year has none).
 *
 * One row per permit contact. Only Contractor rows are read; Property Owner
 * and Historic Owner rows and the Location column are never used. Contractor
 * names often carry a person after a dash ("COMPANY - Person" or "Person -
 * Company Ltd."): only the company half is kept, and the shared business
 * filter then drops anything that still looks like a person.
 */
import { OGL_REGINA } from "./attribution";
import { businessOnly } from "./business-name.mjs";
import { openDataFile, RequestBudget } from "./fetch";
import { foldPermits, permitWindowStart, workType, type PermitBatch, type RawPermit } from "./permits";
import { excelSerialToDate, readXlsxRows } from "./xlsx";

export const REGINA_SOURCE = "permits-lead-regina";
export const REGINA_CITY = "Regina";
export const REGINA_PROVINCE = "Saskatchewan";
export const REGINA_LICENCE = "Open Government Licence – City of Regina";
export const REGINA_ATTRIBUTION = OGL_REGINA;
export const REGINA_DATASET_URL = "https://openregina.ca/dataset/building-permit-report";
const REGINA_DATASET_ID = "c5ffc5b5-7448-4dfa-9962-ca1b6396adb6";
/** robots.txt on openregina.ca: Crawl-Delay 10. */
export const REGINA_DELAY_MS = 10_000;
/** Expected leads (24 months, $5K+, business contractor). */
export const REGINA_ESTIMATED_ROWS = 3_000; // 2,283 kept, dry run on the 2024-2026 files of Dec 7, 2026

export interface ReginaFile {
  year: number;
  resource: string;
}

/** One CKAN resource per year (ids from the dataset page, 2026-12-07). */
export const REGINA_FILES: readonly ReginaFile[] = [
  { year: 2024, resource: "4930f739-daa0-47be-b81b-c388de3af389" },
  { year: 2025, resource: "fe0e6c60-6279-4c3c-959b-90dde186aa34" },
  { year: 2026, resource: "dcea70fc-87dd-4e04-bc34-b3ce6580daac" },
];

export const reginaFileUrl = (f: ReginaFile) => `https://openregina.ca/dataset/${REGINA_DATASET_ID}/resource/${f.resource}/download`;

/** The files covering the 24-month window. From February a year with no file is an error (its id must be added). */
export function reginaFilesFor(today: string): ReginaFile[] {
  const from = Number(permitWindowStart(today).slice(0, 4));
  const to = Number(today.slice(0, 4));
  const out: ReginaFile[] = [];
  for (let y = from; y <= to; y++) {
    const f = REGINA_FILES.find((x) => x.year === y);
    if (f) out.push(f);
    else if (y < to || today.slice(5, 7) !== "01") {
      throw new Error(`Regina: no file for ${y}. Add its resource id from ${REGINA_DATASET_URL} to REGINA_FILES.`);
    }
  }
  return out;
}

/** The company half of a contractor name with a person after (or before) a dash. */
export function reginaContractor(name: string): string | null {
  const s = name.trim();
  if (!s) return null;
  const parts = s.split(/\s+[-–]\s+/).map((p) => p.trim()).filter(Boolean);
  return parts.find((p) => businessOnly(p)) ?? s;
}

const col = (head: string[], re: RegExp) => head.findIndex((h) => re.test(h.trim()));

export interface ReginaBatch extends PermitBatch {
  /** Permits with no Contractor row (homeowner permits). */
  noContractor: number;
}

/** A year's sheet (header + one row per contact) to raw permits, one per permit number. */
export function reginaRaws(rows: string[][]): { raws: RawPermit[]; noContractor: number } {
  const h = rows.findIndex((r) => r.some((c) => /^permit number$/i.test(c.trim())));
  if (h < 0) throw new Error('Regina: no "Permit Number" header');
  const head = rows[h];
  const at = {
    id: col(head, /^permit number$/i),
    issued: col(head, /^date issued$/i),
    value: col(head, /cost of construction/i),
    contact: col(head, /^contact type description$/i),
    name: col(head, /^name$/i),
    type: col(head, /^permit application type$/i),
    use: col(head, /^building use$/i),
  };
  if (at.value < 0) throw new Error('Regina: no "cost of construction" column');
  for (const [k, i] of Object.entries(at)) if (i < 0) throw new Error(`Regina: no ${k} column`);
  const permits = new Map<string, { row: string[]; contractor: string | null }>();
  for (const r of rows.slice(h + 1)) {
    const id = r[at.id]?.trim();
    if (!id) continue;
    const p = permits.get(id) ?? permits.set(id, { row: r, contractor: null }).get(id)!;
    if (p.contractor === null && r[at.contact]?.trim().toLowerCase() === "contractor") {
      const name = reginaContractor(r[at.name] ?? "");
      if (name) [p.row, p.contractor] = [r, name];
    }
  }
  const raws: RawPermit[] = [];
  let noContractor = 0;
  for (const [id, { row, contractor }] of permits) {
    if (!contractor) {
      noContractor++;
      continue;
    }
    const issued = row[at.issued]?.trim() ?? "";
    raws.push({
      source: REGINA_SOURCE,
      id,
      city: REGINA_CITY,
      province: REGINA_PROVINCE,
      issued: /^\d+(\.\d+)?$/.test(issued) ? excelSerialToDate(Number(issued)) : issued,
      value: row[at.value],
      contractor,
      workType: workType(row[at.type], row[at.use]),
    });
  }
  return { raws, noContractor };
}

/** One sheet to leads ($5K+, 24 months, issued, business contractor). */
export function reginaBatch(rows: string[][], today: string): ReginaBatch {
  const { raws, noContractor } = reginaRaws(rows);
  return { ...foldPermits(raws, today), noContractor };
}

export interface ReginaRun extends ReginaBatch {
  files: number[];
  requests: number;
}

/** Download the window's files (oldest first, each year's own header) and fold them; a permit in two files counts once. */
export async function collectRegina(today: string, o: { delayMs?: number } = {}): Promise<ReginaRun> {
  const files = reginaFilesFor(today);
  const budget = new RequestBudget(files.length);
  const raws: RawPermit[] = [];
  let noContractor = 0;
  for (const f of files) {
    const r = reginaRaws(readXlsxRows(await openDataFile(reginaFileUrl(f), budget, { delayMs: o.delayMs ?? REGINA_DELAY_MS })));
    raws.push(...r.raws);
    noContractor += r.noContractor;
  }
  return { ...foldPermits(raws, today), noContractor, files: files.map((f) => f.year), requests: budget.used };
}
