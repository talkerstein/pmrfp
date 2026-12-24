// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { LIMITS, emptyRoom, type Room, type StoredRoom } from "@/lib/bid-room/model";
import { forgetSavers, type RoomSave } from "@/lib/bid-room/saver";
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

let posts: RoomSave[] = [];
let reply: (post: RoomSave) => Response;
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

const room = (over: Partial<Parameters<typeof BidWorkspace>[0]> = {}) => (
  <BidWorkspace owner="u1" slug="roof" lang="en" initial={null} items={items} asks={null} band={band} copy={words()} signs={<p>signs</p>} prices={null} earlier={null} side={null} {...over} />
);
const show = (over: Partial<Parameters<typeof BidWorkspace>[0]> = {}) => render(room(over));
const wait = (ms = 3_000) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const last = () => posts.at(-1)?.room;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const stored = (over: Partial<Room>, rev = 1): StoredRoom => ({ room: { ...emptyRoom(), ...over }, rev });
const notesBox = () => screen.getByRole("textbox", { name: "Your notes" }) as HTMLTextAreaElement;
/** What stands beside the headings, and what a screen reader is told. */
const marks = () => [...document.querySelectorAll(".br-mark")].map((m) => m.getAttribute("data-save"));
const spoken = () => screen.getByRole("status").textContent;

describe("working on a bid", () => {
  it("saves where they are, their call, what is ready, their price and their notes, without a save button", async () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Pricing" }));
    fireEvent.click(screen.getByRole("button", { name: "I'm bidding" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Liability insurance/ }));
    type(screen.getByLabelText("Your price, before tax"), "$188,500");
    type(notesBox(), "Called Dave.");
    expect(marks()).toEqual(["saving"]);
    await wait();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ owner: "u1", slug: "roof", rev: 0, seq: 1, room: { stage: "pricing", decision: "go", ticks: ["insurance"], price: 188_500, notes: "Called Dave.", done: 1, total: 2 } });
    expect([marks(), spoken()]).toEqual([["saved"], "Saved"]);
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

  it("a slip of the finger doesn't leave the first few digits as the price, nor say Saved beside it", async () => {
    show({ initial: stored({ price: 500 }) });
    // They stop for a moment after 188: that much is saved.
    type(box(), "188");
    await wait();
    expect(last()?.price).toBe(188);
    type(box(), "188k");
    await wait();
    expect(last()?.price).toBe(500);
    expect([marks(), spoken()]).toEqual([[], ""]);
    // Fixed: now it is saved, and says so.
    type(box(), "188000");
    fireEvent.blur(box());
    await wait();
    expect(last()?.price).toBe(188_000);
    expect([box().value, marks(), spoken()]).toEqual(["188,000", ["saved"], "Saved"]);
  });

  it("still says Saved beside the notes while the price is wrong", async () => {
    show();
    type(box(), "abc");
    type(notesBox(), "Hello");
    await wait();
    expect([marks(), spoken()]).toEqual([["saved"], "Saved"]);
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
  const line = () => screen.getByLabelText("Add a line to your list") as HTMLInputElement;
  const add = (text: string) => {
    type(line(), text);
    fireEvent.submit(line().closest("form")!);
  };
  const own = () => last()?.own.map((o) => o.text);
  const nowhere = { name: "Your notes" };

  it("adds, ticks and removes a line", async () => {
    show();
    add("  Call   the supplier ");
    add("   ");
    expect(line().value).toBe("");
    expect(screen.getByText("0 of 3 ready")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "Call the supplier" }));
    await wait();
    expect(last()).toMatchObject({ own: [{ text: "Call the supplier", done: true }], done: 1, total: 3 });
    // Labels are not blanked out of a screen recording, words are: what they wrote may only stand in words.
    expect(document.querySelector('[aria-label*="supplier"], [title*="supplier"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove: Call the supplier" }));
    await wait();
    expect(last()?.own).toEqual([]);
  });

  it("takes a line they typed and forgot to add, when they go on with something else", async () => {
    show();
    act(() => line().focus());
    type(line(), "Measure the roof");
    act(() => screen.getByRole("textbox", nowhere).focus());
    expect(line().value).toBe("");
    await wait();
    expect(own()).toEqual(["Measure the roof"]);
  });

  it("leaves it alone while they look something up in another window, or reach for the Add button", async () => {
    show();
    act(() => line().focus());
    type(line(), "Call Dave at");
    // Another window or app: the box loses the keyboard, but stays the one they are in.
    fireEvent.blur(line());
    expect(line().value).toBe("Call Dave at");
    page("hidden");
    page("visible");
    expect(line().value).toBe("Call Dave at");
    type(line(), "Call Dave at 416");
    const button = screen.getByRole("button", { name: "Add" });
    act(() => button.focus());
    expect(line().value).toBe("Call Dave at 416");
    fireEvent.click(button);
    await wait();
    expect(own()).toEqual(["Call Dave at 416"]);
  });

  it("takes it along when the tab closes, once", async () => {
    show();
    type(line(), "Ask about parking");
    act(() => { window.dispatchEvent(new Event("beforeunload", { cancelable: true })); });
    act(() => { window.dispatchEvent(new Event("pagehide")); });
    // At once: there may be no later.
    expect(own()).toEqual(["Ask about parking"]);
    await wait();
    expect(posts).toHaveLength(1);
  });

  it("takes it along to another page of the site, and gives it back there", async () => {
    const { unmount } = show();
    type(line(), "Book the lift");
    unmount();
    await wait();
    expect(own()).toEqual(["Book the lift"]);
    show();
    expect(screen.getByRole("checkbox", { name: "Book the lift" })).toBeTruthy();
    expect(line().value).toBe("");
  });

  it("stops at the most it can hold", () => {
    show({ initial: stored({ own: Array.from({ length: LIMITS.own }, (_, i) => ({ id: `o${i}`, text: `Line ${i}`, done: false })) }) });
    expect(screen.queryByLabelText("Add a line to your list")).toBeNull();
    expect(screen.getByText(/the most this list can hold \(20 lines\)/)).toBeTruthy();
  });
});

describe("a slow phone: the page is there before its script", () => {
  const saved = stored({ stage: "looking", ticks: ["forms"], own: [{ id: "a", text: "Call Dave", done: false }, { id: "b", text: "Rent a lift", done: true }], price: 500, notes: "Monday." }, 4);
  const box = <T extends HTMLElement>(at: string) => document.querySelector<T>(at)!;
  /** The page as the server sent it, what they do in it, and then the script. */
  const arrive = (first: () => void) => {
    const container = document.body.appendChild(document.createElement("div"));
    container.innerHTML = renderToString(room({ initial: saved }));
    first();
    render(room({ initial: saved }), { container, hydrate: true });
  };

  it("keeps everything they did before it, and saves it", async () => {
    arrive(() => {
      box<HTMLInputElement>('.br-pill input[value="pricing"]').checked = true;
      box<HTMLInputElement>('[data-item="insurance"] input').checked = true;
      box<HTMLInputElement>('[data-item="forms"] input').checked = false;
      box<HTMLInputElement>('[data-own="a"] input').checked = true;
      box<HTMLInputElement>(".br-money input").value = "188500";
      box<HTMLInputElement>(".br-add input").value = "Measure the ro";
      box<HTMLTextAreaElement>(".br-notes").value = "Monday. Dave called back.";
    });
    await wait();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ rev: 4, room: { stage: "pricing", ticks: ["insurance"], own: [{ id: "a", done: true }, { id: "b", done: true }], price: 188_500, notes: "Monday. Dave called back." } });
    // The next tap redraws the page. Nothing goes back to how the server sent it.
    fireEvent.click(screen.getByRole("button", { name: "I'm bidding" }));
    await wait();
    expect([notesBox().value, box<HTMLInputElement>(".br-money input").value, box<HTMLInputElement>(".br-add input").value]).toEqual(["Monday. Dave called back.", "188500", "Measure the ro"]);
    expect((screen.getByRole("radio", { name: "Pricing" }) as HTMLInputElement).checked).toBe(true);
    expect(last()).toMatchObject({ decision: "go", stage: "pricing", ticks: ["insurance"], price: 188_500 });
    // The line they were in the middle of is still theirs to finish.
    fireEvent.submit(box<HTMLFormElement>(".br-add"));
    await wait();
    expect(last()?.own.map((o) => o.text)).toEqual(["Call Dave", "Rent a lift", "Measure the ro"]);
  });

  it("saves nothing when they did nothing", async () => {
    arrive(() => {});
    await wait(20_000);
    expect(posts).toHaveLength(0);
    expect([marks(), spoken(), notesBox().value]).toEqual([[], "", "Monday."]);
  });

  it("asks the browser not to fill in what was there on an earlier visit", () => {
    show({ initial: saved });
    const open = [...document.querySelectorAll<HTMLInputElement>(".br input, .br textarea")].filter((el) => el.getAttribute("autocomplete") !== "off");
    expect(open).toEqual([]);
    // Chrome and Safari ask the form around a textarea, not the textarea.
    expect(notesBox().form?.getAttribute("autocomplete")).toBe("off");
  });
});

/** The tab goes out of sight, or comes back. */
function page(state: "hidden" | "visible") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  act(() => { document.dispatchEvent(new Event("visibilitychange")); });
}

describe("when it can't be saved", () => {
  const bar = () => within(screen.getByRole("alert"));
  /** The second try comes three seconds after the first. */
  const twoTries = () => wait(6_000);

  it("signed out: a sign-in link beside the page, not instead of it, then it saves", async () => {
    show();
    reply = () => new Response("{}", { status: 401 });
    type(notesBox(), "Don't lose this");
    await wait(2_000);
    // The server can say so by mistake. One time is not worth a warning.
    expect(posts).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    await twoTries();
    expect(spoken()).toBe("");
    const signIn = bar().getByRole("link", { name: "Sign in" });
    expect([signIn.getAttribute("href"), signIn.getAttribute("target")]).toEqual(["/sign-in", "_blank"]);
    expect(notesBox().value).toBe("Don't lose this");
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
    expect(notesBox().value).toBe("From the roof");
  });

  it("lines from another phone come in while they type: the cursor stays where it was", async () => {
    const elsewhere = (notes: string) => () => new Response(JSON.stringify({ error: "changed", rev: 2, room: { ...emptyRoom(), notes } }), { status: 409 });
    show({ initial: stored({ notes: "Roof" }) });
    const box = notesBox();
    box.focus();
    type(box, "Roof is soft");
    box.setSelectionRange(4, 7);
    reply = (p) => (posts.length === 1 ? elsewhere("Call Dave\nRoof\nGate code 12")() : ok(p));
    await wait();
    expect(box.value).toBe("Call Dave\nRoof is soft\nGate code 12");
    expect(box.value.slice(box.selectionStart, box.selectionEnd)).toBe(" is");
    expect(last()?.notes).toBe(box.value);
    expect(screen.queryByRole("alert")).toBeNull();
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
    await twoTries();
    expect(closing()).toBe(true);
  });

  it("saves what is waiting when the page is left, or goes out of sight", async () => {
    const { unmount } = show();
    type(notesBox(), "Another app");
    page("hidden");
    expect(last()?.notes).toBe("Another app");
    page("visible");
    await wait();
    type(notesBox(), "Left in a hurry");
    unmount();
    await wait(10);
    expect(last()?.notes).toBe("Left in a hurry");
  });
});
