import "server-only";
import type Stripe from "stripe";
import { UUID, type D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase, vpsDatabase } from "@/lib/d1/http-binding";
import { inList, readD1 } from "@/lib/lifecycle/d1";
import { getStripe } from "@/lib/stripe/server";
import { mailboxKey } from "../../../workers/d1-api/customer-signup";
import {
  checkoutProduct, groupCheckouts,
  type CheckoutRow, type DigestInput, type DigestWindow, type LeftCheckout, type UnconfirmedSignup, type UnfinishedAccount,
} from "./digest";

/**
 * The rows behind the morning "did not finish" email (lib/registration/digest),
 * read on the live (D1) path:
 *  - sign-up requests never confirmed: auth `_auth_pending_signup` with
 *    confirmed=0, leaving out an address that has an account since (Google);
 *  - accounts that never finished set-up: app `users_profile` with
 *    onboarding_completed=0;
 *  - checkout pages opened and not paid: Stripe itself, because the billing
 *    writer keeps nothing about an expired checkout but its event id.
 * Read only. A failed database read fails the run; a failed Stripe read is
 * reported in the email as unknown, never as "no checkouts".
 */

/** The part of the Stripe client this reads; a test passes its own. */
export interface CheckoutLister {
  checkout: {
    sessions: {
      list(params: Stripe.Checkout.SessionListParams): { autoPagingToArray(options: { limit: number }): Promise<Stripe.Checkout.Session[]> };
    };
  };
}

export interface DigestSources { auth: D1Binding; app: D1Binding; stripe: CheckoutLister | null }

/** Most rows read per source in one run: far above a real day, a cap on a flood. */
const ROW_CAP = 1000;

export function liveDigestSources(): DigestSources {
  return { auth: vpsDatabase("auth"), app: vpsAppDatabase(), stripe: process.env.STRIPE_SECRET_KEY ? getStripe() : null };
}

interface PendingRow { email: string; name: string | null; role: string; lang: string; signedUpAt: string; orgKind: string | null; company: string | null }
interface AccountRow { id: string; email: string; name: string | null; role: string; createdAt: string; done: number }

const buyerKind = (value: unknown): UnfinishedAccount["buyerKind"] =>
  value === "builder" ? "builder" : value === "landlord" ? "landlord" : null;

const uuid = (value: string | null | undefined): string | null => value && UUID.test(value) ? value.toLowerCase() : null;

export function checkoutRow(s: Stripe.Checkout.Session): CheckoutRow {
  return {
    id: s.id,
    created: s.created,
    status: s.status ?? null,
    email: s.customer_details?.email ?? s.customer_email ?? null,
    userId: uuid(s.metadata?.user_id),
    orgId: uuid(s.metadata?.organization_id),
    product: checkoutProduct(s.metadata, s.mode),
    amount: s.amount_total ?? null,
    currency: s.currency ?? null,
    expiresAt: s.expires_at ?? null,
  };
}

async function readCheckouts(stripe: CheckoutLister, from: Date): Promise<CheckoutRow[] | null> {
  try {
    // From the start of the period to now: a payment made after the period still counts as paid.
    const sessions = await stripe.checkout.sessions.list({ created: { gte: Math.floor(from.getTime() / 1000) }, limit: 100 })
      .autoPagingToArray({ limit: ROW_CAP });
    return sessions.map(checkoutRow);
  } catch {
    console.error("[signup-digest] Stripe checkouts unavailable");
    return null;
  }
}

export async function loadDigestInput(window: DigestWindow, sources: DigestSources = liveDigestSources()): Promise<DigestInput> {
  const from = window.from.toISOString();
  const to = window.to.toISOString();
  const [pending, accounts, sessions] = await Promise.all([
    readD1<PendingRow>(sources.auth, `SELECT p.email,p.name,p.role,p.lang,p.signed_up_at AS signedUpAt,
        CASE WHEN json_valid(p.preferences) THEN json_extract(p.preferences,'$.org_kind') END AS orgKind,
        CASE WHEN json_valid(p.preferences) THEN json_extract(p.preferences,'$.pref_company') END AS company
      FROM _auth_pending_signup p
      WHERE p.confirmed=0 AND julianday(p.signed_up_at)>=julianday(?) AND julianday(p.signed_up_at)<julianday(?)
        AND NOT EXISTS (SELECT 1 FROM user WHERE ${mailboxKey}=p.mailbox)
      ORDER BY p.signed_up_at DESC,p.mailbox LIMIT ${ROW_CAP}`, from, to),
    readD1<AccountRow>(sources.app, `SELECT id,email,full_name AS name,primary_role AS role,created_at AS createdAt,
        onboarding_completed AS done
      FROM users_profile
      WHERE status='active' AND primary_role NOT IN ('admin','super_admin')
        AND julianday(created_at)>=julianday(?) AND julianday(created_at)<julianday(?)
      ORDER BY created_at DESC,id LIMIT ${ROW_CAP}`, from, to),
    sources.stripe ? readCheckouts(sources.stripe, window.from) : Promise.resolve(null),
  ]);

  const open = accounts.filter((a) => Number(a.done) !== 1);
  // Optional context, never a reason to fail: what kind of buyer, from the sign-up form.
  const buyerIds = open.filter((a) => a.role === "property_manager").map((a) => a.id);
  const kinds = new Map((buyerIds.length ? await readD1<{ id: string; orgKind: string | null }>(sources.auth,
    `SELECT user_id AS id,CASE WHEN json_valid(metadata) THEN json_extract(metadata,'$.raw_user_meta_data.org_kind') END AS orgKind
      FROM _auth_source_metadata WHERE user_id ${inList}`, JSON.stringify(buyerIds)).catch(() => []) : []).map((r) => [r.id, r.orgKind]));

  const unconfirmed: UnconfirmedSignup[] = pending.map((p) => ({
    email: p.email, name: p.name, role: p.role, buyerKind: buyerKind(p.orgKind),
    company: typeof p.company === "string" ? p.company : null, lang: p.lang, signedUpAt: p.signedUpAt,
  }));
  const unfinished: UnfinishedAccount[] = open.map((a) => ({
    userId: a.id, email: a.email, name: a.name, role: a.role, buyerKind: buyerKind(kinds.get(a.id)), createdAt: a.createdAt,
  }));

  let checkouts: LeftCheckout[] | null = null;
  let completedCheckouts: number | null = null;
  if (sessions) {
    const grouped = groupCheckouts(sessions, window);
    const orgIds = [...new Set(grouped.left.map((c) => c.orgId).filter((id): id is string => !!id))];
    const names = new Map((orgIds.length ? await readD1<{ id: string; name: string }>(sources.app,
      `SELECT id,name FROM organizations WHERE id ${inList}`, JSON.stringify(orgIds)).catch(() => []) : []).map((r) => [r.id, r.name]));
    checkouts = grouped.left.map((c) => ({ ...c, company: c.orgId ? names.get(c.orgId) ?? null : null }));
    completedCheckouts = grouped.completed;
  }

  return {
    window, unconfirmed, unfinished, checkouts, completedCheckouts,
    finishedSetup: accounts.length - open.length,
  };
}
