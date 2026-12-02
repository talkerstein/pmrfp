import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { ROLE_IDS, ROLE_SIGNUP } from "@/lib/platform/prefs";
import { CLIENT_EVENTS } from "@/lib/tracking/events";

/**
 * The platform redesign must stay wired to the live flows: every internal
 * link in it has to land on a page that exists, money goes through /checkout
 * (Stripe), sign-ups go through /sign-up (which syncs the CRM), and it only
 * reports funnel events a browser is allowed to report.
 */
const ROOT = process.cwd();
const APP = join(ROOT, "src", "app");
const SOURCES = [join(APP, "[lang]", "platform"), join(ROOT, "src", "components", "platform"), join(ROOT, "src", "lib", "platform")];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Every routable page under app/[lang], as segment patterns ("[slug]" matches anything). Route groups vanish. */
const routes: string[][] = walk(join(APP, "[lang]"))
  .filter((f) => /[\\/]page\.tsx$/.test(f))
  .map((f) => relative(join(APP, "[lang]"), f).split(sep).slice(0, -1).filter((s) => !/^\(.+\)$/.test(s)));

function routeExists(path: string): boolean {
  const segs = path.split("/").filter(Boolean);
  return routes.some((r) => r.length === segs.length && r.every((s, i) => /^\[.+\]$/.test(s) || s === segs[i]));
}

/** Internal paths written in a source file: "/x/y", '/x', `/x/${id}` (the dynamic part becomes one segment). */
function linksIn(src: string): string[] {
  const out = new Set<string>();
  for (const m of src.matchAll(/(?:href|action)=\{?[`"']?(?:L\()?[`"'](\/[A-Za-z0-9\-/[\]]*)(\$\{)?/g)) {
    out.add(m[2] ? `${m[1]}x` : m[1]);
  }
  for (const m of src.matchAll(/(?:href: |item\("[a-zA-Z]+", )"(\/[a-z0-9\-/]*)"/g)) out.add(m[1]);
  return [...out];
}

describe("platform redesign wiring", () => {
  const files = SOURCES.flatMap(walk).filter((f) => /\.tsx?$/.test(f));

  it("every internal link in the platform pages lands on a page that exists", () => {
    const missing: string[] = [];
    let checked = 0;
    for (const f of files) {
      for (const link of linksIn(readFileSync(f, "utf8"))) {
        if (link === "/" || link.startsWith("/images/") || link.startsWith("/api/")) continue;
        checked++;
        if (!routeExists(link)) missing.push(`${relative(ROOT, f)} -> ${link}`);
      }
    }
    expect(checked).toBeGreaterThan(40);
    expect(missing).toEqual([]);
  });

  it("sends upgrades through /checkout and sign-ups through /sign-up", () => {
    expect(checkoutPath("pro", "annual")).toMatch(/^\/checkout\?/);
    expect(routeExists("/checkout")).toBe(true);
    for (const id of ROLE_IDS) expect(ROLE_SIGNUP[id].split("?")[0]).toBe("/sign-up");
    expect(routeExists("/sign-up")).toBe(true);
    // No platform page talks to Stripe or the CRM on its own.
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      expect(src, relative(ROOT, f)).not.toMatch(/from "@\/lib\/(stripe|ghl)\//);
      expect(src, relative(ROOT, f)).not.toMatch(/from "stripe"/);
    }
  });

  it("only reports funnel events a browser may report", () => {
    const used = new Set<string>();
    for (const f of files) for (const m of readFileSync(f, "utf8").matchAll(/event="([a-z_]+)"/g)) used.add(m[1]);
    expect([...used].sort()).toEqual(["pricing_viewed", "upgrade_clicked"]);
    for (const e of used) expect(CLIENT_EVENTS as readonly string[]).toContain(e);
  });
});
