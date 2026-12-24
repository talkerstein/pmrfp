import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Pages with an account form read two live settings while they render
 * (lib/d1/staging-config): whether the form uses PMRFP's own account server,
 * and the Cloudflare Turnstile key for its bot check. The release is built
 * without those settings (they live on the server), so a page that gets
 * prebuilt bakes in "off": its form has no bot check, and the server, where
 * they are on, turns every submit away with "Please check your details."
 * That stopped every password reset on pmrfp.com until Dec 8, 2026. Each of
 * these pages must render when it is opened.
 */
const READS_SWITCHES = /\b(isVpsNativeAccountRecovery|isVpsNativeAccountSignup|authTurnstileSiteKey|nativeGoogleConfigured)\s*\(/;
const RENDERS_ON_REQUEST = /export const dynamic = "force-dynamic"|\bsearchParams\b|\bheaders\(\)|\bcookies\(\)|\bconnection\(\)/;

const root = join(process.cwd(), "src/app");
const name = (path: string) => relative(root, path).replaceAll("\\", "/");

function pages(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) pages(path, out);
    else if (entry === "page.tsx") out.push(path);
  }
  return out;
}

describe("account pages render when opened, never from a prebuilt copy", () => {
  const readers = pages(root).filter(path => READS_SWITCHES.test(readFileSync(path, "utf8")));

  it("finds the account pages", () => {
    expect(readers.map(name)).toEqual(expect.arrayContaining([
      "[lang]/(auth)/forgot-password/page.tsx",
      "[lang]/(auth)/sign-in/page.tsx",
      "[lang]/(v3)/sign-up/page.tsx",
      "[lang]/(v3)/check-email/page.tsx",
      "[lang]/platform/sign-in/page.tsx",
    ]));
  });

  it("prebuilds none of them", () => {
    const prebuilt = readers.filter(path => !RENDERS_ON_REQUEST.test(readFileSync(path, "utf8"))).map(name);
    expect(prebuilt).toEqual([]);
  });

  it.each([
    "[lang]/(auth)/forgot-password/page.tsx",
    // Where a member allows the plugin: "not found" without a database, and a build has none.
    "[lang]/(auth)/connect/assistant/page.tsx",
  ])("renders %s on every visit", (page) => {
    expect(readFileSync(join(root, page), "utf8")).toMatch(/^export const dynamic = "force-dynamic";$/m);
  });
});
