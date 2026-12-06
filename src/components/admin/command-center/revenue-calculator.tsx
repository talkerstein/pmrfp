"use client";

import { useId, useState } from "react";
import { MAX_MONTHS, projectRevenue } from "@/lib/admin/command-center/calculator";
import { formatMoney } from "@/lib/admin/command-center/format";

export interface RevenueCalculatorProps {
  /** Paying customers and monthly revenue (CAD) today; null = could not be read, so the projection starts from zero. */
  payingNow: number | null;
  mrrNow: number | null;
  /** Where today's numbers come from, e.g. "the live numbers" or "the sample". */
  startSource: string;
  monthlyPrice: number;
  yearlyPrice: number;
  /** The monthly revenue goal, CAD. */
  goal: number;
  /** Starting assumptions, each with where it came from. */
  assumptions: {
    signupsPerWeek: { value: number; from: string };
    payRatePct: { value: number; from: string };
    churnPct: { value: number; from: string };
    yearlySharePct: { value: number; from: string };
  };
}

type Field = keyof RevenueCalculatorProps["assumptions"];

const FIELDS: { key: Field; label: string; max?: number }[] = [
  { key: "signupsPerWeek", label: "New sign-ups per week" },
  { key: "payRatePct", label: "% of sign-ups who end up paying", max: 100 },
  { key: "churnPct", label: "% of paying customers who cancel each month", max: 100 },
  { key: "yearlySharePct", label: "% of new payers who pick the yearly plan", max: 100 },
];

const whole = (n: number) => Math.round(n).toLocaleString("en-CA");

/** Editable assumptions in, monthly revenue out. All the math is in lib/admin/command-center/calculator. */
export function RevenueCalculator(props: RevenueCalculatorProps) {
  const id = useId();
  const [text, setText] = useState<Record<Field, string>>(() => ({
    signupsPerWeek: String(props.assumptions.signupsPerWeek.value),
    payRatePct: String(props.assumptions.payRatePct.value),
    churnPct: String(props.assumptions.churnPct.value),
    yearlySharePct: String(props.assumptions.yearlySharePct.value),
  }));
  const value = (key: Field) => {
    const n = Number(text[key]);
    return Number.isFinite(n) ? n : 0;
  };
  // Sixty small steps: cheap enough to run on every keystroke.
  const { payingNow, mrrNow } = props;
  const result = projectRevenue({
    payingNow: payingNow ?? 0,
    mrrNow: mrrNow ?? 0,
    signupsPerWeek: value("signupsPerWeek"),
    payRatePct: value("payRatePct"),
    churnPct: value("churnPct"),
    yearlySharePct: value("yearlySharePct"),
    monthlyPrice: props.monthlyPrice,
    yearlyPrice: props.yearlyPrice,
  }, props.goal);

  const goalLine = result.monthsToGoal === 0
    ? `Monthly revenue is already at ${formatMoney(props.goal)} or more.`
    : result.monthsToGoal === null
      ? `At these assumptions monthly revenue does not reach ${formatMoney(props.goal)} within ${MAX_MONTHS / 12} years.`
      : `At these assumptions monthly revenue reaches ${formatMoney(props.goal)} in about ${result.monthsToGoal} ${result.monthsToGoal === 1 ? "month" : "months"}.`;

  return (
    <div className="space-y-4">
      <p className="text-sm">
        {payingNow !== null && mrrNow !== null
          ? <>Starting point, from {props.startSource}: {whole(payingNow)} paying {payingNow === 1 ? "customer" : "customers"} and {formatMoney(mrrNow)} a month.</>
          : <>Starting point: today&apos;s paying customers could not be read, so this starts from zero.</>}
        {" "}Prices: {formatMoney(props.monthlyPrice)} a month or {formatMoney(props.yearlyPrice)} a year.
      </p>

      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-medium">Assumptions (change any of them)</legend>
        {FIELDS.map((f) => (
          <div key={f.key} className="rounded-md border border-border bg-card p-3">
            <label htmlFor={`${id}-${f.key}`} className="block text-sm font-medium">{f.label}</label>
            <input
              id={`${id}-${f.key}`}
              type="number"
              inputMode="decimal"
              min={0}
              max={f.max}
              step="any"
              value={text[f.key]}
              onChange={(e) => setText((t) => ({ ...t, [f.key]: e.target.value }))}
              className="mt-2 w-full rounded-md border border-border bg-background px-3 py-2 text-base tabular-nums"
            />
            <p className="mt-1 text-xs text-muted-foreground">{props.assumptions[f.key].from}</p>
          </div>
        ))}
      </fieldset>

      <div className="rounded-md border border-border bg-card p-3">
        <h3 className="text-sm font-medium">Monthly revenue if nothing else changes</h3>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-4">
          {result.points.map((p) => (
            <div key={p.months}>
              <dt className="text-xs text-muted-foreground">After {p.months} {p.months === 1 ? "month" : "months"}</dt>
              <dd className="font-semibold tabular-nums">{formatMoney(p.mrr)} a month</dd>
              <dd className="text-xs text-muted-foreground">about {whole(p.customers)} paying</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm">{goalLine}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          About {result.newPayersPerMonth.toLocaleString("en-CA")} new paying customers a month, each worth{" "}
          {formatMoney(result.blendedPrice)} a month on average.
        </p>
      </div>

      <div className="rounded-md border border-border bg-card p-3">
        <h3 className="text-sm font-medium">Customers needed at today&apos;s prices</h3>
        <ul className="mt-2 space-y-1 text-sm">
          {result.needed.map((n) => (
            <li key={n.target}>
              <span className="font-semibold tabular-nums">{formatMoney(n.target)} a month:</span>{" "}
              {whole(n.allMonthly)} monthly customers, or {whole(n.allYearly)} yearly customers
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
