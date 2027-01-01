/**
 * What My bids says about one job. The page and the plugin for Claude and
 * ChatGPT (lib/assistant) both ask here, so a member never gets two answers.
 */
import type { SavedRfpItem } from "@/lib/d1/contracts";
import { daysLeft } from "@/lib/data/closing-day";
import { isPastContract } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { displayTitle } from "@/lib/tenders/title";

/** `listed`: the same job on the public board's shared copy, when it is still there. */
export function bidState(saved: SavedRfpItem, listed: RfpListItem | undefined) {
  const deadline = listed?.deadline ?? saved.deadline ?? null;
  const sourceType = listed?.sourceType ?? saved.sourceType ?? null;
  // The saved copy names no province, so a job that has left the board is counted on Toronto's day.
  const days = daysLeft(deadline, listed?.province);
  /** An award notice someone saved: nothing to bid on, so no room. */
  const award = isPastContract({ slug: saved.slug, sourceType });
  return {
    title: cleanTenderTitle(listed?.title ?? displayTitle(saved.title, sourceType).title),
    sourceType,
    deadline,
    days,
    award,
    // The database knows first when a job was taken down; its last day ends where the job is, like on the board.
    closed: award || (saved.status ? saved.status !== "published" : Boolean(listed && listed.status !== "open")) || (days !== null && days < 0),
    /** The job still has a public page (a manager's job that ended has none). */
    hasPage: Boolean(listed) || !saved.status || saved.status === "published" || (saved.status === "archived" && sourceType === "public_source"),
  };
}

/** Soonest closing first, no date last. */
export const byClosing = (a: { deadline: string | null; slug: string }, b: { deadline: string | null; slug: string }) =>
  (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.slug.localeCompare(b.slug);
