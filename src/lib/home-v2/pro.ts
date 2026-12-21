import type { SessionContext } from "@/lib/access/access";
import { checkoutPricing, tradePriceId } from "@/lib/billing/prices";
import { annualSaving } from "@/lib/pricing/annual";
import { PLAN_MATRIX, type MatrixRowId } from "@/lib/pricing/plan-matrix";

/**
 * Who is looking at the Trade Pro offer on the home:
 *   guest  signed out, or an admin checking what a visitor sees
 *   free   a trade (or a "just looking" account that can still become one) without Trade Pro
 *   trial  a trade inside its 14-day trial
 *   pro    already has Trade Pro: never offered an upgrade
 *   buyer  posts work and never pays: told posting is free, offered nothing
 *   other  suppliers, agents, job seekers: checkout refuses them, so no offer
 */
export type ProViewer = "guest" | "free" | "trial" | "pro" | "buyer" | "other";

export function proViewer(session: Pick<SessionContext, "hasTradeAccess" | "paid" | "trial"> & { profile: { primary_role: string | null } } | null): ProViewer {
  if (!session) return "guest";
  const role = session.profile.primary_role;
  if (role === "admin" || role === "super_admin") return "guest";
  if (session.hasTradeAccess) return !session.paid && session.trial?.status === "active" ? "trial" : "pro";
  if (role === "trade" || role === "visitor" || role === null) return "free";
  return role === "property_manager" || role === "public_buyer" ? "buyer" : "other";
}

/** Whether to show this person a way to buy Trade Pro at all (the section and the link in the top bar). */
export const canUpgrade = (v: ProViewer): boolean => v === "guest" || v === "free" || v === "trial";

export interface ProOffer {
  currency: "CAD" | "USD";
  annual: number;
  /** null when no monthly Stripe price is set: a monthly button would end in "plan unavailable". */
  monthly: number | null;
  /** What paying yearly saves against twelve monthly payments; null when it saves nothing. */
  save: number | null;
}

/** Trade Pro as this country's checkout charges it (lib/billing/prices), never a number typed on the page. */
export function proOffer(country: "CA" | "US", env: Record<string, string | undefined> = process.env): ProOffer {
  const p = checkoutPricing(country);
  // Local development has no Stripe settings, so the monthly price shows there anyway.
  const monthly = env.NODE_ENV !== "production" || Boolean(tradePriceId("pro", "monthly", country, env));
  return { currency: p.currency, annual: p.proAnnual, monthly: monthly ? p.proMonthly : null, save: monthly ? annualSaving(p)?.save ?? null : null };
}

export interface CompareRow {
  id: MatrixRowId;
  label: string;
  free: boolean | string;
  pro: boolean | string;
}

/** The rows the home compares, in order. What each plan gets comes from the plan matrix, so a tick cannot drift. */
const COMPARE: readonly [MatrixRowId, string][] = [
  ["listing", "Business profile"],
  ["search", "Directory visibility"],
  ["badge", "PMRFP website badge"],
  ["projects", "Portfolio projects"],
  ["rfp", "Full RFP access"],
  ["alerts", "Matching alerts"],
  ["interest", "Express interest"],
];

export function compareRows(): CompareRow[] {
  return COMPARE.map(([id, label]) => {
    const row = PLAN_MATRIX.find((r) => r.id === id)!;
    const cell = (n: number) => (row.kind === "check" ? n > 0 : Number.isFinite(n) ? `Up to ${n}` : "Unlimited");
    return { id, label, free: cell(row.value.free), pro: cell(row.value.pro) };
  });
}
