/**
 * What an app asks for when a member presses Connect (OAuth 2.1 with PKCE).
 * Pure. Read the same strict way each time it passes by: when the app sends
 * the member to us, when the Allow page draws it, and when they press Allow.
 */
import { assistantAddress, assistantOrigin, findApp, type AppId } from "./apps";

/** Carries the request across sign-in, ten minutes at most. Nothing in it is a secret, and it is read again from scratch. */
export const REQUEST_COOKIE = "__Host-pmrfp-assistant";
export const REQUEST_COOKIE_SECONDS = 600;
/** Where a member says yes or no. */
export const ALLOW_PAGE = "/connect/assistant";
/** What else the cookie can say: we couldn't check the account just now, or we don't take what this app asked for. */
export const LATER = { later: "1" };
export const REFUSED = { refused: "1" };

export interface ConnectRequest {
  app: AppId;
  appName: string;
  client: string;
  returnTo: string;
  challenge: string;
  /** The app's own word, handed back as it came. */
  state: string | null;
}

/** Given twice, a value counts as wrong, not as whichever comes first. */
export const repeats = (q: URLSearchParams): boolean => new Set(q.keys()).size !== [...q.keys()].length;

/** The request, or for our own log which part of it is wrong. A wrong one never sends anyone anywhere. */
export function readConnectRequest(q: URLSearchParams): ConnectRequest | { wrong: string } {
  if (repeats(q)) return { wrong: "repeated" };
  if (q.get("response_type") !== "code") return { wrong: "response_type" };
  const [client, returnTo, challenge] = ["client_id", "redirect_uri", "code_challenge"].map((name) => q.get(name) ?? "");
  const app = findApp(client, returnTo);
  if (!app) return { wrong: "app" };
  if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return { wrong: "challenge" };
  if (q.get("resource") !== assistantAddress()) return { wrong: "resource" };
  const state = q.get("state");
  if (state !== null && !/^[\x20-\x7e]{1,1500}$/.test(state)) return { wrong: "state" };
  return { app: app.id, appName: app.name, client, returnTo, challenge, state };
}

/** The same request as form fields, for the cookie and the Allow form. */
export const requestFields = (r: ConnectRequest): Record<string, string> => ({
  response_type: "code",
  client_id: r.client,
  redirect_uri: r.returnTo,
  code_challenge: r.challenge,
  code_challenge_method: "S256",
  resource: assistantAddress(),
  ...(r.state !== null ? { state: r.state } : {}),
});

const nameOf = (r: ConnectRequest) => r.challenge.slice(0, 16);
/** The page for this one request. There is one cookie, so the address says whose turn it is: a request that came in from another tab meanwhile never takes this one's place. */
export const allowPageFor = (r: ConnectRequest): string => `${ALLOW_PAGE}?for=${nameOf(r)}`;

/** What waits in the cookie for the page with this `for` in its address: the request, or why there is none. */
export function readWaiting(cookie: string | undefined, name: string | string[] | undefined): { asked: ConnectRequest; later: boolean } | "nothing" | "refused" {
  const held = new URLSearchParams(cookie);
  if (!name) return held.has("refused") ? "refused" : "nothing";
  const asked = readConnectRequest(held);
  return "wrong" in asked || nameOf(asked) !== name ? "nothing" : { asked, later: held.has("later") };
}

/** Back to the app with the answer: a code, or that they said no. `iss` says it came from us (RFC 9207). */
export function answerTo(r: ConnectRequest, answer: { code: string } | { error: string }): string {
  const url = new URL(r.returnTo);
  for (const [name, value] of Object.entries({ ...answer, ...(r.state !== null ? { state: r.state } : {}), iss: assistantOrigin() })) url.searchParams.set(name, value);
  return url.href;
}
