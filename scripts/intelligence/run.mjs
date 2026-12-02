/**
 * Runs the property-intel command line (src/lib/property-intel/cli.ts):
 * bundles it with rolldown (installed with vitest), then runs the bundle.
 * Same pattern as scripts/run-open-data.mjs.
 *
 *   node scripts/intelligence/run.mjs lookup "5 Stratheden Rd"
 *   node scripts/intelligence/run.mjs check --write
 *   node scripts/intelligence/run.mjs bench --n=40 --seed=7 --label=baseline --write
 *
 * Read-only against the City of Toronto open-data API; writes only under
 * docs/intelligence/ and only with --write. It sends no email or message.
 */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rolldown } from "rolldown";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const stub = join(root, "scripts", "lib", "next-stub.mjs");
const outFile = join(root, "node_modules", ".cache", "property-intel-cli.mjs");
mkdirSync(dirname(outFile), { recursive: true });

const bundle = await rolldown({
  input: join(root, "src", "lib", "property-intel", "cli.ts"),
  platform: "node",
  cwd: root,
  resolve: { alias: { "@": join(root, "src"), "next/cache": stub, "next/headers": stub, react: stub } },
  external: [/^node:/],
  logLevel: "warn",
});
await bundle.write({ file: outFile, format: "esm" });
await bundle.close();

process.chdir(root);
await import(pathToFileURL(outFile).href);
