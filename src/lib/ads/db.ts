import "server-only";
/**
 * Where ads data lives.
 *   live server (D1 customer engine)  the production application D1 database
 *   local development                 a node:sqlite file (.data/ads-local.sqlite)
 *   anything else in production       nothing: ads fail closed
 *
 * Every caller treats null as "no ads, no error" so a missing table, a D1
 * outage or a misconfiguration can never break a public page.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { adsStagingFixture, isProduction } from "./config";

let local: Promise<D1Binding> | null = null;

async function openLocal(): Promise<D1Binding> {
  const [{ DatabaseSync }, fs, path, { sqliteBinding, applyAdsSchema }] = await Promise.all([
    import("node:sqlite"),
    import("node:fs"),
    import("node:path"),
    import("./sqlite-binding"),
  ]);
  const file = process.env.PMRFP_ADS_LOCAL_DB || path.join(process.cwd(), ".data", "ads-local.sqlite");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const sqlite = new DatabaseSync(file);
  applyAdsSchema(sqlite, fs.readFileSync(path.join(process.cwd(), "deploy", "vps", "supplier-ads.sql"), "utf8"));
  const binding = sqliteBinding(sqlite);
  // Local only: made-up suppliers for trying the flow (src/lib/ads/seed.ts).
  if (process.env.PMRFP_ADS_SEED_SYNTHETIC === "1") await (await import("./seed")).seedSynthetic(binding);
  return binding;
}

export async function adsDb(): Promise<D1Binding | null> {
  try {
    if (isVpsLiveCustomerAuth()) {
      const { vpsAppDatabase } = await import("@/lib/d1/http-binding");
      return vpsAppDatabase();
    }
    if (isProduction() && !adsStagingFixture()) return null;
    local ??= openLocal();
    return await local;
  } catch (error) {
    local = null;
    console.error("[ads] database unavailable", (error as Error).message);
    return null;
  }
}
