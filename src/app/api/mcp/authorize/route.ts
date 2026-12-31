import { nothingToAllow, plain, toAllowPage } from "@/lib/assistant/form";
import { assistantDb } from "@/lib/assistant/gate";
import { readConnectRequest } from "@/lib/assistant/request";
import { DEFAULT_LOCALE, isEnabledLocale, LOCALE_COOKIE, type Locale } from "@/i18n/config";
import { preferredLocale, readCookie } from "@/i18n/switch";

/** The language they chose on the site, or else their browser's: they never picked this page's address, and it has no switch. */
function languageOf({ headers }: Request): Locale {
  const chosen = readCookie(headers.get("cookie") ?? "", LOCALE_COOKIE);
  return isEnabledLocale(chosen) ? chosen : (preferredLocale(headers.get("accept-language")) ?? DEFAULT_LOCALE);
}

/**
 * GET: where Claude or ChatGPT sends a member who pressed Connect. It checks
 * what the app asks for and goes on to our own page, where the member signs
 * in and says yes or no. A request that isn't right ends on that page too:
 * it never sends anyone to an address we don't know.
 */
export function GET(request: Request) {
  if (!assistantDb()) return plain(404, "Not found");
  const asked = readConnectRequest(new URL(request.url).searchParams);
  if (!("wrong" in asked)) return toAllowPage(asked, languageOf(request));
  // "app" here means Claude or ChatGPT moved one of its addresses: see APPS in lib/assistant/apps.
  console.warn("[assistant] connect refused:", asked.wrong);
  return nothingToAllow(languageOf(request), true);
}
