/**
 * Supplier advertising: switches and settings, all read from the environment.
 *
 * Everything defaults to OFF / test. Production delivery needs an explicit
 * launch decision: PMRFP_ADS_ENABLED=1 plus a signing secret. Live billing
 * additionally needs PMRFP_ADS_ENVIRONMENT=live and explicit Stripe Price IDs.
 */
export type AdsEnvironment = "test" | "live";

type Env = Record<string, string | undefined>;

const truthy = (v: string | undefined) => v === "1" || v === "true" || v === "enabled";

/** Local builds use a fixed secret; production refuses to sign without a real one. */
const LOCAL_ONLY_SECRET = "pmrfp-ads-local-development-secret-not-for-production";

export const DEFAULT_MIN_SCORE = 65;
/** Checkout sessions last 30 minutes (Stripe's minimum); the hold outlives them by 5. */
export const CHECKOUT_MINUTES = 30;
export const HOLD_MINUTES = CHECKOUT_MINUTES + 5;
/** Grace after a failed renewal before the inventory key is released. */
export const RENEWAL_GRACE_DAYS = 7;
/** How long a served decision token stays valid for counting. */
export const DECISION_TTL_SECONDS = 24 * 60 * 60;
/** Inquiry forms opened from an ad stay attributable this long. */
export const INQUIRY_ATTRIBUTION_DAYS = 7;

export function isProduction(env: Env = process.env) {
  return env.NODE_ENV === "production";
}

/** Isolated VPS fixture with a sandbox-only key and a dedicated public origin. */
export function adsStagingFixture(env: Env = process.env) {
  return env.PMRFP_ADS_STAGING_FIXTURE === "enabled" &&
    env.NEXT_PUBLIC_SITE_URL === "https://pmrfp-ads-staging.talkerstein.ca" &&
    env.STRIPE_SECRET_KEY?.startsWith("sk_test_") === true &&
    env.PMRFP_ADS_ENVIRONMENT === "test";
}

/** Public delivery switch. Off unless explicitly enabled. */
export function adsDeliveryEnabled(env: Env = process.env) {
  if (!truthy(env.PMRFP_ADS_ENABLED)) return false;
  // Production never delivers without a real signing secret.
  return !isProduction(env) || Boolean(signingSecret(env));
}

/** Advertiser self-service pages (setup, drafts, checkout). Separate from delivery. */
export function adsSelfServeEnabled(env: Env = process.env) {
  return truthy(env.PMRFP_ADS_SELF_SERVE) || !isProduction(env);
}

export function adsEnvironment(env: Env = process.env): AdsEnvironment {
  return isProduction(env) && env.PMRFP_ADS_ENVIRONMENT === "live" ? "live" : "test";
}

export function signingSecret(env: Env = process.env): string | null {
  const s = env.PMRFP_ADS_SIGNING_SECRET?.trim();
  if (s && s.length >= 32) return s;
  return isProduction(env) ? null : LOCAL_ONLY_SECRET;
}

export function minScore(env: Env = process.env) {
  const n = Number(env.PMRFP_ADS_MIN_SCORE);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n) : DEFAULT_MIN_SCORE;
}

export type AdPlan = "pilot_30d" | "monthly";

/**
 * One price, picked by the board on 2 December 2026: CAD 199 per trade and
 * province, either 30 days that do not renew or monthly. Test mode builds the amount on the
 * server; live mode refuses to start a checkout without explicit Price IDs.
 */
export const PLAN_DEFAULTS: Record<AdPlan, { amountMinor: number; currency: "CAD"; renewal: "non_renewing" | "recurring"; days: number; label: string }> = {
  pilot_30d: { amountMinor: 19900, currency: "CAD", renewal: "non_renewing", days: 30, label: "30 days, does not renew" },
  monthly: { amountMinor: 19900, currency: "CAD", renewal: "recurring", days: 30, label: "Monthly, renews until cancelled" },
};

export function planPrice(plan: AdPlan, env: Env = process.env) {
  const base = PLAN_DEFAULTS[plan];
  const key = plan === "pilot_30d" ? "PMRFP_ADS_PILOT_AMOUNT_MINOR" : "PMRFP_ADS_MONTHLY_AMOUNT_MINOR";
  const override = Number(env[key]);
  return { ...base, amountMinor: Number.isInteger(override) && override > 0 ? override : base.amountMinor };
}

/** Live Stripe Price ID for a plan, or null (then live checkout is refused). */
export function livePriceId(plan: AdPlan, env: Env = process.env): string | null {
  const v = plan === "pilot_30d" ? env.PMRFP_ADS_STRIPE_PRICE_PILOT : env.PMRFP_ADS_STRIPE_PRICE_MONTHLY;
  return v && /^price_[A-Za-z0-9]+$/.test(v) ? v : null;
}

/** Which payment path runs: Stripe test mode, Stripe live, or the local test adapter. */
export function paymentAdapter(env: Env = process.env): "stripe_test" | "stripe_live" | "test_adapter" | "unavailable" {
  const key = env.STRIPE_SECRET_KEY ?? "";
  if (adsEnvironment(env) === "live") return key.startsWith("sk_live_") ? "stripe_live" : "unavailable";
  if (env.PMRFP_ADS_PAYMENT_ADAPTER === "test_adapter") return isProduction(env) ? "unavailable" : "test_adapter";
  if (key.startsWith("sk_test_")) return "stripe_test";
  return isProduction(env) ? "unavailable" : "test_adapter";
}

/** Where supplier inquiries go: "test_log" records only; "email" sends through the site mailer. */
export function inquiryDelivery(env: Env = process.env): "test_log" | "email" {
  return isProduction(env) && adsEnvironment(env) === "live" && env.PMRFP_ADS_INQUIRY_DELIVERY === "email" ? "email" : "test_log";
}

export const SUPPLIER_AD_PRODUCT = "pmrfp_supplier_ad";
