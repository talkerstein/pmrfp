import "server-only";
/** What the sign-in routes share: reading a small form, and sending a browser on. */
import { readRequestBody } from "@modelcontextprotocol/server";
import { localizePath, type Locale } from "@/i18n/config";
import { assistantOrigin } from "./apps";
import { PRIVATE } from "./gate";
import { ALLOW_PAGE, allowPageFor, LATER, REFUSED, repeats, REQUEST_COOKIE, REQUEST_COOKIE_SECONDS, requestFields, type ConnectRequest } from "./request";

/** A form's fields, from 8 KB at most. Null when it is longer, can't be read, or gives a field twice. */
export async function readForm(request: Request): Promise<URLSearchParams | null> {
  const body = await readRequestBody(request, 8 * 1024).catch(() => null);
  if (!body || body.tooLarge) return null;
  const fields = new URLSearchParams(body.text);
  return repeats(fields) ? null : fields;
}

export const plain = (status: number, text: string) => new Response(`${text}\n`, { status, headers: { ...PRIVATE, "Content-Type": "text/plain; charset=utf-8" } });

/** On to another address, after a form too. What the Allow page has to know goes along in its cookie, or the cookie goes. */
function go(to: string, keep: Record<string, string> | null): Response {
  const value = keep ? encodeURIComponent(new URLSearchParams(keep).toString()) : "";
  return new Response(null, {
    status: 303,
    headers: {
      ...PRIVATE,
      Location: to,
      "Set-Cookie": `${REQUEST_COOKIE}=${value}; Path=/; Max-Age=${keep ? REQUEST_COOKIE_SECONDS : 0}; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
const ourPage = (path: string, lang: Locale) => `${assistantOrigin()}${localizePath(path, lang)}`;

/** Back to the app that asked. `to` comes from answerTo(), so it is always one of the addresses we know. */
export const leaveFor = (to: string): Response => go(to, null);

/** To our own page, with the request. `later`: it says that we couldn't check the account just now. */
export const toAllowPage = (asked: ConnectRequest, lang: Locale, later = false): Response =>
  go(ourPage(allowPageFor(asked), lang), { ...requestFields(asked), ...(later ? LATER : {}) });

/** To the same page with nothing to allow: press Connect again, or (`refused`) that this one is on us. */
export const nothingToAllow = (lang: Locale, refused = false): Response => go(ourPage(ALLOW_PAGE, lang), refused ? REFUSED : null);
