// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Private project links are a Trade Pro extra, and "Turn it off any time" is
 * what the page promises. When a plan ends the company stays on the site and
 * the links it already handed out keep opening, so the member must still see
 * them and be able to turn them off. Making a new one needs the plan.
 */

const revoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/projects/actions", () => ({
  createShareLinkAction: async () => ({}),
  setVisibilityAction: async () => ({}),
  revokeShareLinkAction: async (_state: object, form: FormData) => {
    revoke(form.get("id"));
    return {};
  },
}));

import { ShareLinks } from "@/components/projects/portfolio-controls";
import { I18nProvider } from "@/i18n/provider";
import { clientMessages, getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";

const LINK = { id: "link-1", token: "abc", label: "Maple REIT bid", createdAt: "2026-11-01", lastViewedAt: null, viewCount: 2 };

function show({ paid, links = [LINK], published = true, lang = "en" }: { paid: boolean; links?: (typeof LINK)[]; published?: boolean; lang?: Locale }) {
  render(
    <I18nProvider lang={lang} messages={clientMessages(lang)}>
      <ShareLinks caseStudyId="project-1" links={links} paid={paid} published={published} siteBase="https://pmrfp.com" />
    </I18nProvider>,
  );
  return getDictionary(lang).portfolioClient.share;
}

beforeEach(() => revoke.mockReset());
afterEach(cleanup);

describe("private project links without a paid plan", () => {
  it.each(["en", "fr", "es"] as const)("still lists the links handed out, each with Turn off, and offers the plan for new ones (%s)", async (lang) => {
    const t = show({ paid: false, lang });
    expect(screen.getByText("Maple REIT bid")).toBeTruthy();
    expect(screen.queryByRole("button", { name: t.create })).toBeNull();
    expect(screen.getByRole("link", { name: t.upsellLink })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: t.off }));
    await waitFor(() => expect(revoke).toHaveBeenCalledWith("link-1"));
  });

  it("shows only the offer to a company that never made one", () => {
    const t = show({ paid: false, links: [] });
    expect(screen.queryByRole("heading", { name: t.title })).toBeNull();
    expect(screen.getByRole("link", { name: t.upsellLink })).toBeTruthy();
  });

  it("changes nothing for a paying member", () => {
    const t = show({ paid: true });
    expect(screen.getByRole("button", { name: t.create })).toBeTruthy();
    expect(screen.getByRole("button", { name: t.off })).toBeTruthy();
    expect(screen.queryByRole("link", { name: t.upsellLink })).toBeNull();
  });
});
