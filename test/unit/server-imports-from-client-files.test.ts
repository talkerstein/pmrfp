import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * A server file may import COMPONENTS from a "use client" file, never plain
 * values. On the server every export of a client file is a reference, not the
 * value: a string constant arrives as an object. /pricing read its two member
 * link paths (MEMBER_DASHBOARD_PATH, MEMBER_BILLING_PATH) from
 * components/auth/member-links.tsx; English happened to pass the reference
 * through, but localizePath() called .startsWith on it for every other
 * language, so /fr/pricing and /es/pricing answered 500 from Dec 9 (PR 341)
 * to Dec 11, 2026. Values shared by both sides live in a plain file.
 */
const src = join(process.cwd(), "src");
const name = (path: string) => relative(src, path).replaceAll("\\", "/");

function files(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files(path, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.d\.ts$/.test(entry)) out.push(path);
  }
  return out;
}

const isClientFile = (source: string) => /^\s*(?:\/\/[^\n]*\n\s*|\/\*[\s\S]*?\*\/\s*)*["']use client["']/.test(source);

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(src, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** PascalCase with a lowercase letter = a component; anything else (CONSTANT, camelCase) is a value. */
const isComponentName = (n: string) => /^[A-Z]/.test(n) && /[a-z]/.test(n);

const IMPORT = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+["']([^"']+)["']/g;

function violations(): string[] {
  const all = files(src);
  const clientCache = new Map<string, boolean>();
  const client = (path: string) => {
    if (!clientCache.has(path)) clientCache.set(path, isClientFile(readFileSync(path, "utf8")));
    return clientCache.get(path)!;
  };
  const out: string[] = [];
  for (const path of all) {
    const source = readFileSync(path, "utf8");
    if (isClientFile(source)) continue;
    for (const m of source.matchAll(IMPORT)) {
      if (m[1]) continue; // import type { ... }
      const target = resolveImport(path, m[3]);
      if (!target || !client(target)) continue;
      const names = m[2]
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("type "))
        .map((s) => s.split(/\s+as\s+/)[0].trim());
      for (const n of names) if (!isComponentName(n)) out.push(`${name(path)} imports ${n} from ${name(target)}`);
    }
  }
  return out.sort();
}

describe("server files take only components from \"use client\" files", () => {
  it("imports no plain values from a client file", () => {
    expect(violations()).toEqual([]);
  });

  it("knows a client file when it sees one", () => {
    expect(isClientFile('"use client";\nexport const A = 1;')).toBe(true);
    expect(isClientFile("// note\n'use client'\n")).toBe(true);
    expect(isClientFile('import "x";\n"use client";')).toBe(false);
  });

  it("tells components from values", () => {
    expect(isComponentName("JoinOrDashboard")).toBe(true);
    expect(isComponentName("MEMBER_BILLING_PATH")).toBe(false);
    expect(isComponentName("useMe")).toBe(false);
  });
});
