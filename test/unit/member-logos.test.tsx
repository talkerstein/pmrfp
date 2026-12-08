// @vitest-environment jsdom
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { loadsDirect } from "@/lib/images/direct";
import { publicImageSource } from "@/lib/d1/public-asset-preview";
import { LogoOrInitials } from "@/components/public/logo-or-initials";

/**
 * Dec 8, 2026: 27 of the 68 members on /directory showed a broken image for
 * their logo. Logos stored before the move off Supabase are served at
 * /api/migration/public-asset/<id>, which redirects to a signed R2 copy; the
 * live server's image resizer does not follow redirects and answered 500.
 * Those logos now load directly, and a logo that still fails shows initials.
 * Synthetic ids only.
 */
const MIGRATED = `/api/migration/public-asset/${"a1".repeat(32)}`;
const UPLOADED = "/api/company-media/034a0213-3ca6-4025-a530-79f15137ddd5";

afterEach(cleanup);

describe("which logos skip the resizer", () => {
  it("migrated and uploaded member logos, and SVGs, load directly", () => {
    expect(loadsDirect(MIGRATED)).toBe(true);
    expect(loadsDirect(UPLOADED)).toBe(true);
    expect(loadsDirect("/logos/acme.svg")).toBe(true);
    expect(loadsDirect("/logos/acme.SVG?v=2")).toBe(true);
  });

  it("everything else still goes through the resizer", () => {
    expect(loadsDirect("/images/photos/electrical-panel-testing.webp")).toBe(false);
    expect(loadsDirect("/api/migration/public-asset/not-a-hash")).toBe(false);
    expect(loadsDirect("/api/company-media/not-a-uuid")).toBe(false);
    expect(loadsDirect(`/api/migration/public-asset/${"a1".repeat(32)}/../x`)).toBe(false);
  });

  it("publicImageSource keeps an already-migrated logo direct", () => {
    expect(publicImageSource(MIGRATED, {})).toEqual({ src: MIGRATED, unoptimized: true });
    expect(publicImageSource(UPLOADED, {})).toEqual({ src: UPLOADED, unoptimized: true });
    expect(publicImageSource("/images/x.webp", {})).toEqual({ src: "/images/x.webp" });
  });
});

describe("a member logo on a card", () => {
  it("a migrated logo is the browser's own request, not the resizer's", () => {
    const { container } = render(<div style={{ position: "relative", width: 56, height: 56 }}><LogoOrInitials src={MIGRATED} sizes="56px" fallback="PP" /></div>);
    const img = container.querySelector("img");
    // The test setup gives next/image an absolute origin; the path is what matters.
    expect(new URL(img!.getAttribute("src")!, "http://localhost").pathname).toBe(MIGRATED);
    expect(img?.getAttribute("src")).not.toContain("/_next/image");
    expect(img?.getAttribute("srcset")).toBeNull();
  });

  it("a logo that fails to load shows the initials, never a broken image", () => {
    const { container } = render(<div style={{ position: "relative", width: 56, height: 56 }}><LogoOrInitials src={MIGRATED} sizes="56px" fallback="PP" /></div>);
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("PP")).toBeTruthy();
  });

  it("no logo shows the initials", () => {
    const { container } = render(<LogoOrInitials src={null} sizes="56px" fallback="BD" />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("BD")).toBeTruthy();
  });
});

describe("no logo render picks the resizer by file type alone", () => {
  // The old pattern: unoptimized only for .svg, so migrated logos went to the resizer.
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith(".tsx")) files.push(p);
    }
  };
  walk("src");

  it("every member-logo render uses LogoOrInitials or loadsDirect", () => {
    const offenders = files.filter((f) => /(logoUrl|\.logo|logo\.src)\.endsWith\("\.svg"\)/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("the directory grid, profile page and job card use the fallback", () => {
    for (const f of [
      "src/components/home-v3/directory-list.tsx",
      "src/app/[lang]/(v3)/directory/[slug]/page.tsx",
      "src/components/jobs/job-card.tsx",
      "src/app/[lang]/(marketing)/jobs/[slug]/page.tsx",
    ]) {
      expect(readFileSync(f, "utf8"), f).toMatch(/<LogoOrInitials /);
    }
  });
});
