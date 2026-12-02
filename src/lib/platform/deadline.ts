/**
 * Deadline tile colour, from the real closing date only (design system board):
 * red at 2 days or less, amber at 7 days or less, neutral after that or when
 * the buyer gave no date.
 */
export type DeadlineTone = "now" | "soon" | "later";

export function deadlineTone(days: number | null): DeadlineTone {
  if (days === null) return "later";
  if (days <= 2) return "now";
  if (days <= 7) return "soon";
  return "later";
}
