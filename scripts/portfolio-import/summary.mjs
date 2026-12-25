#!/usr/bin/env node
// Prints one business's curation for review before import: the permission on
// file, every entry with its photo ids, and every flagged photo with the entry
// that uses it.
//
//   node scripts/portfolio-import/summary.mjs --slug example-co
//   node scripts/portfolio-import/summary.mjs            (every business in .portfolio-work)
import { readFile, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const value = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : fallback; };
const out = path.resolve(value("out", ".portfolio-work"));
const slugs = value("slug") ? [value("slug")] : (await readdir(out)).filter((name) => existsSync(path.join(out, name, "curation.json")));

for (const slug of slugs) {
  const curation = JSON.parse(await readFile(path.join(out, slug, "curation.json"), "utf8"));
  const usedIn = new Map();
  for (const project of curation.projects) for (const image of project.images) usedIn.set(image.id, project.title);
  console.log(`\n== ${slug} ==`);
  console.log(`permission: ${curation.permission?.basis} (${curation.permission?.confirmedBy}, ${curation.permission?.confirmedOn})`);
  for (const project of curation.projects)
    console.log(`  ${project.kind === "project" ? "P" : "S"} ${project.title} | ${project.city ?? "-"} | ${project.images.map((image) => image.id).join(" ")}`);
  for (const flag of curation.flagged ?? [])
    console.log(`  FLAG ${flag.id} [${usedIn.get(flag.id) ?? "not used"}]: ${flag.concern}`);
}
