#!/usr/bin/env node
/**
 * Build the project-intelligence test fixtures from real City of Toronto
 * open-data downloads (Toronto Bids Solicitations f676f46c…, Toronto Bids
 * Awarded Contracts e211f003…; Open Government Licence – Toronto).
 *
 *   node scripts/project-intel/build-fixtures.mjs <dir-with-sol_all.json-and-aw_*.json> [asOf=2026-12-02]
 *
 * Keeps: every solicitation open on or after asOf-14 days, every solicitation
 * that also has an award row, documents those rows name ("Doc4906085019"),
 * two duplicate-document groups, and construction-type award history from
 * 2021 on for the divisions in the selection (capped). Buyer name, email and
 * phone are replaced with placeholders: the pipeline drops them anyway, and
 * City staff contact details do not belong in the repository.
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2];
const asOf = process.argv[3] ?? "2026-12-02";
if (!dir) {
  console.error("usage: build-fixtures.mjs <download-dir> [asOf]");
  process.exit(2);
}
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8")).result;
const sol = read("sol_all.json");
const awardFiles = readdirSync(dir).filter((f) => /^aw_\d+\.json$/.test(f)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
const awardResults = awardFiles.map(read);
const awards = awardResults.flatMap((r) => r.records);
const awardFields = awardResults[0].fields;

const scrub = (r) => ({ ...r, "Buyer Name": "Buyer Placeholder", "Buyer Email": "buyer@example.test", "Buyer Phone Number": "0000000000" });
const day = (s) => (s ?? "").slice(0, 10);
const back = new Date(Date.parse(`${asOf}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10);

const awardDocs = new Set(awards.map((a) => a["Document Number"]));
const pickSol = new Map();
for (const r of sol.records) {
  if (day(r["Submission Deadline"]) >= back || awardDocs.has(r["Document Number"])) pickSol.set(r._id, r);
}
const named = new Set();
for (const r of pickSol.values()) {
  for (const m of String(r["Solicitation Document Description"] ?? "").matchAll(/\bDoc\s?#?\s?(\d{10})\b/gi)) named.add(m[1]);
}
for (const r of sol.records) if (named.has(r["Document Number"])) pickSol.set(r._id, r);
// Two duplicate-document groups (same number, different deadlines) for the "never flip-flop" tests.
const byDoc = new Map();
for (const r of sol.records) byDoc.set(r["Document Number"], [...(byDoc.get(r["Document Number"]) ?? []), r]);
let dupGroups = 0;
for (const [doc, rows] of byDoc) {
  if (dupGroups >= 2 || rows.length < 2 || !/^\d{10}$/.test(doc)) continue;
  if (new Set(rows.map((x) => x["Submission Deadline"])).size < 2) continue;
  rows.forEach((x) => pickSol.set(x._id, x));
  dupGroups++;
}

const solDocs = new Set([...pickSol.values()].map((r) => r["Document Number"]));
const divisionsWanted = new Set([...pickSol.values()].map((r) => String(r.Division ?? "").split(/,(?=\S)/)[0].trim()));
const pickAw = new Map();
for (const a of awards) if (solDocs.has(a["Document Number"]) || named.has(a["Document Number"])) pickAw.set(a._id, a);
const awardDate = (a) => {
  try {
    let v = JSON.parse(a.Award);
    if (typeof v === "string") v = JSON.parse(v);
    return v.map((w) => w.Date_Awarded ?? w.AwardedDate ?? "").sort().pop() ?? "";
  } catch {
    return "";
  }
};
const history = awards
  .filter((a) => divisionsWanted.has(String(a.Division ?? "").split(/,(?=\S)/)[0].trim()))
  .filter((a) => /construction/i.test(a["High Level Category"] ?? "") && awardDate(a) >= "2021-01-01")
  .sort((a, b) => awardDate(b).localeCompare(awardDate(a)));
const perDivision = new Map();
const seenDoc = new Set();
for (const a of history) {
  const div = String(a.Division).split(/,(?=\S)/)[0].trim();
  if (seenDoc.has(a["Document Number"]) || (perDivision.get(div) ?? 0) >= 14) continue;
  seenDoc.add(a["Document Number"]);
  perDivision.set(div, (perDivision.get(div) ?? 0) + 1);
  // The City repeats a document's award row many times; two copies are enough to test that.
  awards.filter((row) => row["Document Number"] === a["Document Number"]).slice(0, 2).forEach((row) => pickAw.set(row._id, row));
}
// One award document published on several differing rows (newest row should win, older never re-applied).
const awByDoc = new Map();
for (const a of awards) awByDoc.set(a["Document Number"], [...(awByDoc.get(a["Document Number"]) ?? []), a]);
for (const rows of awByDoc.values()) {
  if (rows.length >= 2 && new Set(rows.map((r) => r.Award)).size > 1) {
    rows.forEach((r) => pickAw.set(r._id, r));
    break;
  }
}

const out = fileURLToPath(new URL("../../test/project-intel/fixtures/", import.meta.url));
mkdirSync(out, { recursive: true });
const write = (name, fields, rows) => {
  const records = [...rows].sort((a, b) => a._id - b._id).map(scrub);
  writeFileSync(join(out, name), JSON.stringify({ fields, records }) + "\n");
  return records.length;
};
const nSol = write("toronto-solicitations.json", sol.fields, pickSol.values());
const nAw = write("toronto-awards.json", awardFields, pickAw.values());
console.log(`solicitations ${nSol}, awards ${nAw} (as of ${asOf})`);
