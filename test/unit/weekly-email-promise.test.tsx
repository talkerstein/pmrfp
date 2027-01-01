// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CA_PROVINCES, US_STATE_NAMES } from "@/lib/geo";
import growth from "@/i18n/messages/growth";
import growthClient from "@/i18n/messages/growthClient";

/** While the weekly email isn't being sent, every box that signs people up for it says so, before and after. */
const state = vi.hoisted(() => ({ visitor: null as null | { country: "CA" | "US"; province: string | null }, sent: [] as FormData[] }));
vi.mock("@/components/geo/use-visitor-market", () => ({ useVisitorCountry: () => state.visitor }));
vi.mock("@/lib/digest/actions", () => ({ subscribeDigestAction: async (_: unknown, fd: FormData) => { state.sent.push(fd); return { ok: true, email: "sam@example.test" }; } }));
vi.mock("@/i18n/server", () => ({ getLang: () => "en", getT: (ns: string) => (ns === "growth" ? growth.en : {}) }));
vi.mock("@/lib/data/taxonomy", () => ({ getCategories: async () => [{ slug: "roofing", name: "Roofing" }, { slug: "hvac", name: "HVAC" }] }));

import { I18nProvider } from "@/i18n/provider";
import { BidAlertForm } from "@/components/growth/bid-alert-form";
import { BidAlertBox } from "@/components/growth/bid-alert-box";
import { DigestSignupForm, type DigestFormProps } from "@/components/growth/digest-signup";
import { DigestSignupBlock } from "@/components/growth/digest-signup-block";

const t = growthClient.en.digest;
const list = (names: readonly string[]) => names.map((v) => ({ value: v, label: v }));
const show = (node: React.ReactNode) => render(<I18nProvider lang="en" messages={{ growthClient: growthClient.en } as never}>{node}</I18nProvider>);
const long = (p: Partial<DigestFormProps> = {}) => (
  <DigestSignupForm source="board" lang="en" title="title" lead="lead" privacy="privacy" places={{ CA: list(CA_PROVINCES), US: list(US_STATE_NAMES) }} trades={[{ slug: "roofing", label: "Roofing" }, { slug: "hvac", label: "HVAC" }]} {...p} />
);
const short = (p: { started?: boolean } = {}) => (
  <BidAlertForm source="bid-alert-board" lang="en" country="CA" province="Ontario" trades={["roofing"]} title="title" lead="lead" privacy="privacy" accountHref={null} accountLabel="account" {...p} />
);
const fill = (b: string) => b.replace("{email}", "sam@example.test");
async function submit(c: HTMLElement) {
  await act(async () => { fireEvent.submit(c.querySelector("form")!); });
}

beforeEach(() => { state.visitor = null; state.sent = []; });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

describe.each([["the long form", long], ["the one-field box", short]] as const)("%s", (_name, form) => {
  it.each([["off", false], ["not passed", undefined]] as const)("weekly email %s: says it hasn't started, before and after signing up", async (_when, started) => {
    const { container } = show(form({ started }));
    expect(container.querySelector("[data-digest='not-started']")!.textContent).toBe(t.soon);
    await submit(container);
    expect(screen.getByRole("status").textContent).toContain(fill(t.sentBodySoon));
    expect(container.textContent).not.toContain("The weekly email starts after you click it");
  });

  it("weekly email on: no such line", async () => {
    const { container } = show(form({ started: true }));
    expect(container.querySelector("[data-digest='not-started']")).toBeNull();
    await submit(container);
    expect(screen.getByRole("status").textContent).toContain(fill(t.sentBody));
  });
});

describe("the server half reads the switch", () => {
  type Box = { props: { children: { props: { started?: boolean } } } };
  const startedOf = (el: unknown) => (el as Box).props.children.props.started;
  it.each([["", false], ["1", true]] as const)("WEEKLY_DIGEST_ENABLED=%j", async (env, started) => {
    vi.stubEnv("WEEKLY_DIGEST_ENABLED", env);
    expect(startedOf(await DigestSignupBlock({ source: "home" }))).toBe(started);
    expect(startedOf(await BidAlertBox({ source: "board", province: "Ontario" }))).toBe(started);
  });
});

describe("the page's filters are preselected", () => {
  const value = (c: HTMLElement, name: string) => c.querySelector<HTMLSelectElement>(`select[name="${name}"]`)!.value;
  it("they win over where the visitor is", () => {
    state.visitor = { country: "CA", province: "Ontario" };
    const { container } = show(long({ defaultCountry: "US", defaultProvince: "Texas", defaultTrades: ["hvac", "not-a-trade"] }));
    expect([value(container, "country"), value(container, "province")]).toEqual(["US", "Texas"]);
    expect([...container.querySelectorAll<HTMLInputElement>('input[name="trades"]:checked')].map((i) => i.value)).toEqual(["hvac"]);
  });

  it("a country alone never keeps the other country's province", () => {
    state.visitor = { country: "CA", province: "Ontario" };
    expect(value(show(long({ defaultCountry: "US" })).container, "province")).toBe("");
    cleanup();
    expect(value(show(long({ defaultCountry: "CA" })).container, "province")).toBe("Ontario");
  });
});

it("one sentence for 'not started' in each language, on the server and in the browser", () => {
  for (const l of ["en", "fr", "es"] as const) {
    expect(growthClient[l].digest.soon).toBe(growth[l].digest.soon);
    expect(growthClient[l].digest.sentBodySoon).toContain("{email}");
  }
});
