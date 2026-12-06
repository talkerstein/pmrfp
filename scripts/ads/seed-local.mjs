// Synthetic supplier-ads data for local development (src/lib/ads/seed.ts).
// Writes only to the local node:sqlite file, never to D1 or Supabase, and
// sends nothing. The dev server can do the same on its own with
// PMRFP_ADS_SEED_SYNTHETIC=1 (src/lib/ads/db.ts).
//   node scripts/ads/seed-local.mjs            seed if empty
//   node scripts/ads/seed-local.mjs --reset    delete the local file, then seed
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createJiti } from "jiti";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const file = process.env.PMRFP_ADS_LOCAL_DB || join(root, ".data", "ads-local.sqlite");
if (process.env.NODE_ENV === "production" || process.env.PMRFP_VPS_LIVE_AUTH === "enabled") {
  console.error("Refusing to seed: this is a production environment.");
  process.exit(2);
}
if (process.argv.includes("--reset")) for (const f of [file, `${file}-wal`, `${file}-shm`]) if (existsSync(f)) rmSync(f);
mkdirSync(dirname(file), { recursive: true });

const jiti = createJiti(import.meta.url, {
  alias: { "@": join(root, "src"), "server-only": join(root, "node_modules", "next", "dist", "compiled", "server-only", "empty.js") },
});
const { sqliteBinding, applyAdsSchema } = await jiti.import(join(root, "src/lib/ads/sqlite-binding.ts"));
const { seedSynthetic } = await jiti.import(join(root, "src/lib/ads/seed.ts"));

const sqlite = new DatabaseSync(file);
applyAdsSchema(sqlite, readFileSync(join(root, "deploy", "vps", "supplier-ads.sql"), "utf8"));
const result = await seedSynthetic(sqliteBinding(sqlite));
sqlite.close();
console.log(`${result.created ? "Seeded" : "Already seeded"} ${file}`);
console.log(`  Example Electrical Supply campaign ${result.campaignA} (waiting for review)`);
console.log(`  Sample Plumbing Wholesale campaign ${result.campaignB} (draft)`);
