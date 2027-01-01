// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Found Jan 1, 2027: major-project pages, the Follow buttons and the trial
 * banner looked for the old sign-in cookie ("sb-...-auth-token") before asking
 * the server anything. The live server signs people in with its own HttpOnly
 * cookie, which a page can't read, so members were treated as visitors. They
 * now ask /api/me like the header does (lib/auth/me-client). No test here sets
 * a cookie: a member must be recognised without one.
 */

const nav = vi.hoisted(() => ({ path: "/major-projects/new-hospital", search: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => {}, push: () => {} }),
  usePathname: () => nav.path,
  useParams: () => ({}),
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/lib/entitlement/actions", () => ({ startTrialAction: async () => {} }));

import { I18nProvider } from "@/i18n/provider";
import { clientMessages } from "@/i18n/dictionaries";
import { fetchMe, forgetMe, useForgetMeOnLeave } from "@/lib/auth/me-client";
import { ViewerAbout, ViewerCta, ViewerPro, type ViewerLabels } from "@/components/major-projects/viewer";
import { FollowButton, type FollowButtonLabels } from "@/components/follows/follow-button";
import { TrialBanner } from "@/components/trial/trial-banner";

type Answers = Record<string, unknown>;

/** Answers by address; anything not listed is a 404. */
function server(answers: Answers) {
  const f = vi.fn(async (url: string, init?: RequestInit) => {
    const key = `${init?.method === "POST" ? "POST " : ""}${String(url).split("?")[0]}`;
    if (!(key in answers)) return new Response("{}", { status: 404 });
    return new Response(JSON.stringify(await answers[key]), { status: 200 });
  });
  vi.stubGlobal("fetch", f);
  return (path: string) => f.mock.calls.filter(([u]) => String(u).split("?")[0] === path).length;
}

const wrap = (ui: React.ReactNode) => <I18nProvider lang="en" messages={clientMessages("en")}>{ui}</I18nProvider>;
const MEMBER = { signedIn: true, pro: true, visitor: false };
const VISITOR = { signedIn: false, pro: false, visitor: false };

let slug = 0;
beforeEach(() => {
  forgetMe();
  nav.search = "";
  slug++;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a major project page", () => {
  const labels = new Proxy({ evidence: {} }, { get: (t, k) => (k in t ? (t as Record<PropertyKey, unknown>)[k] : String(k)) }) as unknown as ViewerLabels;
  const path = () => `/api/major-projects/p-${slug}/viewer`;
  const page = () => render(wrap(<><ViewerAbout slug={`p-${slug}`} labels={labels} /><ViewerPro slug={`p-${slug}`} labels={labels} /></>));

  it("shows a member the size and timeline, and a Trade Pro member the contractor and bid list", async () => {
    const calls = server({
      "/api/me": MEMBER,
      [path()]: {
        signedIn: true,
        member: { statusDate: null, statusRaw: null, size: "12 storeys", timeline: "2027 to 2029", evidence: null, caveats: null, trades: [], open: [], awards: [] },
        pro: { generalContractor: "Acme Builders", bidListUrl: "https://example.com/bids", bidRoute: null },
      },
    });
    page();
    expect(await screen.findByText("12 storeys")).toBeTruthy();
    expect(screen.getByText("2027 to 2029")).toBeTruthy();
    expect(screen.getByText("Acme Builders")).toBeTruthy();
    expect(screen.getByText("example.com/bids")).toBeTruthy();
    expect(calls(path())).toBe(1);
  });

  it("unlocks when the trial was started from this very page a moment ago", async () => {
    const viewer = (pro: object | null) => ({ signedIn: true, member: null, pro });
    server({ "/api/me": MEMBER, [path()]: viewer(null) });
    const before = page();
    await act(async () => { await fetchMe(); });
    before.unmount();
    window.history.replaceState(null, "", "?trial=started");
    const calls = server({ "/api/me": MEMBER, [path()]: viewer({ generalContractor: "Acme Builders", bidListUrl: null, bidRoute: null }) });
    page();
    expect(await screen.findByText("Acme Builders")).toBeTruthy();
    expect(calls(path())).toBe(1); // both parts of the page share the new answer
    window.history.replaceState(null, "", "/");
  });

  it("offers Trade Pro only to someone who can use it and doesn't have it", async () => {
    const cta = () => <ViewerCta slug={`p-${slug}`} source="projects" returnTo="/" href="/sign-up" trialLabel="Start free trial" paidLabel="Start Trade Pro" plansHref="/pricing" plansLabel="See plans" trialsOpen={false} />;
    const button = () => render(wrap(
      <><div data-panel="locked">The contractor is for Trade Pro</div><div data-panel="trade-pro">Get told when it moves {cta()}</div><p>The rest of the page</p></>,
    ));
    const visible = (text: RegExp) => getComputedStyle(screen.getByText(text)).display !== "none";
    const answer = (offer: object | null) => ({ "/api/me": MEMBER, [path()]: { signedIn: true, member: null, pro: null, offer } });
    server(answer(null));
    const first = button();
    expect(screen.getByText("Start Trade Pro")).toBeTruthy(); // the page as built, before anyone is recognised
    expect(visible(/contractor is for Trade Pro/) && visible(/Get told/)).toBe(true);
    await waitFor(() => expect(screen.queryByText("Start Trade Pro")).toBeNull());
    expect(visible(/contractor is for Trade Pro/) || visible(/Get told/)).toBe(false);
    expect(visible(/rest of the page/)).toBe(true);
    first.unmount();
    slug++;
    server(answer({ mode: "paid", href: "/dashboard/billing" }));
    button();
    await waitFor(() => expect(screen.getByText("Start Trade Pro").getAttribute("href")).toBe("/dashboard/billing"));
    expect(document.querySelector("style")).toBeNull(); // nothing hides the panels (jsdom keeps the first page's removed rule)
  });

  it("asks a visitor's browser nothing beyond /api/me", async () => {
    const calls = server({ "/api/me": VISITOR });
    page();
    await act(async () => { await fetchMe(); });
    expect(calls("/api/me")).toBe(1);
    expect(calls(path())).toBe(0);
  });
});

describe("the Follow button", () => {
  const t = new Proxy({} as Record<string, string>, { get: (_, k) => (k === "followers" ? undefined : String(k)) }) as unknown as FollowButtonLabels;
  const button = () => render(<FollowButton buyerKey="ontario/cobourg" signUpHref="#sign-up" manageHref="/m" upgradeHref="/u" labels={t} />);

  it("shows a member who follows the town that they follow it", async () => {
    server({ "/api/me": MEMBER, "/api/follows": { signedIn: true, canFollow: true, keys: ["ontario/cobourg"], usage: null } });
    button();
    await waitFor(() => expect(screen.getByRole("button", { name: "unfollowAria" })).toBeTruthy());
  });

  it("doesn't ask about follows for a visitor", async () => {
    const calls = server({ "/api/me": VISITOR });
    button();
    expect(await screen.findByText("signUp")).toBeTruthy();
    expect(calls("/api/follows")).toBe(0);
  });

  it("still treats a member as a member when their follows can't be read", async () => {
    // No answer listed for reading /api/follows, so it fails; following still works.
    const calls = server({ "/api/me": MEMBER, "POST /api/follows": { ok: true, following: true, usage: null } });
    const labels = { ...Object.fromEntries(["follow", "following", "unfollow", "followAria", "unfollowAria", "followed", "signUp", "manage"].map((k) => [k, k])), followers: { one: "{n} follower", other: "{n} followers" } } as unknown as FollowButtonLabels;
    render(<FollowButton buyerKey="ontario/cobourg" signUpHref="#sign-up" manageHref="/m" upgradeHref="/u" labels={labels} followers={4} />);
    await waitFor(() => expect(calls("/api/follows")).toBe(1));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(screen.queryByText("signUp")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "followAria" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "unfollowAria" })).toBeTruthy());
    expect(window.location.hash).toBe("");
    expect(screen.getByText("4 followers")).toBeTruthy(); // they may be one of the 4 already
  });

  it("doesn't unfollow when someone who already follows taps before the answer arrives", async () => {
    let answer!: (v: unknown) => void;
    const calls = server({
      "/api/me": new Promise((r) => { answer = r; }),
      "/api/follows": { signedIn: true, canFollow: true, keys: ["ontario/cobourg"], usage: null },
    });
    button();
    fireEvent.click(screen.getByRole("button", { name: "followAria" }));
    await act(async () => { answer(MEMBER); });
    await waitFor(() => expect(screen.getByRole("button", { name: "unfollowAria" })).toBeTruthy());
    expect(calls("/api/follows")).toBe(1); // the read only, nothing changed
  });

  it("keeps a visitor's click made before /api/me answers", async () => {
    let answer!: (v: unknown) => void;
    server({ "/api/me": new Promise((r) => { answer = r; }) });
    button();
    fireEvent.click(screen.getByRole("button", { name: "followAria" }));
    expect(window.location.hash).toBe("");
    await act(async () => { answer(VISITOR); });
    await waitFor(() => expect(window.location.hash).toBe("#sign-up"));
    window.location.hash = "";
  });

  it("keeps a member's click made before the answers arrive", async () => {
    let answer!: (v: unknown) => void;
    const calls = server({
      "/api/me": new Promise((r) => { answer = r; }),
      "/api/follows": { signedIn: true, canFollow: true, keys: [], usage: null },
      "POST /api/follows": { ok: true, following: true, usage: null },
    });
    button();
    fireEvent.click(screen.getByRole("button", { name: "followAria" }));
    await act(async () => { answer(MEMBER); });
    await waitFor(() => expect(screen.getByRole("button", { name: "unfollowAria" })).toBeTruthy());
    expect(calls("/api/follows")).toBe(2); // one read, one follow
    expect(window.location.hash).toBe("");
  });
});

describe("the trial banner", () => {
  const banner = { kind: "active", tone: "normal", title: "Trial day 3 of 14", detail: "", lostHead: "", lost: [], plansLabel: "Plans", upgradeLabel: "Upgrade" };

  it("doesn't ask about a trial for a visitor", async () => {
    nav.path = `/v-${slug}`;
    const calls = server({ "/api/me": VISITOR, "/api/trial/state": { banner } });
    render(wrap(<TrialBanner />));
    await act(async () => { await fetchMe(); });
    expect(calls("/api/trial/state")).toBe(0);
    expect(screen.queryByText("Trial day 3 of 14")).toBeNull();
  });

  it("shows for a member on a trial", async () => {
    nav.path = `/m-${slug}`;
    server({ "/api/me": MEMBER, "/api/trial/state": { banner } });
    render(wrap(<TrialBanner />));
    expect(await screen.findByText("Trial day 3 of 14")).toBeTruthy();
  });

  it("shows right after the trial starts, on the page they never left", async () => {
    nav.path = `/s-${slug}`;
    server({ "/api/me": MEMBER, "/api/trial/state": { banner: null } });
    const view = render(wrap(<TrialBanner />));
    await act(async () => { await fetchMe(); });
    expect(screen.queryByText("Trial day 3 of 14")).toBeNull();
    server({ "/api/me": MEMBER, "/api/trial/state": { banner } });
    nav.search = "trial=started";
    view.rerender(wrap(<TrialBanner />));
    expect(await screen.findByText("Trial day 3 of 14")).toBeTruthy();
  });

  it("never shows one account's trial to the next account", async () => {
    nav.path = `/a-${slug}`;
    server({ "/api/me": MEMBER, "/api/trial/state": { banner } });
    const view = render(wrap(<TrialBanner />));
    await screen.findByText("Trial day 3 of 14");
    forgetMe(); // what leaving a sign-in or sign-out screen does
    server({ "/api/me": MEMBER, "/api/trial/state": { banner: null } });
    nav.path = `/b-${slug}`;
    view.rerender(wrap(<TrialBanner />));
    await waitFor(() => expect(screen.queryByText("Trial day 3 of 14")).toBeNull());
  });

  it("asks nothing at all inside another company's website", async () => {
    nav.path = "/embed/company/acme";
    const calls = server({ "/api/me": MEMBER, "/api/trial/state": { banner } });
    render(wrap(<TrialBanner />));
    await act(async () => { await Promise.resolve(); });
    expect(calls("/api/me")).toBe(0);
  });
});

describe("after signing in or out without a full page load", () => {
  function Form() {
    useForgetMeOnLeave();
    return null;
  }

  it("leaving the form asks /api/me again", async () => {
    server({ "/api/me": VISITOR });
    const form = render(<Form />);
    expect((await fetchMe()).signedIn).toBe(false);
    server({ "/api/me": MEMBER });
    expect((await fetchMe()).signedIn).toBe(false); // one answer per page load
    form.unmount();
    expect((await fetchMe()).signedIn).toBe(true);
  });
});

it("no browser component looks for a sign-in cookie", () => {
  const root = join(process.cwd(), "src", "components");
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  expect(files.length).toBeGreaterThan(100);
  expect(files.filter((f) => /auth-token/.test(readFileSync(join(root, f), "utf8")))).toEqual([]);
});
