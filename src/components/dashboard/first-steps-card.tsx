import Link from "@/i18n/link";
import { ArrowRight, Check } from "lucide-react";
import type { FirstStep } from "@/lib/home-v2/first-steps";
import { getT } from "@/i18n/server";
import { fmt } from "@/i18n/format";

/** The property manager's first steps, ticked off from their real records. */
export function FirstStepsCard({ steps }: { steps: FirstStep[] }) {
  const t = getT("pm").home.firstSteps;
  const done = steps.filter((s) => s.done).length;
  return (
    <section className="mt-6 rounded-lg border border-border bg-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{t.title}</h2>
        <p className="text-sm text-muted-foreground">{fmt(t.progress, { done, total: steps.length })}</p>
      </div>
      <ol className="mt-4 grid gap-2">
        {steps.map((s) => (
          <li key={s.key}>
            {s.done ? (
              <span className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground">
                <Check className="size-5 shrink-0 text-teal-700" aria-hidden />
                <span className="line-through">{t[s.key]}</span>
                <span className="sr-only">{t.done}</span>
              </span>
            ) : (
              <Link href={s.href} className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-border px-3 text-sm font-medium hover:border-teal-300 hover:bg-teal-50/60">
                {t[s.key]} <ArrowRight className="size-4 shrink-0 text-teal-700" aria-hidden />
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
