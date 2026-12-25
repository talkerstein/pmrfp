#!/usr/bin/env node
// Prints the profile details the importer found on each company's website
// (src/data/portfolio-imports/<slug>.json → profileSuggestions), for review.
//
//   node scripts/portfolio-import/suggestions.mjs [--slug example-co]
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

const argv = process.argv.slice(2);
const at = argv.indexOf("--slug");
const dir = path.join(process.cwd(), "src", "data", "portfolio-imports");
const slugs = at >= 0 ? [argv[at + 1]] : (await readdir(dir)).filter((n) => n.endsWith(".json") && n !== "history.json").map((n) => n.slice(0, -5));
for (const slug of slugs) {
  const data = JSON.parse(await readFile(path.join(dir, `${slug}.json`), "utf8"));
  console.log(`\n== ${slug} ==`);
  console.log(JSON.stringify(data.profileSuggestions, null, 1));
}
