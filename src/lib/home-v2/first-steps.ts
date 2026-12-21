/**
 * What a new property manager or condo board does first. Contractors and
 * suppliers already have this on their own dashboard (bid criteria, profile
 * completion, photo projects); buyers had nothing between "welcome" and an
 * empty table.
 */
export type FirstStepKey = "property" | "trade" | "post";

export interface FirstStep {
  key: FirstStepKey;
  href: string;
  done: boolean;
}

export interface FirstStepsInput {
  /** null: the property tools are not switched on for this account. */
  hasProperty: boolean | null;
  /** null: the saved-contractor list is not switched on. */
  savedTrades: number | null;
  /** Projects sent in, whatever became of them. */
  posted: number;
}

/** Only steps the account can take today, in order. Null once they are all done. */
export function firstSteps(input: FirstStepsInput): FirstStep[] | null {
  const steps: FirstStep[] = [];
  if (input.hasProperty !== null) steps.push({ key: "property", href: "/pm-dashboard/properties/new", done: input.hasProperty });
  if (input.savedTrades !== null) steps.push({ key: "trade", href: "/directory", done: input.savedTrades > 0 });
  steps.push({ key: "post", href: "/pm-dashboard/rfps/new", done: input.posted > 0 });
  return steps.every((s) => s.done) ? null : steps;
}
