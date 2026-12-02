/**
 * Owner replies to client reviews: the pure rules, shared by the server
 * action, the dashboard and the tests.
 *
 * One reply per review, written by the company's owner or an admin on its
 * account, on a review that is already published. A reply is final once
 * saved (no edit), so the form asks the owner to read it first.
 */

export const REPLY_MIN = 2;
export const REPLY_MAX = 1000;

export type ReplyError = "empty" | "long";

export type ParsedReply = { ok: true; reply: string } | { ok: false; error: ReplyError };

/** Trim, collapse runs of blank lines, and check the length. */
export function parseReviewReply(raw: unknown): ParsedReply {
  const reply = (typeof raw === "string" ? raw : "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (reply.length < REPLY_MIN) return { ok: false, error: "empty" };
  if (reply.length > REPLY_MAX) return { ok: false, error: "long" };
  return { ok: true, reply };
}

/** A review the company can still answer: published, and not answered yet. */
export function canReplyTo(review: { status: string; reply: string | null }): boolean {
  return review.status === "published" && !review.reply?.trim();
}

/** A published review as its company sees it in the dashboard. */
export interface OwnerReview {
  id: string;
  reviewerName: string;
  reviewerCompany: string | null;
  rating: number;
  body: string;
  projectTitle: string | null;
  reply: string | null;
  replyAt: string | null;
  createdAt: string;
}

/** Outcome codes the reply form turns into dash.reviewReplies.errors.* copy. */
export type ReplyFailure = ReplyError | "signIn" | "unavailable" | "failed";
