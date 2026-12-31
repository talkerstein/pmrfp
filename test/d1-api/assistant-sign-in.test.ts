import { auth as signIn, Client, StreamableHTTPClientTransport, type OAuthClientProvider } from "@modelcontextprotocol/client";
import { NextRequest } from "next/server";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { D1Binding } from "@/lib/d1/contracts";
import { binding, CHATGPT, CLAUDE, CLAUDE_CODE, FREE, MANAGER, newWorld, orgOf, PRO, proof, RIVAL, TWO, type World } from "./assistant-world";

/**
 * Connecting Claude or ChatGPT to a member's account, from the outside: the
 * site's own front door, the routes and the Allow page as they run live, the
 * real SQL, and the official client kit where an app would be.
 */
const h = vi.hoisted(() => ({
  w: null as unknown as World,
  db: null as unknown as D1Binding,
  auth: null as unknown as D1Binding,
  before: null as null | ((sql: string) => void | Promise<void>),
  limit: { status: 204 } as unknown,
  counted: [] as [string, string | null][],
  /** Where the switch stands, when it isn't where it ships. */
  stage: null as null | "off" | "members",
  /** Who is signed in to the website. */
  viewer: null as string | null,
  jar: new Map<string, string>(),
  lang: "en",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (name: string) => (h.jar.has(name) ? { name, value: h.jar.get(name) } : undefined), getAll: () => [] }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn, revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsDatabase: (kind: string) => (kind === "auth" ? h.auth : h.db), vpsAppDatabase: () => h.db }));
vi.mock("@/lib/d1/staging-rate-limit", async (original) => ({ ...(await original<object>()), checkStagingRateLimit: async (bucket: string, who: string | null) => { h.counted.push([bucket, who]); return who ? h.limit : { status: 503 }; } }));
vi.mock("@/lib/assistant/apps", async (original) => {
  const real = await original<typeof import("@/lib/assistant/apps")>();
  const stage = () => h.stage ?? real.assistantStage();
  return { ...real, assistantStage: stage, assistantOpenTo: (company: string, at = stage()) => real.assistantOpenTo(company, at) };
});
vi.mock("@/lib/access/access", async (original) => ({
  ...(await original<object>()),
  getSession: async () => {
    if (!h.viewer) return null;
    const { readCustomerSession } = await import("../../workers/d1-api/customer-session");
    return readCustomerSession(h.db, h.viewer);
  },
}));
vi.mock("@/lib/auth/actions", () => ({ signOutAction: async () => {} }));
// React keeps the page's language per request. A test has no request.
vi.mock("@/i18n/server", async () => {
  const { getDictionary } = await import("@/i18n/dictionaries");
  return { getLang: () => h.lang, getT: (ns: string) => (getDictionary(h.lang as "en") as unknown as Record<string, unknown>)[ns], setLangFrom: async (params: Promise<{ lang?: string }>) => (h.lang = (await params).lang ?? "en") };
});

import AllowPage from "@/app/[lang]/(auth)/connect/assistant/page";
import { DELETE, GET, POST } from "@/app/api/mcp/route";
import { POST as allowRoute } from "@/app/api/mcp/allow/route";
import { GET as authorizeRoute } from "@/app/api/mcp/authorize/route";
import { POST as disconnectRoute } from "@/app/api/mcp/disconnect/route";
import { GET as metadataRoute } from "@/app/api/mcp/metadata/[doc]/route";
import { POST as tokenRoute } from "@/app/api/mcp/token/route";
import { LOCALE_COOKIE } from "@/i18n/config";
import { assistantOpenTo, assistantOrigin, assistantStage, findApp } from "@/lib/assistant/apps";
import { REQUEST_COOKIE } from "@/lib/assistant/request";
import { D1ApiError } from "@/lib/d1/contracts";
import { proxy } from "@/proxy";

const SITE = "https://pmrfp.com";
let log: string[];

beforeAll(() => {
  vi.stubEnv("PMRFP_CUSTOMER_AUTH_SESSION_SECRET", "fixture-only sign-in secret, 32 characters and more");
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
});
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => {
  const w = newWorld();
  Object.assign(h, {
    w, before: null, limit: { status: 204 }, counted: [], stage: null, viewer: PRO, jar: new Map(), lang: "en",
    db: binding(w.app, (sql) => h.before?.(sql)), auth: binding(w.auth, (sql) => h.before?.(sql)),
  });
  log = [];
  for (const how of ["log", "info", "warn", "error"] as const) vi.spyOn(console, how).mockImplementation((...said: unknown[]) => { log.push(said.map(String).join(" ")); });
});
afterEach(() => { vi.restoreAllMocks(); vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", ""); h.w.app.close(); h.w.auth.close(); });

/** A request the way the live site takes it: through the front door (src/proxy.ts), then to its route. */
async function site(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  const request = new Request(input, init);
  // What Claude's and OpenAI's servers call themselves isn't a browser.
  if (!request.headers.has("user-agent")) request.headers.set("user-agent", "python-httpx/0.28.1");
  const door = await proxy(new NextRequest(request.url, { method: request.method, headers: request.headers }));
  const path = new URL(door.headers.get("x-middleware-rewrite") ?? request.url).pathname;
  if (!door.headers.has("x-middleware-rewrite") && !door.headers.has("x-middleware-next")) return door;
  const doc = /^\/api\/mcp\/metadata\/([a-z-]+)$/.exec(path)?.[1];
  if (doc) return metadataRoute(request, { params: Promise.resolve({ doc }) });
  const routes: Record<string, ((r: Request) => Response | Promise<Response>) | undefined> = {
    "GET /api/mcp": GET, "POST /api/mcp": POST, "DELETE /api/mcp": DELETE, "GET /api/mcp/authorize": authorizeRoute,
    "POST /api/mcp/allow": allowRoute, "POST /api/mcp/token": tokenRoute, "POST /api/mcp/disconnect": disconnectRoute,
  };
  return (await routes[`${request.method} ${path}`]?.(request)) ?? new Response(null, { status: 404 });
}
/** The member's browser: keeps our cookie, and sends what a browser sends. */
async function browser(address: string | URL, form?: Record<string, string> | null, headers: Record<string, string> = {}) {
  const res = await site(address, form
    ? { method: "POST", body: new URLSearchParams(form), headers: { origin: SITE, "x-forwarded-for": "203.0.113.7", "user-agent": "Mozilla/5.0", ...headers } }
    : { headers: { "user-agent": "Mozilla/5.0", ...headers } });
  const set = res.headers.get("set-cookie");
  if (set) {
    const [pair, ...rest] = set.split("; ");
    const value = pair.slice(REQUEST_COOKIE.length + 1);
    // What a browser asks of a cookie with this name.
    expect(rest).toEqual(expect.arrayContaining(["Path=/", "Secure", "HttpOnly", "SameSite=Lax"]));
    expect(set).not.toContain("Domain");
    if (rest.includes("Max-Age=0")) h.jar.delete(REQUEST_COOKIE); else h.jar.set(REQUEST_COOKIE, decodeURIComponent(value));
  }
  return { status: res.status, to: res.headers.get("location") ? new URL(res.headers.get("location")!) : null, text: res.status === 303 ? "" : await res.text() };
}
const unescape = (html: string) => html.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
/** Which request waits in the cookie, as the address of its page says it. */
const waiting = () => new URLSearchParams(h.jar.get(REQUEST_COOKIE)).get("code_challenge")?.slice(0, 16);
const pageFor = (name = waiting(), lang = "") => `${SITE}${lang && `/${lang}`}/connect/assistant?for=${name}`;
const open = (name = waiting(), lang = "en") => AllowPage({ params: Promise.resolve({ lang }), searchParams: Promise.resolve({ for: name }) });
const ALLOW_FORM = /<form[^>]*action="\/api\/mcp\/allow"[^>]*>([\s\S]*?)<\/form>/;
/** The Allow page as it is drawn, and what its form sends. */
async function allowPage(lang = "en", name = waiting()) {
  const html = renderToStaticMarkup((await open(name, lang)) as ReactNode);
  const form = ALLOW_FORM.exec(html)?.[1] ?? "";
  const fields = Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]));
  return { html, fields, words: unescape(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ") };
}
/** The box ticked, and Allow pressed. */
const YES = { mine: "yes", answer: "allow" };
const goesTo = async (page: Promise<unknown>) => ((await page.then(() => null, (e: unknown) => e)) as { digest?: string } | null)?.digest ?? "stayed";

const connectTo = (app = CLAUDE, over: Record<string, string | null> = {}, challenge = proof().challenge) => {
  const q = new URLSearchParams();
  const wanted = { response_type: "code", client_id: app.client, redirect_uri: app.returnTo, code_challenge: challenge, code_challenge_method: "S256", resource: `${SITE}/api/mcp`, scope: "bids offline_access", state: "their-own word", ...over };
  for (const [name, value] of Object.entries(wanted)) if (value !== null) q.set(name, value);
  return `${SITE}/api/mcp/authorize?${q}`;
};
const links = () => h.w.app.prepare("SELECT user_id,message FROM notifications WHERE type='assistant_link'").all() as { user_id: string; message: string }[];
const exchange = (fields: Record<string, string>) => site(`${SITE}/api/mcp/token`, { method: "POST", body: new URLSearchParams(fields) });

/** A member connects an app: Connect, Allow, and the app fetches its keys. */
async function connected(app = CLAUDE) {
  const { verifier, challenge } = proof();
  await browser(connectTo(app, {}, challenge));
  const { fields } = await allowPage();
  const { to } = await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES });
  const code = to!.searchParams.get("code")!;
  const grant = { grant_type: "authorization_code", code, client_id: app.client, redirect_uri: app.returnTo, code_verifier: verifier, resource: `${SITE}/api/mcp` };
  return { to: to!, grant };
}
const list = (access: string) => site(`${SITE}/api/mcp`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: `Bearer ${access}` } });

/** What Claude keeps for one member, with the official kit doing the rest. */
function appOf(app: typeof CLAUDE) {
  const kept: { info?: unknown; tokens?: { access_token: string; refresh_token?: string }; verifier?: string; sentTo?: URL } = {};
  const provider: OAuthClientProvider = {
    redirectUrl: app.returnTo,
    clientMetadataUrl: app.client,
    clientMetadata: { client_name: "An app", redirect_uris: [app.returnTo], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" },
    state: () => "their-own word",
    clientInformation: () => kept.info as never, saveClientInformation: (info) => { kept.info = info; },
    tokens: () => kept.tokens as never, saveTokens: (tokens) => { kept.tokens = tokens as typeof kept.tokens; },
    // Told that a refresh key is dead, it forgets its keys and starts over.
    invalidateCredentials: () => { kept.tokens = undefined; },
    redirectToAuthorization: (url) => { kept.sentTo = url; },
    saveCodeVerifier: (v) => { kept.verifier = v; }, codeVerifier: () => kept.verifier!,
  };
  return { kept, provider };
}
const server = { serverUrl: `${SITE}/api/mcp`, fetchFn: (url: string | URL, init?: RequestInit) => site(url, init) };

describe("the whole way, with the official kit where Claude or ChatGPT would be", () => {
  it.each([["Claude", CLAUDE], ["ChatGPT", CHATGPT]] as const)("%s: finds the sign-in, connects, asks, renews its keys, and is out after Disconnect", async (name, app) => {
    const { kept, provider } = appOf(app);
    expect(await signIn(provider, server)).toBe("REDIRECT");
    expect(kept.sentTo?.href).toMatch(/^https:\/\/pmrfp\.com\/api\/mcp\/authorize\?/);
    expect(kept.sentTo?.searchParams.get("client_id")).toBe(app.client);

    // The member: signed out, so to sign-in first and then back here.
    h.viewer = null;
    const there = (await browser(kept.sentTo!)).to!;
    expect(there.href).toBe(pageFor(kept.sentTo!.searchParams.get("code_challenge")!.slice(0, 16)));
    expect(await goesTo(open())).toContain(`/sign-in?next=${encodeURIComponent(`${there.pathname}${there.search}`)};`);
    h.viewer = PRO;
    const page = await allowPage("en", there.searchParams.get("for")!);
    expect(page.words).toContain(`Connect ${name} to Fixture Roofing?`);
    const { to } = await browser(`${SITE}/api/mcp/allow`, { ...page.fields, ...YES });
    expect(`${to!.origin}${to!.pathname}`).toBe(app.returnTo);
    expect([to!.searchParams.get("state"), to!.searchParams.get("iss")]).toEqual(["their-own word", SITE]);

    expect(await signIn(provider, { ...server, authorizationCode: to!.searchParams.get("code")!, iss: to!.searchParams.get("iss")! })).toBe("AUTHORIZED");
    const first = kept.tokens!;
    const talk = async () => {
      const client = new Client({ name: "test", version: "1.0.0" }, { versionNegotiation: { mode: "auto" } });
      await client.connect(new StreamableHTTPClientTransport(new URL(server.serverUrl), { authProvider: provider, fetch: server.fetchFn }));
      return client;
    };
    expect((await (await talk()).listTools()).tools).toHaveLength(9);

    // An hour later: a refresh, without asking the member anything.
    expect(await signIn(provider, server)).toBe("AUTHORIZED");
    expect(kept.tokens!.access_token).not.toBe(first.access_token);
    expect((await (await talk()).listTools()).tools).toHaveLength(9);

    // Disconnect in Settings: the next call fails, the refresh too, and the app has to ask the member again.
    const id = first.access_token.split(".")[1];
    const back = await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "en" });
    expect(back.to?.href).toBe(`${SITE}/dashboard/settings#assistants`);
    kept.sentTo = undefined;
    await expect(talk()).rejects.toThrow();
    expect(kept.sentTo).toBeDefined();
    expect(links()).toEqual([]);
  });
});

describe("the two public documents", () => {
  const at = ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp", "/.well-known/oauth-authorization-server"];

  it("are there for a server that isn't a browser, and say what both companies need", async () => {
    const [root, resource, server] = await Promise.all(at.map(async (path) => { const r = await site(`${SITE}${path}`); expect(r.status, path).toBe(200); return r.json(); }));
    expect(root).toEqual(resource);
    expect(resource).toEqual({ resource: `${SITE}/api/mcp`, resource_name: "PMRFP", authorization_servers: [SITE], scopes_supported: ["bids"], bearer_methods_supported: ["header"] });
    expect(server).toMatchObject({
      issuer: SITE, authorization_endpoint: `${SITE}/api/mcp/authorize`, token_endpoint: `${SITE}/api/mcp/token`, code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"], client_id_metadata_document_supported: true, authorization_response_iss_parameter_supported: true,
    });
  });

  it("aren't there when the plugin is off, and nothing else appears beside them", async () => {
    expect((await metadataRoute(new Request(SITE), { params: Promise.resolve({ doc: "else" }) })).status).toBe(404);
    h.stage = "off";
    for (const path of at) expect((await site(`${SITE}${path}`)).status, path).toBe(404);
  });
});

describe("Connect: only an app we know, going back to its own address", () => {
  const { client } = CLAUDE;
  it.each<[string, Record<string, string | null>]>([
    ["an app nobody knows", { client_id: "https://evil.example/client.json" }],
    ["no app", { client_id: null }],
    ["Claude's name, somebody else's address", { redirect_uri: "https://evil.example/callback" }],
    ["an address that looks like Claude's", { redirect_uri: "https://claude.ai.evil.example/api/mcp/auth_callback" }],
    ["Claude's address with something behind it", { redirect_uri: `${CLAUDE.returnTo}?next=https://evil.example` }],
    ["Claude's address without the lock", { redirect_uri: CLAUDE.returnTo.replace("https", "http") }],
    ["Claude's name, a program on this computer", { redirect_uri: CLAUDE_CODE.returnTo }],
    ["Claude's name, ChatGPT's address", { redirect_uri: CHATGPT.returnTo }],
    ["a program somewhere else", { client_id: CLAUDE_CODE.client, redirect_uri: "http://localhost.evil.example:53123/callback" }],
    ["a program with a sign-in name in it", { client_id: CLAUDE_CODE.client, redirect_uri: "http://localhost:53123@evil.example/callback" }],
    ["a program at a door that can't exist", { client_id: CLAUDE_CODE.client, redirect_uri: "http://localhost:99999/callback" }],
    ["no proof", { code_challenge: null }],
    ["the weak kind of proof", { code_challenge_method: "plain" }],
    ["a proof of another length", { code_challenge: "abc" }],
    ["keys instead of a code", { response_type: "token" }],
    ["another server's address", { resource: "https://evil.example/api/mcp" }],
    ["no server's address", { resource: null }],
    ["a word that breaks a line", { state: "a\r\nLocation: https://evil.example" }],
    ["a word without end", { state: "x".repeat(2000) }],
  ])("refuses %s, and says that it's on us", async (_, over) => {
    const { status, to } = await browser(connectTo({ client, returnTo: CLAUDE.returnTo }, over));
    expect([status, to?.href]).toEqual([303, `${SITE}/connect/assistant`]);
    // Nothing of what it asked for is kept.
    expect(h.jar.get(REQUEST_COOKIE)).toBe("refused=1");
    const page = await allowPage();
    expect(page.words).toContain("PMRFP can't connect this app right now");
    expect(page.html).not.toContain("<form");
  });

  it("refuses a value given twice, whichever comes first", async () => {
    for (const twice of [`${connectTo()}&redirect_uri=https%3A%2F%2Fevil.example`, `${connectTo()}&client_id=x`]) {
      expect((await browser(twice)).to?.href).toBe(`${SITE}/connect/assistant`);
      expect(h.jar.get(REQUEST_COOKIE)).toBe("refused=1");
    }
  });

  it("an app that sends no word of its own gets none back", async () => {
    await browser(connectTo(CLAUDE, { state: null }));
    const { to } = await browser(`${SITE}/api/mcp/allow`, { ...(await allowPage()).fields, ...YES });
    expect([...to!.searchParams.keys()].sort()).toEqual(["code", "iss"]);
  });

  it("comes in the language they chose on the site, or else their browser's", async () => {
    const sent = async (headers: Record<string, string>) => (await browser(connectTo(), null, headers)).to!.pathname;
    expect(await sent({ "accept-language": "fr-CA,fr;q=0.9,en;q=0.5" })).toBe("/fr/connect/assistant");
    expect(await sent({ "accept-language": "fr-CA", cookie: `${LOCALE_COOKIE}=es` })).toBe("/es/connect/assistant");
    for (const headers of [{ "accept-language": "de" }, { "accept-language": "fr-CA", cookie: `${LOCALE_COOKIE}=en` }, { cookie: `${LOCALE_COOKIE}=//evil.example` }, {}] as Record<string, string>[]) expect(await sent(headers), JSON.stringify(headers)).toBe("/connect/assistant");
    // Also when there is nothing to allow, and from the page itself.
    expect((await browser(connectTo(CLAUDE, { resource: null }), null, { "accept-language": "fr" })).to?.pathname).toBe("/fr/connect/assistant");
    await browser(connectTo(), null, { "accept-language": "fr" });
    const { fields } = await allowPage("fr");
    expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, answer: "allow" })).to?.href).toBe(pageFor(undefined, "fr"));
  });
});

describe("the page that asks", () => {
  it("names the app, the company, the login and where the answer goes, in all three languages", async () => {
    await browser(connectTo());
    const en = await allowPage("en");
    for (const line of [
      "Connect Claude to Fixture Roofing?", "You're signed in as talkerstein-consulting-f3196592@example.test.", "with your prices and notes", "It can't submit a bid, send an email or post a job.",
      "If anything but your own Claude brought you here, like a link in an email, a chat or a website, press No.", "I pressed Connect in my own Claude just now.", "Your answer goes to claude.ai.",
    ]) expect(en.words).toContain(line);
    expect((await allowPage("fr")).words).toContain("Connecter Claude à Fixture Roofing?");
    expect((await allowPage("es")).words).toContain("¿Conectar Claude con Fixture Roofing?");
    // Clarity must not record who is signed in.
    expect(en.html).toMatch(/^<div[^>]*data-clarity-mask="True"/);
    // Yes and No side by side, No first: it's what the Enter key presses, also with the box empty.
    const form = ALLOW_FORM.exec(en.html)![1];
    const buttons = [...form.matchAll(/<button[^>]*>/g)].map(([b]) => [...["type", "name", "value"].map((a) => new RegExp(`\\b${a}="(\\w+)"`).exec(b)?.[1]), /formnovalidate/i.test(b)]);
    expect(buttons).toEqual([["submit", "answer", "no", true], ["submit", "answer", "allow", false]]);
    // The box is there, empty, and has to be ticked.
    const box = /<input[^>]*type="checkbox"[^>]*>/.exec(form)![0];
    expect([/\bname="mine"/.test(box), /\bvalue="yes"/.test(box), /\brequired\b/.test(box), /\bchecked\b/.test(box)]).toEqual([true, true, true, false]);
    expect(en.html).not.toContain("This connects a program");
    expect(en.html).not.toMatch(/\{\w+\}/);
  });

  it("tells a company without Trade Pro what it won't do, and nobody else", async () => {
    await browser(connectTo());
    const said = "Without Trade Pro it can read your bids, find jobs that fit you and save a job.";
    expect((await allowPage()).words).not.toContain(said);
    h.w.plan(PRO, null);
    expect((await allowPage()).words).toContain(said);
    // The billing code suspends a company when its plan ends. It can still connect, for that half.
    h.w.plan(PRO, "pro");
    h.w.run("UPDATE organizations SET status='suspended' WHERE id=?", orgOf(PRO));
    const page = await allowPage();
    expect(page.words).toContain(said);
    expect(page.html).toContain("/api/mcp/allow");
  });

  it("another request that came in meanwhile never takes this one's place", async () => {
    const mine = (await browser(connectTo(CLAUDE))).to!.searchParams.get("for")!;
    await browser(connectTo(CHATGPT));
    // The first page, drawn again: a reload, or back from signing in.
    const page = await allowPage("en", mine);
    expect(page.words).toContain("Nothing to connect");
    expect(page.words).not.toContain("Connect ChatGPT to");
    expect((await allowPage()).words).toContain("Connect ChatGPT to Fixture Roofing?");
  });

  it("another login: signs out and comes back to this request, also where this login can't connect", async () => {
    await browser(connectTo());
    for (const viewer of [PRO, MANAGER, FREE]) {
      h.viewer = viewer;
      const { html } = await allowPage("fr");
      const next = /<input type="hidden" name="next" value="([^"]*)"/.exec(html)?.[1];
      expect(`${SITE}${unescape(next ?? "")}`, viewer).toBe(pageFor(undefined, "fr"));
      expect(html).toContain("Utiliser un autre compte");
    }
  });

  it("says when it's a program on this computer", async () => {
    await browser(connectTo(CLAUDE_CODE));
    expect((await allowPage()).words).toContain("Connect Claude Code to Fixture Roofing?");
    expect((await allowPage()).words).toContain("This connects a program on this computer.");
    expect((await allowPage()).words).toContain("Your answer goes to localhost:53123.");
  });

  it("offers no Allow to a login or a company that can't have it", async () => {
    await browser(connectTo());
    for (const [user, said] of [[MANAGER, "This login can't be connected"], [TWO, "This login can't be connected"], [FREE, "Not available yet"]] as const) {
      h.viewer = user;
      const page = await allowPage();
      expect(page.words, user).toContain(said);
      expect(page.html, user).not.toContain("/api/mcp/allow");
    }
    // Nor to a manager's login that joined a paying trade company: it can't open Settings, where Disconnect is.
    h.viewer = PRO;
    h.w.run("UPDATE users_profile SET primary_role='property_manager' WHERE id=?", PRO);
    const page = await allowPage();
    expect(page.words).toContain("This login can't be connected");
    expect(page.html).not.toContain("/api/mcp/allow");
  });

  it("believes nothing in the cookie, or in its address", async () => {
    for (const held of ["", "x", "response_type=code", new URL(connectTo(CLAUDE, { redirect_uri: "https://evil.example" })).search.slice(1), "refused=1&later=1"]) {
      h.jar.set(REQUEST_COOKIE, held);
      expect((await allowPage("en", waiting() ?? "x")).words, held).toContain("Nothing to connect");
    }
    await browser(connectTo());
    for (const name of ["", "x", `${waiting()}x`]) expect((await allowPage("en", name)).words, name).toContain("Nothing to connect");
    // The words for "we couldn't check" and "it's on us" come from our own cookie. An address can't make the page say them.
    const strange = { for: waiting(), later: "1", refused: "1" };
    const html = renderToStaticMarkup((await AllowPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(strange) })) as ReactNode);
    expect(html).not.toMatch(/nothing was connected|on our side/i);
  });

  it("isn't there when the plugin is off", async () => {
    await browser(connectTo());
    h.stage = "off";
    expect(await goesTo(open())).toContain("404");
  });
});

describe("Yes and No", () => {
  const press = async (over: Record<string, string> = {}, headers: Record<string, string> = {}) => {
    await browser(connectTo());
    const { fields } = await allowPage();
    return browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES, ...over }, headers);
  };

  it("Yes makes one connection, for the member who pressed it", async () => {
    const { to } = await press();
    expect(to!.searchParams.get("code")).toMatch(/^pmrfp_code\./);
    expect(links().map((l) => l.user_id)).toEqual([PRO]);
    expect(h.jar.size).toBe(0);
  });

  it("No, or anything that isn't Yes, connects nothing and tells the app", async () => {
    for (const answer of ["no", "", "ALLOW", "yes"]) {
      const { to } = await press({ answer });
      expect(`${to!.origin}${to!.pathname}`, answer).toBe(CLAUDE.returnTo);
      expect(Object.fromEntries(to!.searchParams), answer).toEqual({ error: "access_denied", state: "their-own word", iss: SITE });
    }
    expect(links()).toEqual([]);
  });

  it("Yes without the box ticked connects nothing, costs nothing, and the page is still there", async () => {
    for (const mine of ["", "no", "on"]) {
      const { to } = await press({ mine });
      expect(to?.href, mine).toBe(pageFor());
    }
    expect([links(), h.counted]).toEqual([[], []]);
    expect((await browser(`${SITE}/api/mcp/allow`, { ...(await allowPage()).fields, ...YES })).to?.host).toBe("claude.ai");
  });

  it("another site can't press Yes", async () => {
    await browser(connectTo());
    const { fields } = await allowPage();
    for (const origin of ["https://evil.example", "null", "https://pmrfp.com.evil.example", "http://pmrfp.com", ""]) {
      expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES }, { origin })).status, origin).toBe(403);
    }
    const without = await site(`${SITE}/api/mcp/allow`, { method: "POST", body: new URLSearchParams({ ...fields, ...YES }), headers: { "x-forwarded-for": "203.0.113.7" } });
    expect(without.status).toBe(403);
    expect(links()).toEqual([]);
  });

  it("a page drawn for one member never connects another", async () => {
    // Open to both, so that nothing but the page's own member decides.
    h.stage = "members";
    await browser(connectTo());
    const { fields } = await allowPage();
    // Another tab signed in as somebody else since, or signed out.
    for (const viewer of [RIVAL, null]) {
      h.viewer = viewer;
      expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES })).to?.href).toBe(pageFor());
    }
    // And a form that was changed by hand.
    h.viewer = PRO;
    for (const owner of [RIVAL, "", "x' OR 1=1"]) expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, owner, ...YES })).to?.href, owner).toBe(pageFor());
    expect(links()).toEqual([]);
  });

  it("two of these pages open answer each for its own app", async () => {
    await browser(connectTo(CLAUDE, { state: "first" }));
    const one = await allowPage();
    await browser(connectTo(CHATGPT, { state: "second" }));
    const two = await allowPage();
    const a = await browser(`${SITE}/api/mcp/allow`, { ...one.fields, ...YES });
    const b = await browser(`${SITE}/api/mcp/allow`, { ...two.fields, ...YES });
    expect([a.to!.host, a.to!.searchParams.get("state"), b.to!.host, b.to!.searchParams.get("state")]).toEqual(["claude.ai", "first", "chatgpt.com", "second"]);
  });

  it("a request changed in the form is refused, and goes nowhere", async () => {
    const changes: Record<string, string>[] = [{ redirect_uri: "https://evil.example/cb" }, { client_id: "https://evil.example" }, { resource: "https://evil.example" }, { code_challenge: "short" }, { padding: "x".repeat(9000) }];
    for (const over of changes) expect((await press(over)).to?.href, Object.keys(over)[0]).toBe(`${SITE}/connect/assistant`);
    expect(links()).toEqual([]);
  });

  it("not for a company the plugin isn't open to, a manager, or a banned login", async () => {
    await browser(connectTo());
    const { fields } = await allowPage();
    for (const user of [FREE, MANAGER, TWO]) {
      h.viewer = user;
      expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, owner: user, ...YES })).to?.href, user).toBe(pageFor());
    }
    h.viewer = PRO;
    h.w.auth.exec("UPDATE user SET banned=1");
    expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES })).to?.href).toBe(pageFor());
    // That was a no, not an outage: "try again in a minute" would be untrue.
    expect((await allowPage()).words).not.toContain("Try again in a minute");
    expect(links()).toEqual([]);
  });

  it("a password that changes while they press Yes ends the connection instead of slipping in", async () => {
    const { verifier, challenge } = proof();
    await browser(connectTo(CLAUDE, {}, challenge));
    const { fields } = await allowPage();
    // The password's date is read before the sign-in is checked, so the new password always counts as another one.
    h.before = (sql) => { if (sql.includes("FROM users_profile WHERE id")) h.w.auth.exec("UPDATE account SET updatedAt='2026-12-25T00:00:00.000Z'"); };
    const { to } = await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES });
    h.before = null;
    const keys = await (await exchange({ grant_type: "authorization_code", code: to!.searchParams.get("code")!, client_id: CLAUDE.client, redirect_uri: CLAUDE.returnTo, code_verifier: verifier })).json();
    expect((await list(keys.access_token)).status).toBe(401);
    expect(links()).toEqual([]);
  });

  it("when we can't check, nothing is connected and the page says so", async () => {
    const saysSo = async (answer: { to: URL | null }) => {
      expect(answer.to?.href).toBe(pageFor());
      expect((await allowPage()).words).toContain("PMRFP couldn't check your account just now, so nothing was connected.");
    };
    for (const limit of [{ status: 429, retry: 5 }, { status: 503 }]) { h.limit = limit; await saysSo(await press()); }
    h.limit = { status: 204 };
    expect(h.counted.at(-1)).toEqual(["auth-ip", "assistant:203.0.113.7"]);
    await saysSo(await press({}, { "x-forwarded-for": "" }));
    await browser(connectTo());
    const { fields } = await allowPage();
    h.before = () => { throw new D1ApiError(503, "database_query_unavailable"); };
    const down = await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES });
    h.before = null;
    await saysSo(down);
    expect(links()).toEqual([]);
    // The request is still there, so pressing Allow again works.
    expect((await browser(`${SITE}/api/mcp/allow`, { ...(await allowPage()).fields, ...YES })).to?.host).toBe("claude.ai");
  });
});

describe("a code for keys", () => {
  it("gives a pair, and says for how long", async () => {
    const { grant } = await connected();
    const res = await exchange(grant);
    expect([res.status, res.headers.get("cache-control")]).toEqual([200, "private, no-store"]);
    const keys = await res.json();
    expect(keys).toEqual({ access_token: expect.stringMatching(/^pmrfp_access\./), token_type: "Bearer", expires_in: 3600, refresh_token: expect.stringMatching(/^pmrfp_refresh\./), scope: "bids offline_access" });
    expect((await list(keys.access_token)).status).toBe(200);
  });

  it("only with everything right, and a wrong try costs the member nothing", async () => {
    const { grant } = await connected();
    const wrong: [Record<string, string>, string][] = [
      [{ code_verifier: proof().verifier }, "invalid_grant"], [{ client_id: CHATGPT.client }, "invalid_grant"], [{ redirect_uri: "https://evil.example" }, "invalid_grant"], [{ code: "x" }, "invalid_grant"],
      [{ resource: "https://evil.example/api/mcp" }, "invalid_target"], [{ grant_type: "password" }, "unsupported_grant_type"], [{ padding: "x".repeat(9000) }, "invalid_request"],
    ];
    for (const [over, error] of wrong) {
      const res = await exchange({ ...grant, ...over });
      expect([res.status, await res.json()], error).toEqual([400, { error }]);
    }
    const twice = await site(`${SITE}/api/mcp/token`, { method: "POST", body: `${new URLSearchParams(grant)}&code=x`, headers: { "content-type": "application/x-www-form-urlencoded" } });
    expect(await twice.json()).toEqual({ error: "invalid_request" });
    expect((await exchange(grant)).status).toBe(200);
  });

  it("an outage never tells an app to throw its keys away", async () => {
    const { grant } = await connected();
    const down = () => { throw new D1ApiError(503, "database_query_unavailable"); };
    h.before = down;
    const res = await exchange(grant);
    expect([res.status, res.headers.get("retry-after"), await res.json()]).toEqual([503, "30", { error: "temporarily_unavailable" }]);
    h.before = null;
    const keys = await (await exchange(grant)).json();
    const renew = { grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id: CLAUDE.client };
    h.before = down;
    expect((await exchange(renew)).status).toBe(503);
    h.before = null;
    // Switched off for an hour, on again: nobody has to connect again.
    h.stage = "off";
    expect((await exchange(renew)).status).toBe(503);
    h.stage = null;
    expect((await exchange(renew)).status).toBe(200);
  });

  it("counts them per connection. Too many is a pause, never a lost connection, and a made-up key costs nobody anything", async () => {
    const { grant } = await connected();
    h.counted = [];
    const keys = await (await exchange(grant)).json();
    const id = keys.access_token.split(".")[1];
    const renew = { grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id: CLAUDE.client };
    expect((await exchange(renew)).status).toBe(200);
    expect(h.counted).toEqual([["api-write", `assistant-keys:${id}`], ["api-write", `assistant-keys:${id}`]]);
    for (const made of [`${keys.refresh_token}x`, keys.access_token, "x"]) expect((await exchange({ ...renew, refresh_token: made })).status).toBe(400);
    expect(h.counted).toHaveLength(2);
    for (const limit of [{ status: 429, retry: 5 }, { status: 503 }]) {
      h.limit = limit;
      const res = await exchange(renew);
      expect([res.status, res.headers.get("retry-after"), await res.json()]).toEqual([503, "30", { error: "temporarily_unavailable" }]);
    }
    h.limit = { status: 204 };
    expect((await exchange(renew)).status).toBe(200);
  });
});

describe("Disconnect", () => {
  it("ends the member's own at once, and brings them back to Settings in their language", async () => {
    const keys = await (await exchange((await connected()).grant)).json();
    const id = keys.access_token.split(".")[1];
    expect((await list(keys.access_token)).status).toBe(200);
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "fr" })).to?.href).toBe(`${SITE}/fr/dashboard/settings#assistants`);
    expect((await list(keys.access_token)).status).toBe(401);
    expect(await (await exchange({ grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id: CLAUDE.client })).json()).toEqual({ error: "invalid_grant" });
  });

  it("nobody else's, not from another site, and it says when it didn't work", async () => {
    const keys = await (await exchange((await connected()).grant)).json();
    const id = keys.access_token.split(".")[1];
    const failed = `${SITE}/dashboard/settings?assistant=failed#assistants`;
    h.viewer = RIVAL;
    await browser(`${SITE}/api/mcp/disconnect`, { id, owner: RIVAL, lang: "en" });
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "en" })).to?.href).toBe(failed);
    h.viewer = null;
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "//evil.example" })).to?.href).toBe(failed);
    h.viewer = PRO;
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "en" }, { origin: "https://evil.example" })).status).toBe(403);
    h.before = () => { throw new D1ApiError(503, "database_query_unavailable"); };
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id, owner: PRO, lang: "en" })).to?.href).toBe(failed);
    h.before = null;
    expect((await list(keys.access_token)).status).toBe(200);
  });
});

describe("the switch", () => {
  it("ships as our own company only", () => {
    expect(assistantStage()).toBe("pilot");
    // The second one is ours too, but nobody has claimed that listing, so anybody could.
    expect(["talkerstein-consulting-f3196592", "talkerstein-consulting", "free-roofing", "", null].map((company) => assistantOpenTo(company))).toEqual([true, false, false, false, false]);
    expect([assistantOpenTo("talkerstein-consulting-f3196592", "off"), assistantOpenTo("free-roofing", "members"), assistantOpenTo(null, "members")]).toEqual([false, true, true]);
  });

  it("a program on a computer connects while it's only us, never once members can", () => {
    expect(findApp(CLAUDE_CODE.client, CLAUDE_CODE.returnTo, "pilot")?.name).toBe("Claude Code");
    expect(findApp(CLAUDE_CODE.client, CLAUDE_CODE.returnTo, "members")).toBeNull();
    expect(findApp(CLAUDE.client, CLAUDE.returnTo, "members")?.name).toBe("Claude");
  });

  it("the test-copy setting only ever points at this computer", () => {
    for (const elsewhere of ["https://evil.example", "http://evil.example:3022", "http://127.0.0.1.evil.example:3022", "http://127.0.0.1:3022/x", "http://127.0.0.1:3022@evil.example", "http://127.0.0.1"]) {
      vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", elsewhere);
      expect([assistantOrigin(), assistantStage()], elsewhere).toEqual([SITE, "pilot"]);
    }
    vi.stubEnv("PMRFP_ASSISTANT_LOCAL_ORIGIN", "http://127.0.0.1:3022");
    expect([assistantOrigin(), assistantStage()]).toEqual(["http://127.0.0.1:3022", "members"]);
  });

  it("off: every address is a 404, and nothing is made", async () => {
    await browser(connectTo());
    const { fields } = await allowPage();
    h.stage = "off";
    expect((await browser(connectTo())).status).toBe(404);
    expect((await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES })).status).toBe(404);
    expect((await browser(`${SITE}/api/mcp/disconnect`, { id: "x", owner: PRO, lang: "en" })).status).toBe(404);
    expect(links()).toEqual([]);
  });
});

it("our own log names the app, never a key, a code, an address, a login or the app's word", async () => {
  const keys = await (await exchange((await connected()).grant)).json();
  await browser(connectTo(CLAUDE, { redirect_uri: "https://evil.example/their-secret" }));
  await browser(connectTo());
  const { fields } = await allowPage();
  // An error that quotes a login, the second time laid out like a line of our own code.
  for (const said of ["no such user: talkerstein-consulting-f3196592@example.test", "no such user:\n    at talkerstein-consulting-f3196592@example.test"]) {
    h.before = () => { throw new Error(said); };
    await exchange({ grant_type: "refresh_token", refresh_token: keys.refresh_token, client_id: CLAUDE.client });
    await browser(`${SITE}/api/mcp/allow`, { ...fields, ...YES });
    await browser(`${SITE}/api/mcp/disconnect`, { id: PRO, owner: PRO, lang: "en" });
  }
  h.before = null;
  expect(log).toContain("[assistant] Claude allowed");
  expect(log).toContain("[assistant] connect refused: app");
  for (const part of ["keys", "allow", "disconnect"]) expect(log.filter((l) => l.startsWith(`[assistant] ${part} Error at `)), part).toHaveLength(2);
  expect(log.join("\n")).not.toMatch(/pmrfp_|evil|their-secret|their-own word|example\.test|203\.0\.113/);
});
