// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LIMITS, emptyRoom, type Room, type StoredRoom } from "@/lib/bid-room/model";
import { forgetSavers } from "@/lib/bid-room/saver";
import bidRoom from "@/i18n/messages/bidRoom";

vi.mock("next/navigation", () => ({ useParams: () => ({ lang: "en" }), useRouter: () => ({ refresh: () => {} }) }));

import { BidWorkspace, type HandInItem, type WorkspaceCopy } from "@/components/bid-room/workspace";

/** The page a member works in, clicked and typed in like a member would. */
const words = (lang: "en" | "fr" = "en"): WorkspaceCopy => {
  const t = bidRoom[lang];
  return { stage: t.stage, decide: t.decide, handIn: t.handIn, price: t.price, notes: t.notes, save: t.save, noticeTitle: t.handIn.notice, noticeNote: null, usualTitle: "Usually asked for in Ontario" };
};
const items: HandInItem[] = [
  { id: "insurance", from: "notice", label: "Liability insurance certificate", stated: "$5M", statedLang: "en" },
  { id: "forms", from: "usual", label: "The buyer's forms", explain: "Fill in every page." },
];
const band = { low: 154_000, high: 215_000, lines: { below: "BELOW", inside: "INSIDE", above: "ABOVE" } };

let posts: { slug: string; rev: number; room: Room }[] = [];
let reply: (post: { slug: string; rev: number; room: Room }) => Response;
const ok = (p: { rev: number }) => new Response(JSON.stringify({ ok: true, rev: p.rev + 1 }), { status: 200 });

beforeEach(() => {
  vi.useFakeTimers();
  forgetSavers();
  posts = [];
  reply = ok;
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const post = JSON.parse(init.body as string);
    posts.push(post);
    return reply(post);
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const show = (over: Partial<Parameters<typeof BidWorkspace>[0]> = {}) =>
  render(
    <BidWorkspace owner="u1" slug="roof" lang="en" initial={null} items={items} asks={null} band={band} copy={words()} signs={<p>signs</p>} prices={null} earlier={null} side={null} {...over} />,
  );
const wait = (ms = 3_000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const last = () => posts.at(-1)?.room;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const stored = (over: Partial<Room>, rev = 1): StoredRoom => ({ room: { ...emptyRoom(), ...over }, rev });

describe("working on a bid", () => {
  it("saves where they are, their call, what is ready, their price and their notes, without a save button", async () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Pricing" }));
    fireEvent.click(screen.getByRole("button", { name: "I'm bidding" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Liability insurance/ }));
    type(screen.getByLabelText("Your price, before tax"), "$188,500");
    type(screen.getByRole("textbox", { name: "Your notes" }), "Called Dave.");
    await wait();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ slug: "roof", rev: 0, room: { stage: "pricing", decision: "go", ticks: ["insurance"], price: 188_500, notes: "Called Dave.", done: 1, total: 2 } });
    expect(screen.getByRole("status").textContent).toBe("Saved");
    expect(screen.queryByRole("button", { name: /^save/i })).toBeNull();
    expect(screen.getByText("1 of 2 ready")).toBeTruthy();
  });

  it("opens with what was saved before, and unticks and changes its mind", async () => {
    show({ initial: stored({ stage: "pricing", decision: "go", ticks: ["insurance"], price: 200_000, notes: "Old note" }, 4) });
    expect((screen.getByRole("radio", { name: "Pricing" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("button", { name: "I'm bidding" }).getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByLabelText("Your price, before tax") as HTMLInputElement).value).toBe("200,000");
    fireEvent.click(screen.getByRole("button", { name: "I'm bidding" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Liability insurance/ }));
    await wait();
    expect(posts[0]).toMatchObject({ rev: 4, room: { decision: null, ticks: [], notes: "Old note", done: 0 } });
    expect(screen.getByRole("button", { name: "I'm bidding" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("has nothing left to decide once the job is over, and says well done for a win", async () => {
    show({ signs: null, initial: stored({ stage: "sent" }) });
    expect(screen.queryByText("Should you bid?")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Won" }));
    expect(screen.getByRole("link", { name: "Add it to my projects" }).getAttribute("href")).toBe("/dashboard/projects/new");
    await wait();
    expect(last()?.stage).toBe("won");
  });

  it("explains a line, and says in which language the notice speaks", () => {
    show();
    const row = screen.getByText("$5M");
    expect(row.getAttribute("lang")).toBe("en");
    expect(screen.getByText("Fill in every page.").closest("details")).toBeTruthy();
  });
});

describe("the price box", () => {
  const box = () => screen.getByLabelText("Your price, before tax") as HTMLInputElement;
  const said = () => document.getElementById(box().getAttribute("aria-describedby")!)!;

  it("holds the price against past contracts", async () => {
    show();
    for (const [typed, line] of [["100000", "BELOW"], ["188,500", "INSIDE"], ["300000", "ABOVE"]]) {
      type(box(), typed);
      expect(said().textContent).toBe(line);
    }
    fireEvent.blur(box());
    expect(box().value).toBe("300,000");
    await wait();
    expect(last()?.price).toBe(300_000);
  });

  it("says when it isn't a number, keeps what was typed, and saves nothing wrong", async () => {
    show({ initial: stored({ price: 500 }) });
    type(box(), "12k");
    fireEvent.blur(box());
    expect(box().value).toBe("12k");
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(said().textContent).toBe("Type a number, like 12500.");
    await wait();
    expect(posts).toHaveLength(0);
    type(box(), "");
    await wait();
    expect(last()?.price).toBeNull();
  });

  it("without past prices it says so instead of comparing", () => {
    show({ band: null, initial: stored({ price: 500 }) });
    expect(said().textContent).toContain("We don't have enough past prices");
  });

  it("reads a French price the French way", async () => {
    show({ lang: "fr", copy: words("fr") });
    type(screen.getByLabelText("Votre prix, avant taxes"), "188 500,50");
    await wait();
    expect(last()?.price).toBe(188_500.5);
  });
});

describe("their own list", () => {
  const add = (text: string) => {
    type(screen.getByLabelText("Add a line to your list"), text);
    fireEvent.submit(screen.getByLabelText("Add a line to your list").closest("form")!);
  };

  it("adds, ticks and removes a line", async () => {
    show();
    add("  Call   the supplier ");
    add("   ");
    expect(screen.getByText("0 of 3 ready")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Call the supplier" }));
    await wait();
    expect(last()).toMatchObject({ own: [{ text: "Call the supplier", done: true }], done: 1, total: 3 });
    fireEvent.click(screen.getByRole("button", { name: "Remove: Call the supplier" }));
    await wait();
    expect(last()?.own).toEqual([]);
  });

  it("stops at the most it can hold", () => {
    show({ initial: stored({ own: Array.from({ length: LIMITS.own }, (_, i) => ({ id: `o${i}`, text: `Line ${i}`, done: false })) }) });
    expect(screen.queryByLabelText("Add a line to your list")).toBeNull();
    expect(screen.getByText(/the most this list can hold \(20 lines\)/)).toBeTruthy();
  });
});

describe("when it can't be saved", () => {
  const bar = () => within(screen.getByRole("alert"));

  it("signed out: a sign-in link beside the page, not instead of it, then it saves", async () => {
    show();
    reply = () => new Response("{}", { status: 401 });
    type(screen.getByRole("textbox", { name: "Your notes" }), "Don't lose this");
    await wait();
    expect(screen.getByRole("status").textContent).toBe("");
    const signIn = bar().getByRole("link", { name: "Sign in" });
    expect([signIn.getAttribute("href"), signIn.getAttribute("target")]).toEqual(["/sign-in", "_blank"]);
    expect((screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement).value).toBe("Don't lose this");
    reply = ok;
    await act(async () => { fireEvent.click(bar().getByRole("button", { name: "Save again" })); });
    await wait(500);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(last()?.notes).toBe("Don't lose this");
  });

  it("the plan ended: says so and points at Trade Pro", async () => {
    show();
    reply = () => new Response(JSON.stringify({ error: "plan_required" }), { status: 403 });
    fireEvent.click(screen.getByRole("radio", { name: "Sent" }));
    await wait();
    expect(bar().getByRole("link", { name: "See Trade Pro" }).getAttribute("href")).toBe("/dashboard/billing");
  });

  it("changed on another phone: two versions, one tap", async () => {
    show({ initial: stored({ price: 100 }) });
    reply = () => new Response(JSON.stringify({ error: "changed", rev: 2, room: { ...emptyRoom(), price: 200, notes: "From the roof" } }), { status: 409 });
    type(screen.getByLabelText("Your price, before tax"), "300");
    await wait();
    expect(bar().getByText("This bid was changed on another screen.")).toBeTruthy();
    reply = ok;
    await act(async () => { fireEvent.click(bar().getByRole("button", { name: "Keep this one" })); });
    await wait(500);
    expect(posts.at(-1)).toMatchObject({ rev: 2, room: { price: 300, notes: "From the roof" } });
    expect((screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement).value).toBe("From the roof");
  });

  it("warns before the tab closes only when something would really be lost", async () => {
    const closing = () => {
      const e = new Event("beforeunload", { cancelable: true });
      act(() => { window.dispatchEvent(e); });
      return e.defaultPrevented;
    };
    show();
    expect(closing()).toBe(false);
    fireEvent.click(screen.getByRole("radio", { name: "Sent" }));
    // Still in the air: it finishes by itself (keepalive), and closing sends it at once.
    expect(closing()).toBe(false);
    await wait();
    expect(posts).toHaveLength(1);
    reply = () => new Response("{}", { status: 401 });
    fireEvent.click(screen.getByRole("radio", { name: "Won" }));
    await wait();
    expect(closing()).toBe(true);
  });

  it("saves what is waiting when the page is left", async () => {
    const { unmount } = show();
    type(screen.getByRole("textbox", { name: "Your notes" }), "Left in a hurry");
    unmount();
    await wait(10);
    expect(last()?.notes).toBe("Left in a hurry");
  });
});
