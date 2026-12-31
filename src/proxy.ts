import { cronAuthFailure } from "@/lib/cron-auth";
import { isHostingerCloudflareStaging, isIsolatedD1Staging, isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { checkStagingRateLimit, stagingClientIp } from "@/lib/d1/staging-rate-limit";
import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { GEO_COOKIE, encodeGeo } from "@/lib/visitor-geo";
import { checkPublicReadLimit, rateLimitResponse } from "@/lib/rate-limit";
import { isPublicPageRead } from "@/lib/public-read-policy";
import { earlyAnswer } from "@/lib/bot-guard";
import { withAttribution } from "@/lib/attribution/proxy";
import { BOT_UA, optedOut } from "@/lib/tracking/privacy";
import { DEFAULT_LOCALE, LOCALE_COOKIE, hasLocale, isEnabledLocale, splitLocale, type Locale } from "@/i18n/config";

// Next.js 16 "proxy" convention (formerly middleware). Refreshes the Supabase
// session on each request, and routes languages:
//   /rfps      -> rewritten to /en/rfps (English keeps its URLs)
//   /fr/rfps   -> served as is (app/[lang])
//   /en/rfps   -> redirected to /rfps
// A visitor who picked French or Spanish in the switcher (NEXT_LOCALE cookie)
// is sent to that version of unprefixed links, so untranslated hrefs and
// server redirects keep their language. The browser's Accept-Language never
// redirects (crawlers and first-time visitors always get the URL they asked
// for); instead English pages offer the translation in a small banner
// (components/language-banner).

// Routes outside app/[lang], and public files.
const PASSTHROUGH = /^\/(api|embed|auth\/callback|go|ads\/go|app|_next)(\/|$)/;
const PUBLIC_FILE = /\.(?:js|mjs|css|map|json|txt|xml|webmanifest|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|mp4|webm|mp3|wav|pdf)$/i;
// File-based metadata routes (/en/opengraph-image...) are requested by their internal URL.
const METADATA_ROUTE = /\/(opengraph-image|twitter-image|icon|apple-icon)(?:[-/]|$)/;
const MONTHLY_REPORT_CSV = /^(?:\/(?:en|fr|es))?\/reports\/contract-winners\/(\d{4}-(?:0[1-9]|1[0-2]))\.csv$/;
/** Where Claude and ChatGPT read how a member signs in to the PMRFP plugin (lib/assistant). The standards fix these addresses. */
const PLUGIN_SIGN_IN: ReadonlyMap<string, string> = new Map([
  ["/.well-known/oauth-protected-resource", "resource"],
  ["/.well-known/oauth-protected-resource/api/mcp", "resource"],
  ["/.well-known/oauth-authorization-server", "sign-in"],
]);
const BOT = BOT_UA;
const COOKIE_OPTS = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const };

function withGeo(request: NextRequest, response: NextResponse) {
  // Copy Vercel's IP geolocation into a readable cookie so cached pages can
  // show U.S. visitors U.S. tenders and prices (see lib/visitor-geo).
  const geo = encodeGeo(request.headers.get("x-vercel-ip-country"), request.headers.get("x-vercel-ip-country-region"));
  if (geo && request.cookies.get(GEO_COOKIE)?.value !== geo) {
    response.cookies.set(GEO_COOKIE, geo, { path: "/", maxAge: 60 * 60 * 24 * 30, sameSite: "lax" });
  }
  return response;
}

function isPageNavigation(request: NextRequest) {
  return request.headers.get("sec-fetch-dest") === "document" && !request.headers.get("rsc");
}

/** A person opening a page (not a bot, an asset, or a client-side route fetch): where first-touch attribution is read. */
function isHumanPageView(request: NextRequest) {
  return (request.method === "GET" || request.method === "HEAD") && isPageNavigation(request) && !BOT.test(request.headers.get("user-agent") ?? "");
}

/**
 * Geo cookie on every response; the first-touch cookie on human page views
 * (lib/attribution), except for browsers that send Do-Not-Track or Global
 * Privacy Control (lib/tracking/privacy): no attribution cookie, no landing count.
 */
function finish(request: NextRequest, response: NextResponse, lang: string) {
  withGeo(request, response);
  return isHumanPageView(request) && !optedOut(request.headers) ? withAttribution(request, response, lang) : response;
}

function redirectTo(request: NextRequest, pathname: string, status: 307 | 308 = 307) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url, status);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const cronRoute = pathname.startsWith("/api/cron/");
  const staging = isIsolatedD1Staging();
  if (cronRoute && !staging) {
    const status = cronAuthFailure(request.headers.get("authorization"));
    if (status !== null) {
      return NextResponse.json(
        { error: status === 401 ? "Unauthorized" : "Cron is unavailable" },
        { status, headers: { "cache-control": "no-store" } },
      );
    }
  }
  const nativeCustomerApi = isVpsLiveCustomerAuth() &&
    (pathname === "/api/save-rfp" || pathname === "/api/rfp-interest" || /^\/api\/(?:projects|company-media)(?:\/|$)/.test(pathname));
  if ((staging && pathname.startsWith("/api/")) || nativeCustomerApi) {
    const publicR2Read = isHostingerCloudflareStaging() && request.method === "GET" &&
      /^\/api\/migration\/public-asset\/[a-f0-9]{64}$/.test(pathname);
    if ((pathname.startsWith("/api/migration/") && !publicR2Read) || cronRoute) {
      return new NextResponse(null, { status: 404 });
    }
    const bucket = request.method === "GET" || request.method === "HEAD" ? "api-read" : "api-write";
    const decision = await checkStagingRateLimit(bucket, stagingClientIp(request.headers));
    if (decision.status !== 204) {
      return NextResponse.json(
        { error: decision.status === 429 ? "rate_limit_exceeded" : "rate_limit_unavailable" },
        {
          status: decision.status,
          headers: { "cache-control": "no-store", "retry-after": String(decision.status === 429 ? decision.retry : 5) },
        },
      );
    }
  }
  // This new transport has its own preview-only gateway; it must not depend on Source Auth.
  if (/^\/api\/migration\/public-asset\/[a-f0-9]{64}$/.test(pathname) || /^\/api\/migration\/native-auth\/rfp-detail\/[a-z0-9][a-z0-9-]{0,200}$/.test(pathname) || /^\/api\/migration\/native-auth\/project-photos\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.jpg$/i.test(pathname) || pathname === "/api/migration/auth-mail" || /^\/api\/migration\/native-auth\/(sign-up|sign-up-link|sign-in-link|magic-verify|sign-in|session|sign-out|saved-rfps|profile|interest|mobile-sign-in|mobile-session|mobile-sign-out|mobile-saved-rfps|mobile-interest)$/.test(pathname)) return NextResponse.next();
  const isGet = request.method === "GET" || request.method === "HEAD";

  // Before the bot rules: it's the two companies' servers that ask, not a browser.
  const signInDoc = PLUGIN_SIGN_IN.get(pathname);
  if (signInDoc) {
    const url = request.nextUrl.clone();
    url.pathname = `/api/mcp/metadata/${signInDoc}`;
    return NextResponse.rewrite(url);
  }

  // Scanners, SEO-tool crawlers and made-up provinces get an instant bare
  // answer: no rate-limit call, no session refresh, no page render.
  const early = earlyAnswer(request.method, pathname, request.headers.get("user-agent"));
  if (early) {
    return new NextResponse(early.status === 403 ? "Forbidden" : "Not found", {
      status: early.status,
      headers: { "Cache-Control": "public, max-age=3600", "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  if (isPublicPageRead(request.method, pathname)) {
    const blocked = await checkPublicReadLimit(request);
    if (blocked) return rateLimitResponse(blocked);
  }

  // A monthly report's CSV (/reports/contract-winners/2026-09.csv, any language
  // prefix) can't share the [month] page segment, so it's served by an API route.
  const reportCsv = pathname.match(MONTHLY_REPORT_CSV);
  if (reportCsv) {
    const url = request.nextUrl.clone();
    url.pathname = `/api/reports/contract-winners/${reportCsv[1]}`;
    return NextResponse.rewrite(url);
  }

  if (PASSTHROUGH.test(pathname) || PUBLIC_FILE.test(pathname)) {
    return withGeo(request, await updateSession(request));
  }

  const first = pathname.split("/")[1];

  if (hasLocale(first)) {
    const { path } = splitLocale(pathname);
    // English has no prefix; a language that isn't open yet falls back to English.
    if (isGet && !METADATA_ROUTE.test(pathname) && (first === DEFAULT_LOCALE || !isEnabledLocale(first))) {
      const res = redirectTo(request, path, first === DEFAULT_LOCALE ? 308 : 307);
      if (first === DEFAULT_LOCALE) res.cookies.set(LOCALE_COOKIE, DEFAULT_LOCALE, COOKIE_OPTS);
      return res;
    }
    return finish(request, await updateSession(request, { lang: first, path }), first);
  }

  // Unprefixed: English, unless the visitor picked another language in the switcher.
  if (isGet) {
    const chosen = request.cookies.get(LOCALE_COOKIE)?.value;
    const target: Locale | null = isEnabledLocale(chosen) && chosen !== DEFAULT_LOCALE ? chosen : null;
    if (target) return redirectTo(request, `/${target}${pathname === "/" ? "" : pathname}`);
  }

  const rewrite = request.nextUrl.clone();
  rewrite.pathname = `/${DEFAULT_LOCALE}${pathname === "/" ? "" : pathname}`;
  return finish(request, await updateSession(request, { lang: DEFAULT_LOCALE, path: pathname, rewrite }), DEFAULT_LOCALE);
}

export const config = {
  matcher: [
    // Website widgets (/embed/*, /embed.js) and the service worker skip the
    // session refresh: they're public, framed by other sites, and must stay cacheable.
    // So does the analytics beacon (/api/t): no Auth call per page view.
    // /out/<company> (click-out redirect) also skips it: one cached lookup, no Auth call, no page logic.
    // So does the referral link (/r/<code>): count, set the referral cookie, redirect to sign-up.
    "/((?!_next/static|_next/image|embed/|out/|r/|embed\.js|sw\.js|manifest\.webmanifest|favicon.ico|api/t$|.*\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
