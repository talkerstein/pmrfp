import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FEED_SCREEN } from "@/components/platform/feed/feed-screens";
import { FEED_GRID, FEED_SCREENS, isFeedScreen } from "@/lib/platform/demo/feed";
import platformFeed from "@/i18n/messages/platformFeed";

const DIR = join(process.cwd(), "src", "components", "platform", "feed");
const sources = readdirSync(DIR).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(join(DIR, f), "utf8"));

describe("platform redesign: social feed demo", () => {
  it("has one screen per canvas board, each with a title in every language", () => {
    expect(FEED_SCREENS).toHaveLength(21);
    expect(Object.keys(FEED_SCREEN).sort()).toEqual([...FEED_SCREENS].sort());
    for (const lang of ["en", "fr", "es"] as const) {
      for (const s of FEED_SCREENS) expect(FEED_SCREEN[s].title(platformFeed[lang]), `${lang} ${s}`).toBeTruthy();
      expect(platformFeed[lang].demo).toBeTruthy();
      expect(platformFeed[lang].demoNote).toBeTruthy();
    }
    expect(isFeedScreen("explore")).toBe(true);
    expect(isFeedScreen("nope")).toBe(false);
    expect(FEED_GRID).toHaveLength(12);
  });

  it("is a demo only: no server action, no database, no fetch, no mailer", () => {
    for (const src of sources) {
      for (const banned of ["use server", "@/lib/supabase", "@/lib/d1", "@/lib/email", "@/lib/ghl", "@/lib/stripe", "fetch(", "<form"]) expect(src).not.toContain(banned);
    }
  });

  it("every screen carries the Demo tag through the shared frame", () => {
    const screens = readFileSync(join(DIR, "feed-screens.tsx"), "utf8");
    const kit = readFileSync(join(DIR, "feed-kit.tsx"), "utf8");
    expect(kit).toContain("<Demo t={t} />");
    expect(kit).toContain("{t.demoNote}");
    // 20 screen components (profile and passport share one), each inside the shared Frame. The feed's
    // home is no longer a demo: /platform/feed is the live feed (test/unit/live-feed.test.ts).
    expect(screens.match(/<Frame t=\{t\}/g)?.length).toBe(20);
    expect(screens).not.toContain("FeedHome");
  });

  it("the sample company is labelled as an example in every language", () => {
    expect(platformFeed.en.exampleSub).toContain("example");
    expect(platformFeed.fr.exampleSub).toContain("exemple");
    expect(platformFeed.es.exampleSub).toContain("ejemplo");
  });
});
