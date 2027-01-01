import { text } from "node:stream/consumers";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerenderToNodeStream } from "react-dom/static";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding } from "@/lib/d1/contracts";
import { binding, CHATGPT, CLAUDE, FREE, MANAGER, newWorld, orgOf, PRO, proof, RIVAL, type World } from "./assistant-world";

/** What members see of the plugin on our own pages, and that nobody sees anything of it before it is open to them. */
const h = vi.hoisted(() => ({
  w: null as unknown as World,
  db: null as unknown as D1Binding,
  auth: null as unknown as D1Binding,
  trips: 0,
  down: false,
  viewer: "",
}));

vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh: () => {} }), useParams: () => ({}), usePathname: () => "/" }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsDatabase: (kind: string) => (kind === "auth" ? h.auth : h.db), vpsAppDatabase: () => h.db }));
vi.mock("@/lib/access/access", async (original) => {
  const session = async () => {
    const { readCustomerSession } = await import("../../workers/d1-api/customer-session");
    return readCustomerSession(binding(h.w.app), h.viewer);
  };
  return { ...(await original<object>()), getSession: session, requireRole: session };
});
vi.mock("@/lib/data/rfps", async (original) => ({ ...(await original<object>()), listRfps: async () => [...h.w.board.values()] }));

import { openConnection, redeemCode, connectionOf, noteUse, assistantUse } from "@/lib/assistant/connections";
import assistantWords from "@/i18n/messages/assistant";

const DAY = 86_400_000;
let MyBids: typeof import("@/app/[lang]/dashboard/saved-rfps/page").default;
let Settings: typeof import("@/app/[lang]/dashboard/settings/page").default;
let Privacy: typeof import("@/app/[lang]/(v3)/privacy/page").default;
let provided: (node: ReactNode) => ReactNode;
let draw: (node: ReactNode) => string;

beforeAll(async () => {
  vi.stubEnv("PMRFP_CUSTOMER_AUTH_SESSION_SECRET", "fixture-only sign-in secret, 32 characters and more");
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  MyBids = (await import("@/app/[lang]/dashboard/saved-rfps/page")).default;
  Settings = (await import("@/app/[lang]/dashboard/settings/page")).default;
  Privacy = (await import("@/app/[lang]/(v3)/privacy/page")).default;
  const { I18nProvider } = await import("@/i18n/provider");
  const { clientMessages } = await import("@/i18n/dictionaries");
  provided = (node) => createElement(I18nProvider, { lang: "en", messages: clientMessages("en") } as Parameters<typeof I18nProvider>[0], node);
  draw = (node) => renderToStaticMarkup(provided(node));
}, 180_000);
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => {
  const w = newWorld();
  const ask = () => { h.trips++; if (h.down) throw new Error("down"); };
  Object.assign(h, { w, trips: 0, down: false, viewer: PRO, db: binding(w.app, ask), auth: binding(w.auth, ask) });
  w.job(201, "roof", { title: "Fire station roof" });
  w.save(PRO, 201);
  w.save(FREE, 201);
});
afterEach(() => { vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", ""); h.w.app.close(); h.w.auth.close(); });

/** Connected `ago` days back, and used that day. */
async function connect(user: string, app = CLAUDE, ago = 0) {
  const { verifier, challenge } = proof();
  const db = binding(h.w.app);
  const at = Date.now() - ago * DAY;
  const code = await openConnection(db, { userId: user, app: app === CLAUDE ? "claude" : "chatgpt", ...app, challenge, stamp: "2026-11-01T10:00:00.000Z" }, at);
  const keys = (await redeemCode(db, { code: code!, client: app.client, returnTo: app.returnTo, verifier }, at))!;
  return { id: keys.access.split(".")[1], use: async () => noteUse(db, (await connectionOf(db, keys.access, at))!, true, at) };
}
const settings = async (query: { assistant?: string } = {}) => draw(await Settings({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(query) }));
const bids = async () => draw(await MyBids({ params: Promise.resolve({ lang: "en" }) }));
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const shown = (at = Date.now()) => new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date(at))).toLocaleDateString("en-CA", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

describe("Settings", () => {
  it("has one email box, showing what is saved", async () => {
    const box = async () => (await settings()).match(/<input type="checkbox"[^>]*>/g) ?? [];
    expect(await box()).toEqual([expect.stringContaining("checked")]);
    h.w.run("INSERT INTO notification_preferences(user_id,new_rfps) VALUES(?,'off') ON CONFLICT(user_id) DO UPDATE SET new_rfps='off'", PRO);
    expect(await box()).toEqual([expect.not.stringContaining("checked")]);
  });

  it("explains the email box only when the box is there", async () => {
    const about = "This box controls our emails about work";
    expect(words(await settings())).toContain(about);
    h.down = true;
    const html = await settings();
    expect(html).not.toContain('type="checkbox"');
    expect(words(html)).toContain("We couldn't check your email setting right now.");
    expect(words(html)).not.toContain(about);
  });

  it("offers to connect one, with our exact address for both apps", async () => {
    const html = await settings();
    const link = new URL(/href="(https:\/\/claude\.ai\/[^"]+)"/.exec(html)![1].replace(/&amp;/g, "&"));
    expect(`${link.origin}${link.pathname}`).toBe("https://claude.ai/customize/connectors");
    expect(Object.fromEntries(link.searchParams)).toEqual({ modal: "add-custom-connector", connectorName: "PMRFP", connectorUrl: "https://pmrfp.com/api/mcp" });
    expect(words(html)).toContain("https://pmrfp.com/api/mcp");
    expect(words(html)).toContain("Not every ChatGPT plan has that button.");
    expect(html).not.toContain("/api/mcp/disconnect");
  });

  it("tells a company without Trade Pro which half it gets, and nobody else", async () => {
    const said = "Past prices, and changes to your stage, price, checklist or notes, are part of Trade Pro.";
    expect(words(await settings())).not.toContain(said);
    h.w.plan(PRO, null);
    expect(words(await settings())).toContain(said);
    h.w.plan(PRO, "pro");
    h.w.run("UPDATE organizations SET status='suspended' WHERE id=?", orgOf(PRO));
    expect(words(await settings())).toContain(said);
  });

  it("lists the member's own, each with its Disconnect", async () => {
    const claude = await connect(PRO);
    await claude.use();
    const chat = await connect(PRO, CHATGPT);
    await connect(RIVAL);
    const html = await settings();
    expect(words(html)).toContain(`Claude Connected on ${shown()}. Last used on ${shown()}.`);
    expect(words(html)).toContain(`ChatGPT Connected on ${shown()}. Not used yet.`);
    expect(html.match(/<form[^>]*method="post"[^>]*>|<form[^>]*action="\/api\/mcp\/disconnect"[^>]*>/g)).toHaveLength(2);
    const forms = [...html.matchAll(/<form[^>]*action="\/api\/mcp\/disconnect"[^>]*>(.*?)<\/form>/g)].map((m) => Object.fromEntries([...m[1].matchAll(/name="(\w+)" value="([^"]*)"/g)].map((f) => [f[1], f[2]])));
    expect(forms.sort((a, b) => a.id.localeCompare(b.id))).toEqual([claude.id, chat.id].sort().map((id) => ({ id, owner: PRO, lang: "en" })));
    expect(html).toContain(`aria-label="Disconnect Claude, connected on ${shown()}"`);
  });

  it("says when it couldn't check, and when Disconnect didn't work", async () => {
    await connect(PRO);
    expect(words(await settings())).not.toContain("We couldn't confirm that.");
    expect(words(await settings({ assistant: "failed" }))).toContain("We couldn't confirm that. If it's still listed here, press Disconnect again.");
    h.down = true;
    expect(words(await settings())).toContain("We couldn't check what's connected right now.");
  });
});

describe("My bids", () => {
  it("says once how to connect one, and says out loud for a week that one was connected", async () => {
    expect(words(await bids())).toContain("You can ask Claude or ChatGPT about these bids. Connect it in Settings");
    await connect(PRO, CHATGPT, 0);
    expect(words(await bids())).toContain(`ChatGPT was connected to your bids on ${shown()}. Wasn't that you? Disconnect it in Settings`);
    // A second one, right after the member's own: that is the one somebody else would hope they miss.
    await connect(PRO, CLAUDE, 0);
    const said = words(await bids());
    for (const app of ["Claude", "ChatGPT"]) expect(said).toContain(`${app} was connected to your bids on ${shown()}.`);
  });

  it("then says nothing more, and an outage of that one read never costs the page", async () => {
    // Older than the plugin itself would be cut off by its date, so the week is made to pass on this side.
    await connect(PRO);
    vi.useFakeTimers({ now: Date.now() + 9 * DAY, toFake: ["Date"] });
    try {
      expect(await bids()).not.toContain("data-assistant");
    } finally {
      vi.useRealTimers();
    }
    h.w.auth.exec("DELETE FROM _auth_native_authority");
    const html = await bids();
    expect(html).not.toContain("data-assistant");
    expect(words(html)).toContain("Fire station roof");
  });
});

describe("before it is open to a member", () => {
  it("their pages say nothing of it and ask the database nothing more", async () => {
    h.viewer = FREE;
    for (const html of [await settings(), await bids()]) expect(html).not.toMatch(/Claude|ChatGPT|api\/mcp|assistant/);
    h.trips = 0;
    await settings();
    // The one read is the member's own email setting, which the page shows with or without the plugin.
    expect(h.trips).toBe(1);
  });

  it("nor do a manager's, even once every trade can connect", async () => {
    vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", "http://127.0.0.1:3999");
    h.viewer = MANAGER;
    expect(await settings()).not.toMatch(/Claude|api\/mcp/);
    h.viewer = FREE;
    expect(await settings()).toContain("/api/mcp");
  });

  it("the privacy policy gets its section the day members can connect", async () => {
    // Its footer waits for something, so this one is drawn as a stream.
    const page = async () => text((await prerenderToNodeStream(provided(await Privacy({ params: Promise.resolve({ lang: "en" }) })))).prelude);
    const headings = (html: string) => [...html.matchAll(/<h2[^>]*>(.*?)<\/h2>/g)].map((m) => words(m[1]).trim());
    const before = await page();
    expect(words(before)).not.toContain("If You Connect Claude or ChatGPT");
    vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", "http://127.0.0.1:3999");
    const after = await page();
    expect(words(after)).toContain("If You Connect Claude or ChatGPT");
    expect(words(after)).toContain("Anthropic (Claude) or OpenAI (ChatGPT) then holds what it received");
    // The numbers in front of the sections still run on.
    expect(headings(after)).toHaveLength(headings(before).length + 1);
    const numbers = headings(after).flatMap((s) => /^(\d+)\b/.exec(s)?.[1] ?? []).map(Number);
    expect(numbers).toEqual(numbers.map((_, i) => i + 1));
  });
});

it("the count for /admin/analytics is members and weeks, nobody by name", async () => {
  await (await connect(PRO)).use();
  await (await connect(PRO, CHATGPT)).use();
  await connect(RIVAL);
  const use = await assistantUse(binding(h.w.app));
  expect(use).toMatchObject({ members: 2, regulars: 0 });
  expect(use.weeks.at(-1)?.members).toBe(1);
  expect(JSON.stringify(use)).not.toMatch(new RegExp(`${PRO}|claude|example`, "i"));
});

it("the words are complete in all three languages, with the same blanks to fill", () => {
  const lines = (v: unknown, at = ""): [string, string][] => (typeof v === "string" ? [[at, v]] : Object.entries(v as object).flatMap(([k, x]) => lines(x, `${at}.${k}`)));
  const blanks = (s: string) => [...s.matchAll(/\{\w+\}/g)].map(String).sort().join(" ");
  const en = lines(assistantWords.en);
  for (const lang of ["fr", "es"] as const) {
    const theirs = new Map(lines(assistantWords[lang]));
    expect([...theirs.keys()]).toEqual(en.map(([at]) => at));
    for (const [at, line] of en) {
      expect(blanks(theirs.get(at)!), `${lang}${at}`).toBe(blanks(line));
      if (line.length > 12) expect(theirs.get(at), `${lang}${at}`).not.toBe(line);
    }
  }
});
