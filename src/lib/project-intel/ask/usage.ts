/**
 * Who may ask, and how many research units they have this month.
 *
 * Set by Rishon 2026-12-02; not a price change: Ask is new, so no existing
 * customer loses anything. Paying Trade Pro or Award Intelligence customers
 * get 20 units a month; an active 14-day trial gets 5; everyone else sees the
 * project pages (facts free, derived insights behind the existing Pro gate)
 * but cannot ask. Prices on the pricing page are untouched.
 *
 * Units: a standard answer is 1, a deep answer (live permit lookups) is 2.
 * Reused (cached) answers, clarifying questions, limited or insufficient
 * answers and failed verifications cost 0. Units are counted from
 * intel_answers, scoped to one organization, by Toronto calendar month.
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { torontoToday } from "../util";

export const ASK_ALLOWANCE = { paid: 20, trial: 5 } as const;
export const UNIT_COST = { cached: 0, standard: 1, deep: 2 } as const;

export type AskPlan = "paid" | "trial" | "none";

export function askPlanOf(session: { paid?: boolean; hasTradeAccess?: boolean; hasIntelAccess?: boolean } | null): AskPlan {
  if (!session) return "none";
  if (session.paid || session.hasIntelAccess) return "paid";
  if (session.hasTradeAccess) return "trial";
  return "none";
}

/** The organization an answer belongs to. A user with no company gets a private scope of their own. */
export function askScope(session: { userId: string; organization: { id: string } | null }): string {
  return session.organization?.id ?? `user:${session.userId}`;
}

/**
 * Start of the current Toronto month as a UTC ISO instant. Toronto is UTC-5
 * in winter and UTC-4 in summer; the offset is read for the 1st itself.
 */
export function monthStart(now: Date): string {
  const month = torontoToday(now).slice(0, 7);
  const probe = new Date(`${month}-01T12:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }).formatToParts(probe);
  const torontoHour = Number(parts.find((p) => p.type === "hour")?.value ?? 7);
  const offset = 12 - torontoHour;
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1, offset, 0, 0)).toISOString();
}

export interface Allowance {
  plan: AskPlan;
  limit: number;
  used: number;
  remaining: number;
  periodStart: string;
}

export async function unitsUsed(db: D1Binding, organizationId: string, sinceIso: string): Promise<number> {
  const row = await db
    .prepare("SELECT COALESCE(SUM(charged_units),0) AS n FROM intel_answers WHERE organization_id=? AND created_at>=?")
    .bind(organizationId, sinceIso)
    .first<{ n: number }>();
  return Number(row?.n ?? 0);
}

export async function allowanceFor(db: D1Binding, organizationId: string, plan: AskPlan, now: Date): Promise<Allowance> {
  const periodStart = monthStart(now);
  const limit = plan === "none" ? 0 : ASK_ALLOWANCE[plan];
  const used = plan === "none" ? 0 : await unitsUsed(db, organizationId, periodStart);
  return { plan, limit, used, remaining: Math.max(0, limit - used), periodStart };
}
