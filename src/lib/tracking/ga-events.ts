/**
 * Google Analytics 4 conversion events: sign-ups, finished set-ups, checkout
 * starts, paid upgrades and interest sent on a tender.
 *
 * GA4 itself loads only after the visitor accepts the cookie banner
 * (components/analytics-consent), and never for Do-Not-Track / Global
 * Privacy Control. These helpers only ever call `window.gtag`, which exists
 * only once that has happened, so declining means nothing is sent.
 *
 * No personal data: no emails, names or ids of people. Plans, roles and
 * where a click happened only.
 */

export type GaParams = Record<string, string | number | boolean | undefined>;
export interface GaConversion {
  name: string;
  params: GaParams;
}

const LOCALE = /^\/(fr|es)(?=\/|$)/;

/** A known plan name from Stripe's success URL, or undefined. Keeps free text out of GA. */
const PLANS = new Set(["pro", "seo", "featured", "realtor"]);

/**
 * The page a visitor lands on after a sign-up, a finished set-up or a paid
 * checkout, mapped to its GA4 event. Pure: path + query in, event or null out.
 */
export function landingConversion(pathname: string, search: string): GaConversion | null {
  const path = pathname.replace(LOCALE, "") || "/";
  const q = new URLSearchParams(search);

  // Sign-up form sent: the "check your email" page, which only sign-up reaches with a role.
  if (path === "/check-email" && q.get("role")) {
    const method = q.get("method");
    return { name: "sign_up", params: { method: method === "password" || method === "google" ? method : "link", role: safeRole(q.get("role")) } };
  }

  // Set-up finished (lib/auth/actions completeOnboarding).
  if (q.get("welcome") === "1" && (path === "/dashboard/company/finish" || path === "/pm-dashboard")) {
    return { name: "onboarding_complete", params: { area: path === "/pm-dashboard" ? "property_manager" : "trade" } };
  }

  // Paid: each Stripe success_url.
  const paid = paidPlan(path, q);
  if (paid) return { name: "purchase", params: { currency: "CAD", item_name: paid } };
  return null;
}

function paidPlan(path: string, q: URLSearchParams): string | null {
  if (path === "/dashboard" && q.get("welcome") === "1") {
    const plan = q.get("plan");
    return plan && PLANS.has(plan) ? `trade_${plan}` : "trade_subscription";
  }
  if (path === "/pm-dashboard/saved-vendors" && q.get("upgraded") === "1") return "pm_upgrade";
  if (path === "/dashboard/billing" && q.get("founding") === "1") return "founding_lifetime";
  if (path === "/dashboard/listings" && q.get("featured") === "1") return "marketplace_featured";
  if (path === "/intel" && q.get("checkout") === "success") return "intel";
  if (path === "/advertise" && q.get("paid") === "1") return "sponsor";
  if (path === "/spotlight/submit" && q.get("session_id")) return "spotlight";
  return null;
}

function safeRole(role: string | null): string {
  return role && /^[a-z_]{2,32}$/.test(role) ? role : "unknown";
}

type Gtag = (command: "event", name: string, params?: GaParams) => void;

/**
 * Send one GA4 event if the visitor accepted analytics. gtag may still be
 * loading right after a page change, so wait for it briefly (up to ~8 s);
 * if it never appears (declined, blocked, no GA configured) nothing is sent.
 */
export function gaEvent(name: string, params: GaParams = {}): void {
  if (typeof window === "undefined") return;
  let tries = 0;
  const send = () => {
    const gtag = (window as Window & { gtag?: Gtag }).gtag;
    if (typeof gtag === "function") {
      gtag("event", name, params);
      return;
    }
    if (++tries < 16) window.setTimeout(send, 500);
  };
  send();
}

/** Fire a landing conversion once per browser tab, so a reload doesn't count twice. */
export function sendLandingConversion(pathname: string, search: string): void {
  const hit = landingConversion(pathname, search);
  if (!hit) return;
  const key = `ga-conv:${pathname}${search}`;
  try {
    if (window.sessionStorage.getItem(key)) return;
    window.sessionStorage.setItem(key, "1");
  } catch {
    // Storage blocked: send anyway, a rare double count beats none.
  }
  gaEvent(hit.name, hit.params);
}
