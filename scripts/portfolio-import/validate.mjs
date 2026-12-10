#!/usr/bin/env node
// Check a curation file against its inventory before a build.
//   node scripts/portfolio-import/validate.mjs --slug example-co [--out .portfolio-work]
import { readFile } from "node:fs/promises";
import path from "node:path";
import { curationProblems } from "./lib.mjs";

const args = process.argv.slice(2);
const value = (name, fallback) => { const at = args.indexOf(`--${name}`); return at >= 0 ? args[at + 1] : fallback; };
const slug = value("slug");
if (!slug) { console.error("Usage: validate.mjs --slug <directory-slug>"); process.exit(2); }
const dir = path.resolve(value("out", ".portfolio-work"), slug);
const inventory = JSON.parse(await readFile(path.join(dir, "inventory.json"), "utf8"));
const curation = JSON.parse(await readFile(path.join(dir, "curation.json"), "utf8"));
const problems = curationProblems(curation, inventory.images.map((image) => image.id));
if (curation.slug !== slug) problems.push(`curation.slug is "${curation.slug}", expected "${slug}"`);
if (!curation.permission?.basis) problems.push("permission.basis is empty: say why PMRFP may republish these photos");
for (const problem of problems) console.error(`- ${problem}`);
const projects = curation.projects ?? [];
console.log(`${slug}: ${projects.filter((p) => p.kind === "project").length} projects, ${projects.filter((p) => p.kind === "showcase").length} service showcases, ${projects.reduce((n, p) => n + (p.images?.length ?? 0), 0)} images, ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
