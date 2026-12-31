/**
 * What My bids says about one job. The page and the plugin for Claude and
 * ChatGPT (lib/assistant) both ask here, so a member never gets two answers.
 */
import type { SavedRfpItem } from "@/lib/d1/contracts";
import { daysUntil, isPastContract } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { displayTitle } from "@/lib/tenders/title";

/** `listed`: the same job on the public board's shared copy, when it is still there. */
export function bidState(saved: SavedRfpItem, listed: RfpListItem | undefined) {
  const deadline = listed?.deadline ?? saved.deadline ?? null;
  const sourceType = listed?.sourceType ?? saved.sourceType ?? null;
  const days = daysUntil(deadline);
  /** An award notice someone saved: nothing to bid on, so no room. */
  const award = isPastContract({ slug: saved.slug, sourceType });
  return {
    title: cleanTenderTitle(listed?.title ?? displayTitle(saved.title, sourceType).title),
    sourceType,
    deadline,
    days,
    award,
    // The board's copy counts its days in UTC and calls a job closed on the evening of its last day: the database and the bidder's own day decide.
    closed: award || (saved.status ? saved.status !== "published" : Boolean(listed && listed.status !== "open")) || (days !== null && days < 0),
    /** The job still has a public page (a manager's job that ended has none). */
    hasPage: Boolean(listed) || !saved.status || saved.status === "published" || (saved.status === "archived" && sourceType === "public_source"),
  };
}

/** Soonest closing first, no date last. */
export const byClosing = (a: { deadline: string | null; slug: string }, b: { deadline: string | null; slug: string }) =>
  (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.slug.localeCompare(b.slug);
