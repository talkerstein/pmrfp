// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

/**
 * Found live Dec 8, 2026, signed in as a Pro member on a tender page:
 *  - the hero's Save button was white text on a white pill (the outline
 *    button sets no text colour, so it took the dark hero's white);
 *  - saving with one of the page's two Save buttons left the other on "Save";
 *  - a saved tender read "Save" again on every visit.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("sonner", () => ({ toast: { success: () => {}, error: () => {}, info: () => {} } }));

import { SaveButton } from "@/components/dashboard/save-button";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages } from "@/i18n/dictionaries";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const wrap = (ui: React.ReactNode) => render(<I18nProvider lang="en" messages={clientMessages("en")}>{ui}</I18nProvider>);

describe("SaveButton", () => {
  it("carries its own text colour, so it reads on the dark tender hero", () => {
    wrap(<SaveButton rfpId="r1" />);
    expect(screen.getByRole("button").className.split(/\s+/)).toContain("text-foreground");
  });

  it("starts as Saved when the member already saved the listing", () => {
    wrap(<SaveButton rfpId="r1" initialSaved />);
    expect(screen.getByRole("button").textContent).toMatch(/Saved/);
  });

  it("a save with one button flips every button for the same listing, by id or by slug", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    wrap(
      <>
        <div data-testid="hero"><SaveButton rfpId="r1" rfpSlug="roof-job" /></div>
        <div data-testid="side"><SaveButton rfpSlug="roof-job" /></div>
        <div data-testid="other"><SaveButton rfpSlug="another-job" /></div>
      </>,
    );
    const btn = (id: string) => screen.getByTestId(id).querySelector("button")!;
    await act(async () => { fireEvent.click(btn("hero")); });
    expect(btn("hero").textContent).toMatch(/Saved/);
    expect(btn("side").textContent).toMatch(/Saved/);
    expect(btn("other").textContent).not.toMatch(/Saved/);
    await act(async () => { fireEvent.click(btn("side")); });
    expect(btn("hero").textContent).not.toMatch(/Saved/);
  });
});

describe("the tender page", () => {
  const page = readFileSync("src/app/[lang]/(v3)/rfps/[slug]/page.tsx", "utf8");

  it("reads the member's saved list and passes it to every Save button", () => {
    expect(page).toMatch(/loadSavedRfps\(session\.userId\)/);
    const buttons = page.match(/<SaveButton [^>]*\/>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) {
      expect(b).toContain("initialSaved={savedHere}");
      expect(b).toContain("rfpSlug={teaser.slug}");
    }
  });
});
