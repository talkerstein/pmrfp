#!/usr/bin/env node
// Permission review step of the portfolio importer: hold photos back from an
// approved curation, and record the permission the import rests on.
//
//   node scripts/portfolio-import/hold.mjs --slug example-co --ids abc123,def456 --reason "Third-party copyright mark"
//   node scripts/portfolio-import/hold.mjs --slug example-co --basis "..." --by "..." --on 2026-01-31
//
// A held photo leaves its entry (an entry with no photos left is dropped, a
// lost cover moves to the entry's first photo) and stays in `flagged`, marked
// "Held back, not published", so the admin page still lists it for a person
// to clear with the business. Run validate.mjs afterwards.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { holdBack } from "./lib.mjs";

const argv = process.argv.slice(2);
const value = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : fallback; };
const slug = value("slug");
if (!slug) { console.error("Usage: hold.mjs --slug <directory-slug> [--ids a,b --reason \"...\"] [--basis \"...\" --by \"...\" --on YYYY-MM-DD]"); process.exit(2); }
const file = path.join(path.resolve(value("out", ".portfolio-work"), slug), "curation.json");
let curation = JSON.parse(await readFile(file, "utf8"));

const ids = (value("ids", "") || "").split(",").map((id) => id.trim()).filter(Boolean);
if (ids.length) {
  const reason = value("reason");
  if (!reason) { console.error("--ids needs --reason"); process.exit(2); }
  const result = holdBack(curation, ids, reason);
  curation = result.curation;
  console.log(`${slug}: held ${result.held.length} photo(s), dropped ${result.droppedEntries.length} entr${result.droppedEntries.length === 1 ? "y" : "ies"}${result.droppedEntries.length ? ` (${result.droppedEntries.join("; ")})` : ""}.`);
  for (const id of result.unknown) console.log(`  not in any entry: ${id}`);
}
if (value("basis")) {
  curation.permission = { basis: value("basis"), confirmedBy: value("by", ""), confirmedOn: value("on", "") };
  console.log(`${slug}: permission recorded.`);
}
await writeFile(file, JSON.stringify(curation, null, 1) + "\n");
