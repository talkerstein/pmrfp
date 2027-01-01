import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A town's listing page keeps its buttons and its question box until the closing day ends in that town. */
vi.mock("server-only", () => ({}));
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return { getLang: () => "en", getT: (ns: "townJobs") => getDictionary("en")[ns] };
});

import { TownAsideCtas, TownHeroCtas, TownListingBody } from "@/components/towns/jobs/listing";
import { AskQuestionForm } from "@/components/towns/jobs/manage-forms";
import type { TownListing } from "@/lib/town-jobs/public-data";

const listing = (buyer_key: string) => ({
  post: {
    id: "r1", slug: "grass", title: "Grass cutting", summary: "Three parks.", scope: null, requirements: null, submission_instructions: null, budget_min: null, budget_max: null,
    deadline: "2026-12-31", question_deadline: null, city: null, province: null, status: "published", published_at: null, buyer_key, buyer_name: "Fixture Town", post_kind: "quote_request",
    official_url: null, official_portal: null, verified: true, contact_name: null, contact_email: null, contact_phone: null,
  },
  qa: [], addenda: [], history: [], sealed: null, award: null,
}) as unknown as TownListing;
const BC = "british-columbia/village-of-x", ONTARIO = "ontario/town-of-cobourg", NOVA_SCOTIA = "nova-scotia/town-of-truro";

const visitor = { signedIn: false, userId: null, organizationId: null };
const buttons = (key: string) => {
  const props = { listing: listing(key), respond: null, viewer: visitor, slug: "grass" };
  return [renderToStaticMarkup(<TownHeroCtas {...props} manageHref={null} />), renderToStaticMarkup(<TownAsideCtas {...props} />)];
};
function has(node: unknown, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((n) => has(n, type));
  return isValidElement(node) && (node.type === type || has((node.props as { children?: unknown }).children, type));
}
const canAsk = (key: string) => has(TownListingBody({ listing: listing(key), viewer: { signedIn: true, userId: "u1", organizationId: "o1" }, slug: "grass", manageHref: null }), AskQuestionForm);

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"] }));
afterEach(() => vi.useRealTimers());

describe("a town's listing on its closing evening", () => {
  it.each([
    ["2027-01-01T04:30:00Z", { [NOVA_SCOTIA]: false, [ONTARIO]: true, [BC]: true }], // 12:30 am in Halifax, 11:30 pm in Toronto
    ["2027-01-01T05:30:00Z", { [NOVA_SCOTIA]: false, [ONTARIO]: false, [BC]: true }], // 12:30 am in Toronto, 9:30 pm in Vancouver
    ["2027-01-01T08:30:00Z", { [NOVA_SCOTIA]: false, [ONTARIO]: false, [BC]: false }],
  ])("at %s", (now, open) => {
    vi.setSystemTime(new Date(now));
    for (const [key, isOpen] of Object.entries(open)) {
      for (const html of buttons(key)) {
        if (isOpen) expect(html, key).toContain("Create a free account to respond");
        else expect(html, key).toContain("This job is closed.");
      }
      expect(canAsk(key), key).toBe(isOpen);
    }
  });
});
