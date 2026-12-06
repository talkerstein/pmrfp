import "server-only";
/**
 * Where uploaded creative images are kept.
 *   local development   files under .data/ad-assets (or PMRFP_ADS_ASSET_DIR)
 *   production          the private R2 gateway, namespace /v1/ad-assets/<id>.
 *                       Dev adds that namespace at launch; until then uploads
 *                       answer "not available" and nothing is stored.
 * PMRFP_ADS_ASSET_STORE=local|r2 overrides the choice.
 */
import { UUID } from "@/lib/d1/contracts";
import { isProduction } from "./config";

export interface AdAssetStore {
  kind: "local" | "r2";
  put(id: string, data: Buffer): Promise<boolean>;
  get(id: string): Promise<Buffer | null>;
}

const R2_ORIGIN = "https://pmrfp-private-project-files.pmrfp.workers.dev";

function localStore(dir: string): AdAssetStore {
  const file = async (id: string) => (await import("node:path")).join(dir, `${id}.webp`);
  return {
    kind: "local",
    async put(id, data) {
      if (!UUID.test(id)) return false;
      const fs = await import("node:fs/promises");
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(await file(id), data, { flag: "wx" });
      return true;
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      try {
        return await (await import("node:fs/promises")).readFile(await file(id));
      } catch {
        return null;
      }
    },
  };
}

function r2Store(key: string, fetcher: typeof fetch): AdAssetStore {
  const call = (id: string, method: "PUT" | "GET", data?: Buffer) =>
    fetcher(`${R2_ORIGIN}/v1/ad-assets/${id}`, {
      method,
      headers: { "x-pmrfp-gateway-key": key, ...(data ? { "content-type": "image/webp" } : {}) },
      body: data ? new Uint8Array(data) : undefined,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    });
  return {
    kind: "r2",
    async put(id, data) {
      if (!UUID.test(id)) return false;
      return (await call(id, "PUT", data)).status === 204;
    },
    async get(id) {
      if (!UUID.test(id)) return null;
      const r = await call(id, "GET");
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    },
  };
}

export function adAssetStore(env: NodeJS.ProcessEnv = process.env, fetcher: typeof fetch = fetch): AdAssetStore | null {
  const mode = env.PMRFP_ADS_ASSET_STORE === "local" || env.PMRFP_ADS_ASSET_STORE === "r2" ? env.PMRFP_ADS_ASSET_STORE : isProduction(env) ? "r2" : "local";
  if (mode === "local") return localStore(env.PMRFP_ADS_ASSET_DIR || `${process.cwd()}/.data/ad-assets`);
  const key = env.PMRFP_PRIVATE_R2_GATEWAY_KEY;
  if (!key || !/^[a-f0-9]{64}$/.test(key)) return null;
  return r2Store(key, fetcher);
}
