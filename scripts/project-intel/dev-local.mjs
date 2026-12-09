#!/usr/bin/env node
/**
 * Local preview of /project-intel on real collected City records:
 *
 *   node scripts/project-intel/collect-local.mjs .intel/local.sqlite
 *   node scripts/project-intel/dev-local.mjs [port]
 *
 * Starts `next dev` with PMRFP_INTEL_LOCAL_SQLITE pointing at the local copy
 * and a fixed local test company (PMRFP_INTEL_DEV_ORG) so the Ask box works
 * without signing in. Supabase variables are blanked so the preview never
 * touches a real database. Both switches are refused when NODE_ENV is
 * production (src/lib/project-intel/db.ts).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const file = resolve(root, ".intel/local.sqlite");
const port = process.argv[2] ?? "3017";
if (process.env.NODE_ENV === "production") throw new Error("refusing to run with NODE_ENV=production");
if (!existsSync(file)) throw new Error("run scripts/project-intel/collect-local.mjs .intel/local.sqlite first");

// A clearly local test company: the Ask box needs one to read trades from.
const db = new DatabaseSync(file);
db.exec(`
  CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY, name TEXT, organization_type TEXT, city TEXT, province TEXT,
    insurance_status TEXT, wsib_status TEXT, employee_count_range TEXT, years_in_business INTEGER);
  CREATE TABLE IF NOT EXISTS trade_categories(id TEXT PRIMARY KEY, name TEXT, slug TEXT UNIQUE);
  CREATE TABLE IF NOT EXISTS organization_categories(id TEXT PRIMARY KEY, organization_id TEXT, category_id TEXT);
  INSERT OR IGNORE INTO organizations(id, name, organization_type, city, province) VALUES ('local-test-org', 'Local Test Co (not a real company)', 'trade', 'Toronto', 'ON');
  INSERT OR IGNORE INTO trade_categories(id, name, slug) VALUES ('tc-electrical', 'Electrical', 'electrical');
  INSERT OR IGNORE INTO organization_categories(id, organization_id, category_id) VALUES ('local-test-org-electrical', 'local-test-org', 'tc-electrical');
`);
db.close();

const env = {
  ...process.env,
  PMRFP_INTEL_LOCAL_SQLITE: file,
  PMRFP_INTEL_DEV_ORG: "local-test-org",
  NEXT_PUBLIC_SUPABASE_URL: "",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
  SUPABASE_SERVICE_ROLE_KEY: "",
};
const child = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", port], { cwd: root, env, stdio: "inherit" });
child.on("exit", (code) => process.exit(code ?? 0));
