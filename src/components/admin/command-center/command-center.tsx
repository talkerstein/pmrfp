import Link from "@/i18n/link";
import { StatCard } from "@/components/dashboard/stat-card";
import type { JobGroup } from "@/lib/admin/command-center/automations";
import type { Check, CheckStatus } from "@/lib/admin/command-center/checks";
import { arrOf, formatByCurrency, formatMoney, mrrCad, MRR_GOAL } from "@/lib/admin/command-center/money";
import type { AutomationRow, CommandCenterData, WeekRow } from "@/lib/admin/command-center/model";
import { THRESHOLDS } from "@/lib/admin/command-center/thresholds";
import { ago, change, clockTime, shortDay } from "@/lib/admin/command-center/weeks";
import { PRICING } from "@/lib/site";
import { pct } from "@/lib/tracking/report";
import { RevenueCalculator } from "./revenue-calculator";

const n = (v: number) => v.toLocaleString("en-CA");
const plural = (count: number, one: string, many: string) => (count === 1 ? one : many);

const SECTIONS = [
  { id: "money", title: "Money" },
  { id: "week", title: "This week" },
  { id: "funnel", title: "Funnel" },
  { id: "broken", title: "What's broken" },
  { id: "attention", title: "Needs you" },
  { id: "constraint", title: "Biggest constraint" },
  { id: "automations", title: "Automations" },
  { id: "calculator", title: "Calculator" },
  { id: "costs", title: "Costs" },
] as const;

function Section({ id, title, line, how, children }: {
  id: (typeof SECTIONS)[number]["id"];
  title: string;
  line: string;
  how: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-20 border-t border-border pt-6">
      <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{line}</p>
      <div className="mt-4">{children}</div>
      <details className="mt-3 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none">How this is counted</summary>
        <div className="mt-2 space-y-1.5">{how}</div>
      </details>
    </section>
  );
}

function CouldNotLoad({ what }: { what: string }) {
  return (
    <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">
      Could not load {what}. Refresh the page. If it stays like this, tell Dev.
    </p>
  );
}

const STATUS: Record<CheckStatus, { label: string; dot: string }> = {
  red: { label: "Red", dot: "bg-red-600" },
  amber: { label: "Amber", dot: "bg-amber-500" },
  green: { label: "Green", dot: "bg-emerald-600" },
  unknown: { label: "Unknown", dot: "bg-slate-400" },
};

function StatusLabel({ status }: { status: CheckStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
      <span aria-hidden className={`inline-block h-2.5 w-2.5 rounded-full ${STATUS[status].dot}`} />
      {STATUS[status].label}
    </span>
  );
}

/* ------------------------------------------------------------------ 1. Money */

function MoneySection({ data }: { data: CommandCenterData }) {
  const money = data.money;
  if (!money.ok) {
    return (
      <Section id="money" title="Money" line="How much we make." how={<MoneyHow />}>
        <CouldNotLoad what="the subscriptions" />
        <StripeLine stripe={data.stripe} />
      </Section>
    );
  }
  const { summary: s, goal, daysLeft } = money.value;
  const sharePct = Math.round(goal.share * 100);
  const lifetime = formatByCurrency(s.lifetime.amounts);
  return (
    <Section
      id="money" title="Money"
      line={`${n(s.paying)} paying ${plural(s.paying, "customer brings", "customers bring")} in ${formatByCurrency(s.mrr)} a month.`}
      how={<MoneyHow />}
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Paying customers" value={n(s.paying)} hint={`${n(s.monthly)} monthly, ${n(s.yearly)} yearly`} href="/admin/subscriptions" />
        <StatCard label="Monthly revenue (MRR)" value={formatByCurrency(s.mrr)} hint="every month" />
        <StatCard label="Yearly run rate (ARR)" value={formatByCurrency(arrOf(s))} hint="monthly revenue x 12" />
        <StatCard label="Goal reached" value={`${sharePct}%`} hint={MRR_GOAL.label} />
      </div>
      <div className="mt-4 rounded-lg border border-border bg-card p-4">
        <p className="text-sm">
          {goal.reached
            ? `The goal of ${MRR_GOAL.label} is reached.`
            : `${formatMoney(goal.gapCad)} a month to go, ${daysLeft >= 0 ? `${n(daysLeft)} ${plural(daysLeft, "day", "days")} left` : "past the date"}: ${n(goal.monthlySubscribersNeeded)} more monthly ${plural(goal.monthlySubscribersNeeded, "subscriber", "subscribers")} at ${formatMoney(PRICING.proMonthly)}.`}
        </p>
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar" aria-label="Progress to the monthly revenue goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={sharePct}
        >
          <div className="h-full rounded-full bg-teal-600" style={{ width: `${sharePct}%` }} />
        </div>
      </div>
      <ul className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <li>Free access (comped, or a CA$0 plan): <strong>{n(s.free)}</strong></li>
        <li>
          Founding lifetime: <strong>{n(s.lifetime.count)}</strong>
          {s.lifetime.count > 0 && <span className="text-muted-foreground"> ({lifetime} one-time, not monthly revenue)</span>}
        </li>
        <li>Payment failing, Stripe is retrying: <strong>{n(s.paymentFailing)}</strong></li>
        <li>On a free trial in Stripe: <strong>{n(s.trialing)}</strong></li>
        {s.testLeftOut > 0 && <li>Plans from our own staff or test addresses, left out: <strong>{n(s.testLeftOut)}</strong></li>}
      </ul>
      <StripeLine stripe={data.stripe} />
    </Section>
  );
}

function StripeLine({ stripe }: { stripe: CommandCenterData["stripe"] }) {
  const text = stripe.state === "off"
    ? "Stripe is not connected on this server, so there is no cross-check with Stripe here."
    : stripe.state === "error"
      ? "Stripe could not be read just now, so there is no cross-check. Refresh in a few minutes."
      : `Stripe says: ${formatByCurrency(stripe.moneyIn30d)} came in over the last 30 days, and its ${n(stripe.active)} active ${plural(stripe.active, "subscription is", "subscriptions are")} worth ${formatByCurrency(stripe.mrr)} a month at list price${stripe.pastDue ? `, with ${n(stripe.pastDue)} payment failing` : ""}. Read at ${clockTime(new Date(stripe.at))}, refreshed every 15 minutes.`;
  return <p className="mt-3 text-sm text-muted-foreground">{text}</p>;
}

function MoneyHow() {
  return (
    <>
      <p>Paying customer: an active plan with a price above CA$0. Free access we gave and Founding lifetime purchases are counted on their own, never as monthly revenue.</p>
      <p>Monthly revenue: a monthly plan adds its price, a yearly plan adds its price divided by 12. The yearly run rate is monthly revenue x 12.</p>
      <p>The price is the plan&apos;s list price. Promotion codes are not stored with the plan, so a discounted customer still counts at full price. Stripe&apos;s own figure, under the cards, shows the money that actually came in.</p>
      <p>Plans bought with our own staff or test addresses (pmrfp.com, talkerstein, example.com, test addresses) are left out. Demo companies are left out.</p>
      <p>The goal is from GROWTH.md: {MRR_GOAL.label}. Subscribers needed = the gap divided by {formatMoney(PRICING.proMonthly)}, rounded up.</p>
      <p>Read from the live database each time the page loads. Details: docs/pmrfp/METRICS.md.</p>
    </>
  );
}

/* ------------------------------------------------------------------ 2. This week */

function WeekCells({ row }: { row: WeekRow }) {
  if (!row.counts.ok) return <td colSpan={3} className="py-2 text-right text-xs text-muted-foreground">could not load</td>;
  const c = row.counts.value;
  if (!c) return <td colSpan={3} className="py-2 text-right text-xs italic text-muted-foreground">not recorded yet</td>;
  return (
    <>
      <td className="whitespace-nowrap py-2 pl-2 text-right font-semibold tabular-nums">{n(c.thisWeek)}</td>
      <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums">{n(c.lastWeekSoFar)}</td>
      <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums text-muted-foreground">{change(c.thisWeek, c.lastWeekSoFar)}</td>
    </>
  );
}

function WeekSection({ data }: { data: CommandCenterData }) {
  return (
    <Section
      id="week" title="This week vs last week"
      line="Monday to now, next to last week up to the same day and time."
      how={
        <>
          <p>Weeks run Monday 00:00 to Sunday 23:59, Toronto time. &quot;Last week&quot; stops at the same day and time as now, so both columns cover the same number of days. The full week is under each name.</p>
          <p>New accounts: accounts created, not counting admins or our own staff and test addresses. Finished company set-up: onboarding done and linked to a company, dated by when they joined the company (the database keeps no &quot;set-up finished&quot; time). Saved their first tender: dated by their first saved tender.</p>
          <p>Email alert sign-ups: new addresses on the free email list, confirmed or not, by the form&apos;s source tag. Sign-ups made during account set-up are left out. An address that signs up again keeps its first date and takes the newer form&apos;s tag.</p>
          <p>Started a checkout: distinct people with a recorded checkout start. New paying customers: companies whose plan was created in the week and has taken a payment, even if they cancelled later. A checkout whose first payment never went through is not counted.</p>
          <p>New tenders and RFPs: listings on the board by the date they were published, Canada and the U.S. apart.</p>
          <p>&quot;Not recorded yet&quot; means the data is not collected yet; it is not a zero.</p>
        </>
      }
    >
      <div className="overflow-hidden rounded-lg border border-border bg-card px-3">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th scope="col" className="py-2 text-left font-normal"><span className="sr-only">Measure</span></th>
              <th scope="col" className="py-2 pl-2 text-right font-normal">This week</th>
              <th scope="col" className="py-2 pl-2 text-right font-normal">Last week</th>
              <th scope="col" className="py-2 pl-2 text-right font-normal">Change</th>
            </tr>
          </thead>
          {data.week.map((section) => (
            <tbody key={section.title} className="border-t border-border">
              <tr>
                <th scope="colgroup" colSpan={4} className="pb-1 pt-3 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">{section.title}</th>
              </tr>
              {section.rows.map((row) => (
                <tr key={row.key} className="align-top">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">
                    <span className="block">{row.label}</span>
                    {row.counts.ok && row.counts.value && (
                      <span className="block text-xs text-muted-foreground">Last week in full: {n(row.counts.value.lastWeek)}</span>
                    )}
                    {row.hint && <span className="block text-xs text-muted-foreground">{row.hint}</span>}
                  </th>
                  <WeekCells row={row} />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 3. Funnel */

const MARKET_NAME = { CA: "Canada", US: "U.S." } as const;

function FunnelSection({ data }: { data: CommandCenterData }) {
  const funnel = data.funnel;
  return (
    <Section
      id="funnel" title="Where people drop off"
      line="The last 28 days, step by step, Canada and the U.S. apart."
      how={
        <>
          <p>Visits: visitors per day on our own counter, added up over the 28 days (one person on 3 days is 3 visits), by the visitor&apos;s country.</p>
          <p>Every step after visits follows the accounts created in the last 28 days, up to now. An account&apos;s country is its company&apos;s province or country, else the country it signed up from.</p>
          <p>Each step counts the people from that group who did it, so a step can be bigger than the one before (someone can open checkout from an email link without viewing pricing). The share is this step divided by the step above it.</p>
          <p>Viewed pricing and Started checkout come from page events. They show only when the event has any rows in the 28 days; otherwise they say &quot;not recorded yet&quot;, never 0. Paid: their company has a plan that has taken a payment (Founding lifetime included).</p>
          <p>Biggest drop: the step with the lowest share among steps at least {THRESHOLDS.minPeopleToJudge} people reached. With fewer, nothing is marked.</p>
          <p>Admins and our own staff and test addresses are left out.</p>
        </>
      }
    >
      {!funnel.ok ? <CouldNotLoad what="the funnel" /> : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            {funnel.value.markets.map((m) => (
              <div key={m.market} className="rounded-lg border border-border bg-card px-3">
                <table className="w-full text-sm">
                  <caption className="pt-3 text-left text-sm font-semibold">{MARKET_NAME[m.market]}</caption>
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th scope="col" className="py-2 text-left font-normal">Step</th>
                      <th scope="col" className="py-2 pl-2 text-right font-normal">People</th>
                      <th scope="col" className="py-2 pl-2 text-right font-normal">Of step before</th>
                    </tr>
                  </thead>
                  <tbody>
                    {m.rows.map((row, i) => (
                      <tr key={row.key} className={`border-t border-border align-top ${row.biggestDrop ? "bg-amber-50/60 dark:bg-amber-500/10" : ""}`}>
                        <th scope="row" className="py-2 pr-2 text-left font-normal">
                          {row.label}
                          {row.biggestDrop && <span className="ml-2 inline-block rounded border border-amber-500 px-1 text-[11px] font-semibold uppercase tracking-wide">Biggest drop</span>}
                        </th>
                        {row.n === null ? (
                          <td colSpan={2} className="py-2 pl-2 text-right text-xs italic text-muted-foreground">not recorded yet</td>
                        ) : (
                          <>
                            <td className="whitespace-nowrap py-2 pl-2 text-right font-semibold tabular-nums">{n(row.n)}</td>
                            <td className="whitespace-nowrap py-2 pl-2 text-right tabular-nums text-muted-foreground">
                              {i === 0 ? "" : row.share !== null ? pct(row.share) : row.prevN === 0 ? "none before" : ""}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            {funnel.value.window.first} to {funnel.value.window.last}, Toronto days. Visits from other countries: {n(funnel.value.otherVisits)}.
            {" "}New accounts with no known country: {n(funnel.value.unknownSignups)}. Staff and test accounts left out: {n(funnel.value.testAccounts)}.
          </p>
        </>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ 4. What's broken */

function CheckItem({ check }: { check: Check }) {
  return (
    <li className="rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{check.title}</h3>
        <StatusLabel status={check.status} />
      </div>
      <p className="mt-1 text-sm">{check.why}</p>
      {check.status !== "green" && <p className="mt-1 text-sm text-muted-foreground">What to do: {check.todo}</p>}
      {check.href && check.status !== "green" && (
        <Link href={check.href} className="mt-1 inline-block text-sm font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-400">Open</Link>
      )}
    </li>
  );
}

function BrokenSection({ data }: { data: CommandCenterData }) {
  const count = (status: CheckStatus) => data.checks.filter((c) => c.status === status).length;
  const parts = [`${count("red")} red`, `${count("amber")} amber`, `${count("green")} green`];
  if (count("unknown")) parts.push(`${count("unknown")} unknown`);
  return (
    <Section
      id="broken" title="What's broken"
      line={`${parts.join(", ")}.`}
      how={
        <>
          <p>Data feeds: red when a feed has had no good run for {THRESHOLDS.feedStaleHours.daily} hours (daily feeds), {THRESHOLDS.feedStaleHours.weekly / 24} days (weekly) or {THRESHOLDS.feedStaleHours.monthly / 24} days (monthly), the same windows as Feed health. Amber when the last run failed but the feed is still inside its window.</p>
          <p>Open Canadian tenders: red below {THRESHOLDS.openCanadianRed}, amber below {THRESHOLDS.openCanadianAmber} (the GROWTH.md gate).</p>
          <p>New sign-ups: amber after {THRESHOLDS.noSignupsDays} days without a new account. Checkout: amber when people started checkouts in the last {THRESHOLDS.checkoutWithoutPaymentDays} days and nobody paid, checked only once checkout starts are recorded.</p>
          <p>Member emails: amber after {THRESHOLDS.emailsQuietDays} days with no member email logged as sent. Review queues: amber when anything has waited more than {THRESHOLDS.queueOldestDays} days.</p>
          <p>Unknown means the data could not be read, which is not the same as fine. Every threshold lives in one file: src/lib/admin/command-center/thresholds.ts.</p>
        </>
      }
    >
      <ul className="grid gap-3 lg:grid-cols-2">
        {data.checks.map((check) => <CheckItem key={check.key} check={check} />)}
      </ul>
      {data.skippedChecks.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
          {data.skippedChecks.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ 5. Needs your attention */

function AttentionSection({ data }: { data: CommandCenterData }) {
  const queues = data.queues;
  const waiting = queues.ok ? queues.value.reduce((sum, q) => sum + q.count, 0) : 0;
  const line = !queues.ok ? "Review queues and requests that wait for you."
    : waiting === 0 ? "Nothing is waiting for you in the review queues." : `${n(waiting)} ${plural(waiting, "item waits", "items wait")} for you.`;
  const now = data.now;
  return (
    <Section
      id="attention" title="Needs your attention"
      line={line}
      how={
        <>
          <p>Each line counts what waits in that admin page&apos;s queue right now, with the oldest item&apos;s age where the database records when it arrived. Demo companies are left out.</p>
          <p>Sign-ups that stopped before finishing is the sign-up recovery list: information, not a review, so it never turns the queue check amber.</p>
        </>
      }
    >
      {!queues.ok ? <CouldNotLoad what="the review queues" /> : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {queues.value.map((q) => (
            <li key={q.key} className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <div className="min-w-0">
                <Link href={q.href} className={`underline-offset-2 hover:underline ${q.count ? "font-medium" : "text-muted-foreground"}`}>{q.label}</Link>
                {q.count > 0 && q.oldestAt && <span className="block text-xs text-muted-foreground">Oldest arrived {ago(q.oldestAt, now)}</span>}
              </div>
              <span className={`tabular-nums ${q.count ? "font-semibold" : "text-muted-foreground"}`}>{n(q.count)}</span>
            </li>
          ))}
          {data.recovery && (
            <li className="flex items-start justify-between gap-3 px-3 py-2 text-sm">
              <Link href="/admin/signup-recovery" className="min-w-0 underline-offset-2 hover:underline">Sign-ups that stopped before finishing</Link>
              <span className="tabular-nums">{data.recovery.ok ? n(data.recovery.value) : <span className="text-xs text-muted-foreground">could not load</span>}</span>
            </li>
          )}
        </ul>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ 6. Biggest constraint */

function ConstraintSection({ data }: { data: CommandCenterData }) {
  const c = data.constraint;
  return (
    <Section
      id="constraint" title="Biggest constraint"
      line="The one thing holding growth back most right now, picked by a fixed rule."
      how={
        <>
          <p>1. Any red check above, in the order shown. 2. Else the funnel step with the lowest share of the step before, among steps at least {THRESHOLDS.minPeopleToJudge} people reached (Canada first on a tie). 3. Else: not enough traffic to tell yet.</p>
          <p>No AI and no guessing: the same numbers always give the same answer.</p>
        </>
      }
    >
      <div className="rounded-lg border-2 border-teal-600 bg-card p-4">
        <p className="text-base font-medium">{c.sentence}</p>
        {c.href && <Link href={c.href} className="mt-2 inline-block text-sm font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-400">Go there</Link>}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 7. Automations */

const GROUPS: { group: JobGroup; title: string }[] = [
  { group: "imports", title: "Data imports" },
  { group: "emails", title: "Emails" },
  { group: "upkeep", title: "Upkeep" },
];

function lastRunText(row: AutomationRow, now: Date): string {
  if (row.lastRun === null) return "Not recorded";
  if (!row.lastRun.ok) return "Could not load";
  return row.lastRun.value ? `Last run ${ago(row.lastRun.value, now)}` : "No run recorded yet";
}

function AutomationsSection({ data }: { data: CommandCenterData }) {
  const recorded = data.automations.filter((a) => a.lastRun !== null).length;
  return (
    <Section
      id="automations" title="Automations"
      line={`${n(data.automations.length)} scheduled jobs. ${n(recorded)} of them leave a record of their last run.`}
      how={
        <>
          <p>The list is the schedule file the server builds its timers from (vercel.json). Times are Toronto time; the server keeps them in UTC, so they move an hour when the clocks change.</p>
          <p>Whether the server&apos;s timers are switched on cannot be read from the app. The last run is the proof: for imports it is the last good run in Feed health; for emails, the last send in that email&apos;s log. &quot;Not recorded&quot; means the job keeps no record we can read.</p>
          <p>App switch: the setting that lets a job send. Off means the job runs but sends nothing.</p>
        </>
      }
    >
      <div className="space-y-4">
        {GROUPS.map(({ group, title }) => {
          const rows = data.automations.filter((a) => a.group === group);
          if (!rows.length) return null;
          return (
            <div key={group}>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
              <ul className="divide-y divide-border rounded-lg border border-border bg-card">
                {rows.map((row) => (
                  <li key={row.key} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-3">
                    <div className="min-w-0">
                      <span className="font-medium">{row.name}</span>
                      {row.switch && (
                        <span className="block text-xs text-muted-foreground">
                          App switch: <strong className={row.switch.on ? "text-foreground" : ""}>{row.switch.on ? "on" : "off"}</strong> ({row.switch.name})
                        </span>
                      )}
                    </div>
                    <div className="text-muted-foreground">{row.schedule}</div>
                    <div>
                      <span className={row.lastRun?.ok && row.lastRun.value ? "" : "text-muted-foreground"}>{lastRunText(row, data.now)}</span>
                      {row.lastRunNote && <span className="block text-xs text-muted-foreground">{row.lastRunNote}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 8. Revenue calculator */

const DEFAULT_SIGNUPS_PER_WEEK = 10;
const DEFAULT_PAY_RATE_PCT = 3;
const DEFAULT_CHURN_PCT = 3;
const DEFAULT_YEARLY_SHARE_PCT = 50;

function CalculatorSection({ data }: { data: CommandCenterData }) {
  const c = data.calculator;
  const money = data.money.ok ? data.money.value.summary : null;
  const recurring = money ? money.monthly + money.yearly : 0;
  return (
    <Section
      id="calculator" title="Revenue calculator"
      line="Where monthly revenue goes from today, under assumptions you can change."
      how={
        <>
          <p>Each month: new paying customers = sign-ups per week x 52 / 12 x the share who pay. Customers and monthly revenue shrink by the cancellation rate, then grow by the new payers.</p>
          <p>A yearly payer is worth {formatMoney(PRICING.proAnnual)} / 12 a month. Cancellations hit both plans the same way, which is a simplification: yearly plans can only leave at renewal.</p>
          <p>The math lives in src/lib/admin/command-center/calculator.ts and is tested.</p>
        </>
      }
    >
      <RevenueCalculator
        payingNow={c.payingNow}
        mrrNow={c.mrrNow}
        startSource={data.mode === "demo" ? "the sample" : "the live numbers"}
        monthlyPrice={PRICING.proMonthly}
        yearlyPrice={PRICING.proAnnual}
        goal={MRR_GOAL.amountCad}
        assumptions={{
          signupsPerWeek: c.signupsPerWeek !== null
            ? { value: c.signupsPerWeek, from: `From ${data.mode === "demo" ? "the sample" : "the last 28 days"}: new accounts divided by 4.` }
            : { value: DEFAULT_SIGNUPS_PER_WEEK, from: "An assumption: new accounts could not be read." },
          payRatePct: c.payRatePct !== null
            ? { value: c.payRatePct, from: `From ${data.mode === "demo" ? "the sample" : "the last 28 days"}: new accounts that already pay. Early, so likely low.` }
            : { value: DEFAULT_PAY_RATE_PCT, from: `An assumption: fewer than ${THRESHOLDS.minPeopleToJudge} new accounts in 28 days to measure it.` },
          churnPct: { value: DEFAULT_CHURN_PCT, from: "An assumption: too few customers to measure cancellations yet." },
          yearlySharePct: recurring > 0 && money
            ? { value: Math.round((money.yearly / recurring) * 100), from: "Today's mix of paying customers." }
            : { value: DEFAULT_YEARLY_SHARE_PCT, from: "An assumption: no paying customers to learn the mix from." },
        }}
      />
      {data.money.ok && (
        <p className="mt-3 text-xs text-muted-foreground">Monthly revenue today counts Canadian dollars only: {formatMoney(mrrCad(data.money.value.summary))}.</p>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ 9. Costs */

function CostsSection() {
  return (
    <Section
      id="costs" title="Costs"
      line="What running PMRFP costs. Only hosting has a number, and it is an estimate."
      how={<p>Hosting is the estimate from the move off Vercel and Supabase on Nov 27, 2026. It is not read from a bill. Nothing else is tracked in the app yet.</p>}
    >
      <ul className="divide-y divide-border rounded-lg border border-border bg-card text-sm">
        <li className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
          <span>Hosting: server and database</span>
          <span className="text-right">About US$45 to 115 a month after the Nov 27, 2026 move. <span className="text-muted-foreground">An estimate, not a bill.</span></span>
        </li>
        <li className="flex flex-wrap items-start justify-between gap-2 px-3 py-2">
          <span>Email sending, domains, Stripe fees, AI and other tools</span>
          <span className="italic text-muted-foreground">not tracked yet</span>
        </li>
      </ul>
    </Section>
  );
}

/* ------------------------------------------------------------------ page body */

export function CommandCenter({ data }: { data: CommandCenterData }) {
  return (
    <div className="space-y-8">
      {data.mode === "demo" && (
        <div className="rounded-lg border border-dashed border-amber-500 bg-amber-50/60 p-3 text-sm dark:bg-amber-500/10">
          <strong>Sample numbers (demo mode).</strong> This server has no live database, so every number on this page is made up to show the layout. On pmrfp.com the page reads the live database.
        </div>
      )}
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Updated {shortDay(data.now)}, {clockTime(data.now)} Toronto time. Refresh the page for new numbers.
        </p>
        <nav aria-label="Sections" className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="text-teal-700 underline-offset-2 hover:underline dark:text-teal-400">{s.title}</a>
          ))}
        </nav>
      </div>
      <MoneySection data={data} />
      <WeekSection data={data} />
      <FunnelSection data={data} />
      <BrokenSection data={data} />
      <AttentionSection data={data} />
      <ConstraintSection data={data} />
      <AutomationsSection data={data} />
      <CalculatorSection data={data} />
      <CostsSection />
    </div>
  );
}

/** Shown when this server does not read the live D1 database (and is not a demo). */
export function LiveDatabaseOnly() {
  return (
    <p className="rounded-lg border border-border bg-card p-4 text-sm">
      The command center reads the live database only. This server does not use it, so there is nothing to show here.{" "}
      <Link href="/admin" className="font-medium text-teal-700 underline-offset-2 hover:underline dark:text-teal-400">Back to the admin overview</Link>
    </p>
  );
}
