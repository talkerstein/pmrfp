#!/usr/bin/env node
/**
 * Run the project-intelligence collector against the City of Toronto's live
 * open-data API into a LOCAL SQLite file (never production):
 *
 *   node scripts/project-intel/collect-local.mjs .intel/local.sqlite
 *
 * Then start the app with PMRFP_INTEL_LOCAL_SQLITE=.intel/local.sqlite to see
 * /project-intel pages on real collected records. Only GET requests to the
 * City's CKAN API are made (resource_show, datastore_search), at the
 * registry's polite rate, with the PMRFP-data User-Agent.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const file = process.argv[2];
if (!file) {
  console.error("usage: collect-local.mjs <sqlite-file>");
  process.exit(2);
}
if (process.env.NODE_ENV === "production") {
  console.error("refusing to run with NODE_ENV=production");
  process.exit(2);
}
mkdirSync(dirname(resolve(file)), { recursive: true });

const jiti = createJiti(import.meta.url, {
  alias: { "@": resolve(root, "src"), "server-only": resolve(root, "node_modules/next/dist/compiled/server-only/empty.js") },
});
const { openSqliteBinding } = await jiti.import(resolve(root, "src/lib/project-intel/db.ts"));
const { collectSource } = await jiti.import(resolve(root, "src/lib/project-intel/collect/run.ts"));
const { TORONTO_AWARDS, TORONTO_SOLICITATIONS } = await jiti.import(resolve(root, "src/lib/project-intel/sources/registry.ts"));

const db = await openSqliteBinding(resolve(file));
const has = await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='intel_projects'").first();
if (!has?.n) {
  const { DatabaseSync } = await import("node:sqlite");
  const raw = new DatabaseSync(resolve(file));
  raw.exec(readFileSync(resolve(root, "deploy/vps/project-intelligence.sql"), "utf8"));
  raw.exec(`CREATE TABLE IF NOT EXISTS _customer_app_authority(id INTEGER PRIMARY KEY, mode TEXT);
    INSERT OR IGNORE INTO _customer_app_authority VALUES (1,'native-v1');
    CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT, title TEXT, message TEXT, link_url TEXT, read_at TEXT, created_at TEXT NOT NULL);`);
  raw.close();
}

for (const source of [TORONTO_AWARDS, TORONTO_SOLICITATIONS]) {
  let report;
  let runs = 0;
  do {
    report = await collectSource(source, { db, timeBudgetMs: 120_000 });
    runs++;
    console.log(`${source.id}: ${report.outcome} — ${report.message}`);
  } while (report.outcome === "partial" && runs < 20);
}
db.close();
