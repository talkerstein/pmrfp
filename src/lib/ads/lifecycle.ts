/**
 * Four separate state machines. Approval, inventory, payment and delivery
 * never share one status column, so "approved but unpaid", "paid but paused"
 * and "cancelled but still paid until the 19th" are all representable.
 */
export type ConfigStatus = "draft" | "pending_review" | "changes_requested" | "approved" | "archived";
export type ReservationStatus = "held" | "reserved" | "release_scheduled" | "released";
export type BillingStatus = "awaiting_payment" | "paid" | "past_due" | "refunded" | "disputed" | "ended";
export type InquiryStatus = "submitted" | "spam_review" | "delivered" | "acknowledged" | "qualified" | "quoted" | "won" | "lost" | "closed" | "delivery_failed";

const CONFIG: Record<ConfigStatus, ConfigStatus[]> = {
  draft: ["pending_review", "archived"],
  pending_review: ["approved", "changes_requested", "archived"],
  changes_requested: ["pending_review", "archived"],
  // A material change after approval goes back to review; the approved version keeps serving meanwhile.
  approved: ["pending_review", "archived"],
  archived: [],
};

const RESERVATION: Record<ReservationStatus, ReservationStatus[]> = {
  held: ["reserved", "released"],
  reserved: ["release_scheduled", "released"],
  release_scheduled: ["reserved", "released"],
  released: [],
};

const BILLING: Record<BillingStatus, BillingStatus[]> = {
  awaiting_payment: ["paid", "ended"],
  paid: ["past_due", "refunded", "disputed", "ended"],
  past_due: ["paid", "ended"],
  disputed: ["paid", "refunded", "ended"],
  refunded: ["ended"],
  ended: [],
};

const INQUIRY: Record<InquiryStatus, InquiryStatus[]> = {
  submitted: ["delivered", "spam_review", "delivery_failed"],
  delivery_failed: ["delivered", "delivery_failed"],
  spam_review: ["delivered", "closed"],
  delivered: ["acknowledged", "qualified", "quoted", "won", "lost", "closed"],
  acknowledged: ["qualified", "quoted", "won", "lost", "closed"],
  qualified: ["quoted", "won", "lost", "closed"],
  quoted: ["won", "lost", "closed"],
  won: ["closed"],
  lost: ["closed"],
  closed: [],
};

export const MACHINES = { config: CONFIG, reservation: RESERVATION, billing: BILLING, inquiry: INQUIRY };

export function canTransition<M extends keyof typeof MACHINES>(machine: M, from: string, to: string): boolean {
  const table = MACHINES[machine] as Record<string, string[]>;
  return (table[from] ?? []).includes(to);
}

/** Statuses a supplier may set on an inquiry from their inbox. */
export const SUPPLIER_INQUIRY_STATUSES: InquiryStatus[] = ["acknowledged", "qualified", "quoted", "won", "lost", "closed"];

export interface StatusInput {
  configStatus: ConfigStatus;
  hasApprovedCreative: boolean;
  deliveryPaused: boolean;
  emergencyDisabled: boolean;
  reservation: { status: ReservationStatus; holdExpiresAt: string | null; paidThrough: string | null; releaseAt: string | null } | null;
  billing: { status: BillingStatus; exception: string | null; cancelAtPeriodEnd: boolean; environment: "test" | "live" } | null;
}

export interface StatusSummary {
  review: { code: string; label: string };
  inventory: { code: string; label: string };
  payment: { code: string; label: string };
  delivery: { code: string; label: string; reasons: string[] };
}

const fmt = (iso: string | null) => (iso ? iso.slice(0, 10) : "—");

/** Plain-English status for the advertiser and admin screens. */
export function statusSummary(s: StatusInput, now = new Date(), deliveryOn = false): StatusSummary {
  const review = s.configStatus === "approved" || s.hasApprovedCreative
    ? s.configStatus === "pending_review" ? { code: "approved_change_in_review", label: "Approved (a change is in review)" } : { code: "approved", label: "Approved" }
    : { draft: { code: "draft", label: "Draft" }, pending_review: { code: "pending_review", label: "In review" }, changes_requested: { code: "changes_requested", label: "Changes requested" }, approved: { code: "approved", label: "Approved" }, archived: { code: "archived", label: "Archived" } }[s.configStatus];

  const r = s.reservation;
  const paidThrough = r?.paidThrough && Date.parse(r.paidThrough) >= now.getTime() ? r.paidThrough : null;
  const inventory = !r || r.status === "released"
    ? { code: "none", label: "Not reserved" }
    : r.status === "held"
      ? { code: "held", label: `Held for checkout until ${r.holdExpiresAt ? new Date(r.holdExpiresAt).toISOString().slice(11, 16) + " UTC" : "—"}` }
      : r.status === "release_scheduled"
        ? { code: "release_scheduled", label: `Yours until ${fmt(r.releaseAt)}, then released` }
        : { code: "reserved", label: `Reserved through ${fmt(r.paidThrough)}` };

  const b = s.billing;
  const testTag = b?.environment === "test" ? " (TEST mode, no money moved)" : "";
  const payment = !b
    ? { code: "none", label: "Not paid" }
    : b.exception === "late_payment_conflict"
      ? { code: "exception", label: `Paid after the hold expired and the slot was taken. PMRFP will refund or move you.${testTag}` }
      : { code: b.status, label: ({ awaiting_payment: "Awaiting payment", paid: b.cancelAtPeriodEnd ? "Paid, cancels at period end" : "Paid", past_due: "Renewal failed, in grace period", refunded: "Refunded", disputed: "Disputed", ended: "Ended" } as Record<BillingStatus, string>)[b.status] + testTag };

  const reasons: string[] = [];
  if (!deliveryOn) reasons.push("Ads are switched off site-wide until launch");
  if (!s.hasApprovedCreative) reasons.push("No approved ad yet");
  if (!paidThrough || !(r && (r.status === "reserved" || r.status === "release_scheduled"))) reasons.push("Not paid for this period");
  if (s.deliveryPaused) reasons.push("Paused by you");
  if (s.emergencyDisabled) reasons.push("Stopped by PMRFP");
  const delivery = reasons.length ? { code: s.deliveryPaused && reasons.length === 1 ? "paused" : "not_delivering", label: s.deliveryPaused && reasons.length === 1 ? "Paused" : "Not delivering", reasons } : { code: "delivering", label: "Delivering", reasons };
  return { review, inventory, payment, delivery };
}
