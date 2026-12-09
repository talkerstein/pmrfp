// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { CA_PROVINCES, US_STATE_NAMES } from "@/lib/geo";
import growth from "@/i18n/messages/growth";
import growthClient from "@/i18n/messages/growthClient";

// "Email me bids like this" on a tender that names no province or state
// (a federal notice): the visitor picks their own, in the tender's country only.

const state = vi.hoisted(() => ({ visitor: null as null | { country: "CA" | "US"; province: string | null } }));
vi.mock("@/components/geo/use-visitor-market", () => ({ useVisitorCountry: () => state.visitor }));
vi.mock("@/lib/digest/actions", () => ({ subscribeDigestAction: async () => ({}) }));
vi.mock("@/i18n/server", () => ({ getLang: () => "en", getT: (ns: string) => (ns === "growth" ? growth.en : {}) }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [{ slug: "roofing", name: "Roofing" }] }));

import { I18nProvider } from "@/i18n/provider";
import { BidAlertForm, type BidAlertFormProps } from "@/components/growth/bid-alert-form";
import { BidAlertBox } from "@/components/growth/bid-alert-box";

const CA = CA_PROVINCES.map((v) => ({ value: v, label: v }));

function renderForm(p: Partial<BidAlertFormProps>) {
  const props: BidAlertFormProps = {
    source: "bid-alert-rfp", lang: "en", country: "CA", province: "", trades: ["roofing"],
    title: "Email me bids like this, free", lead: "lead", privacy: "privacy", accountHref: null, accountLabel: "account", ...p,
  };
  return render(
    <I18nProvider lang="en" messages={{ growthClient: growthClient.en } as never}>
      <BidAlertForm {...props} />
    </I18nProvider>,
  );
}

const provinceSelect = (c: HTMLElement) => c.querySelector<HTMLSelectElement>('select[name="province"]');
const hiddenProvince = (c: HTMLElement) => c.querySelector<HTMLInputElement>('input[type="hidden"][name="province"]');

beforeEach(() => { state.visitor = null; });
afterEach(cleanup);

describe("BidAlertForm: the province picker", () => {
  it("a page with its own province keeps the hidden field and shows no picker (unchanged)", () => {
    const { container } = renderForm({ province: "Ontario" });
    expect(hiddenProvince(container)?.value).toBe("Ontario");
    expect(provinceSelect(container)).toBeNull();
  });

  it("a federal tender: one required picker with the country's provinces only, nothing picked", () => {
    const { container, getByText } = renderForm({ places: CA });
    const select = provinceSelect(container)!;
    expect(select.required).toBe(true);
    expect(select.value).toBe("");
    expect([...select.options].map((o) => o.value)).toEqual(["", ...CA_PROVINCES]);
    expect([...select.options].some((o) => US_STATE_NAMES.includes(o.value))).toBe(false);
    expect(hiddenProvince(container)).toBeNull();
    expect(getByText("Province")).toBeTruthy();
    // Still one email field and an explicit consent box (CASL).
    expect(container.querySelectorAll('input[type="email"]')).toHaveLength(1);
    expect(container.querySelector<HTMLInputElement>('input[name="consent"]')?.required).toBe(true);
  });

  it("prefills the visitor's own province when they are in the same country", () => {
    state.visitor = { country: "CA", province: "Alberta" };
    const { container } = renderForm({ places: CA });
    expect(provinceSelect(container)!.value).toBe("Alberta");
  });

  it("never prefills across countries, and a U.S. tender lists states", () => {
    state.visitor = { country: "US", province: "Texas" };
    expect(provinceSelect(renderForm({ places: CA }).container)!.value).toBe("");
    cleanup();
    state.visitor = { country: "CA", province: "Ontario" };
    const us = renderForm({ country: "US", places: US_STATE_NAMES.map((v) => ({ value: v, label: v })) });
    expect(provinceSelect(us.container)!.value).toBe("");
    expect(us.getByText("State")).toBeTruthy();
  });
});

type FormEl = ReactElement<BidAlertFormProps>;
const formOf = (el: ReactElement | null) => (el as ReactElement<{ children: FormEl }> | null)?.props.children.props;

describe("BidAlertBox: which place it offers", () => {
  it("no province and no country: no box, as before", async () => {
    expect(await BidAlertBox({ source: "rfp", province: null })).toBeNull();
    expect(await BidAlertBox({ source: "rfp", province: "Canada" })).toBeNull();
  });

  it("no province but a Canadian tender: asks for the province, Canadian ones only", async () => {
    const form = formOf(await BidAlertBox({ source: "rfp", province: null, country: "CA", trades: ["Roofing"] }));
    expect(form).toMatchObject({ source: "bid-alert-rfp", country: "CA", province: "", trades: ["roofing"] });
    expect(form!.places!.map((p) => p.value)).toEqual([...CA_PROVINCES]);
    expect(form!.lead).toBe("Open roofing bids in your province and recent awards, in the free weekly email.");
  });

  it("a U.S. federal tender asks for the state", async () => {
    const form = formOf(await BidAlertBox({ source: "rfp", province: "", country: "US" }));
    expect(form!.places!.map((p) => p.value)).toEqual([...US_STATE_NAMES]);
    expect(form!.lead).toBe("Open bids in your state and recent awards, in the free weekly email.");
  });

  it("the page's own province always wins over the country", async () => {
    const form = formOf(await BidAlertBox({ source: "rfp", province: "QC", country: "US" }));
    expect(form).toMatchObject({ country: "CA", province: "Quebec" });
    expect(form!.places).toBeUndefined();
  });
});

describe("wiring", () => {
  it("the tender page gives public tenders their country", () => {
    const page = readFileSync("src/app/[lang]/(v3)/rfps/[slug]/page.tsx", "utf8");
    expect(page).toMatch(/<BidAlertBox\s+source="rfp"\s+province=\{related\.area \?\? teaser\.province\}\s+country=\{isPublicTender \? publicTenderCountry\(teaser\.slug\) : null\}/);
  });

  it("the words exist in every language", () => {
    for (const l of ["en", "fr", "es"] as const) {
      expect(growth[l].bidAlert.yourProvince).toBeTruthy();
      expect(growth[l].bidAlert.yourState).toBeTruthy();
    }
  });
});
