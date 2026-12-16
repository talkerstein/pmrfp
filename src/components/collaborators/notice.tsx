import { CheckCircle2, CircleAlert } from "lucide-react";
import type { Messages } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";

type T = Messages["collab"];

/** The ?done= / ?problem= line after a collaborator action. Unknown keys show nothing. */
export function Notice({ done, problem, t, limits }: { done?: string; problem?: string; t: T; limits?: { project: number; daily: number } }) {
  const ok = done && done in t.done ? t.done[done as keyof T["done"]] : null;
  const bad = !ok && problem && problem in t.problems ? t.problems[problem as keyof T["problems"]] : null;
  if (ok) {
    return (
      <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 p-3 text-sm font-medium text-teal-ink">
        <CheckCircle2 className="size-4 shrink-0" /> {ok}
      </p>
    );
  }
  if (bad) {
    const n = problem === "limit_project" ? limits?.project : problem === "limit_daily" ? limits?.daily : undefined;
    return (
      <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        <CircleAlert className="size-4 shrink-0" /> {n === undefined ? bad : fmt(bad, { n })}
      </p>
    );
  }
  return null;
}
