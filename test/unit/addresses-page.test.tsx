import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ live: true, count: vi.fn(), shorten: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/access/access", () => ({ requireRole: async () => ({ userId: "admin" }) }));
vi.mock("@/lib/d1/staging-config", () => ({ isVpsLiveCustomerAuth: () => mocks.live }));
vi.mock("@/lib/tracking/stored-addresses", () => ({ ADDRESSES_PER_PRESS: 150, countOldAddresses: mocks.count, shortenOldAddresses: mocks.shorten }));
vi.mock("@/i18n/server", async (original) => ({ ...await original<typeof import("@/i18n/server")>(), setLangFrom: async () => "en", getLang: () => "en" }));

import Page, { dynamic } from "@/app/[lang]/admin/analytics/addresses/page";
const show = async (done?: string) => renderToStaticMarkup(await Page({ params: Promise.resolve({}), searchParams: Promise.resolve({ done }) }));

beforeEach(() => { mocks.live = true; mocks.shorten.mockReset(); mocks.count.mockResolvedValue([{ name: "Page views", addresses: 12, rows: 34 }]); });

it("shows the number and a button, and changes nothing by being opened", async () => {
  const html = await show();
  expect(html).toContain("12");
  expect(html).toContain("34");
  expect(html).toContain("Shorten them for good");
  expect(mocks.shorten).not.toHaveBeenCalled();
});
it("has no button when nothing is left or the numbers can't be read", async () => {
  mocks.count.mockResolvedValue([{ name: "Page views", addresses: 0, rows: 0 }]);
  expect(await show("12")).not.toContain("<button");
  mocks.count.mockRejectedValue(new Error("down"));
  const html = await show("error");
  expect(html).not.toContain("<button");
  expect(html).toContain("nothing was changed");
});
it("exists only on the live server", async () => {
  mocks.live = false;
  await expect(show()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
});
it("is decided when it is opened, not when the site is built", () => {
  expect(dynamic).toBe("force-dynamic");
});
