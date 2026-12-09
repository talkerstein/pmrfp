import Link from "@/i18n/link";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { getLang, getT } from "@/i18n/server";
import { fmt, formatDate, formatNumber } from "@/i18n/format";
import { getOrgReputation, type LedgerRow, type OrgReputation } from "@/lib/karma/data";
import { POINTS, levelSlug, type KarmaKind } from "@/lib/karma/rules";
import { LevelBadge } from "./level-badge";

/** One line of the checklist: what to do, what it earns, where to do it. */
export type ReputationStepKey = "profile_approved" | "vendor_verified" | "project_verified_review" | "forum" | "rfp" | "gc";

export interface ReputationStep {
  key: ReputationStepKey;
  done: boolean;
  /** The smallest number of points the step earns. */
  points: number;
  /** True when the step can earn more than `points` (upvotes, interest on a package). */
  from: boolean;
  href: string | null;
}

const STEP_KINDS: Record<ReputationStepKey, readonly KarmaKind[]> = {
  profile_approved: ["profile_approved"],
  vendor_verified: ["vendor_verified"],
  project_verified_review: ["project_verified_review"],
  forum: ["forum_accepted_answer", "forum_answer_upvote", "forum_thread_rated"],
  rfp: ["rfp_bids_received"],
  gc: ["gc_award_package", "gc_package_interest"],
};

const STEP_POINTS: Record<ReputationStepKey, { points: number; from: boolean }> = {
  profile_approved: { points: POINTS.profile_approved, from: false },
  vendor_verified: { points: POINTS.vendor_verified, from: false },
  project_verified_review: { points: POINTS.project_verified_review, from: false },
  forum: { points: POINTS.forum_answer_upvote, from: true },
  rfp: { points: POINTS.rfp_bids_received, from: false },
  gc: { points: POINTS.gc_award_package, from: true },
};

/**
 * The checklist for one company: the steps for its side of the market, what
 * is still to do first (in the order given), finished ones after. A step is
 * done only when points for it are on the ledger. Pure.
 */
export function reputationSteps(
  byKind: OrgReputation["byKind"],
  audience: "trade" | "pm",
  profileHref: string | null,
): ReputationStep[] {
  const keys: ReputationStepKey[] = audience === "trade"
    ? ["profile_approved", "vendor_verified", "project_verified_review", "forum", "gc"]
    : ["profile_approved", "vendor_verified", "rfp", "forum"];
  const href: Record<ReputationStepKey, string | null> = {
    profile_approved: profileHref,
    vendor_verified: "/contact",
    project_verified_review: "/dashboard/projects/new",
    forum: "/forum",
    rfp: "/pm-dashboard/rfps/new",
    gc: "/gc-packages/new",
  };
  const steps = keys.map((key) => ({
    key,
    done: STEP_KINDS[key].some((k) => (byKind[k] ?? 0) > 0),
    ...STEP_POINTS[key],
    href: href[key],
  }));
  return [...steps.filter((s) => !s.done), ...steps.filter((s) => s.done)];
}

/**
 * Dashboard "Your reputation" card: level, private score, progress to the
 * next level, then a short checklist with the next step as a button. The
 * ledger ("how you earned it") folds away under it.
 * Only render it for the signed-in member's OWN company: the caller passes
 * session.organization.id.
 */
export async function ReputationCard({
  orgId,
  audience,
  profileHref = null,
}: {
  orgId: string | null | undefined;
  audience: "trade" | "pm";
  /** Where this company edits its profile, for the "finish my profile" step. */
  profileHref?: string | null;
}) {
  if (!orgId) return null;
  const k = getT("karma");
  const c = k.card;
  const lang = getLang();
  const rep = await getOrgReputation(orgId);
  const n = (x: number) => formatNumber(x, lang);

  if (!rep.ready) {
    return (
      <section className="mt-6 rounded-lg border border-border bg-card p-6" data-card="reputation">
        <h2 className="text-base font-semibold">{c.title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{c.unavailable}</p>
      </section>
    );
  }

  const steps = reputationSteps(rep.byKind, audience, profileHref);
  const next = steps.find((s) => !s.done) ?? null;
  const p = rep.progress;
  const shown = rep.ledger.slice(0, 6);
  const rest = rep.ledger.slice(6);

  return (
    <section className="mt-6 rounded-lg border border-border bg-card p-6" data-card="reputation">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold">{c.title}</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{c.lead}</p>
        </div>
        <LevelBadge level={rep.level} always className="text-xs" />
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap justify-between gap-x-4 text-xs text-muted-foreground">
          <span>
            {c.score}: <strong className="tabular-nums text-foreground" data-score>{n(rep.score)}</strong>
          </span>
          <span>{p.next ? fmt(c.toNext, { n: n(p.toNext), next: p.next, name: k.levels[levelSlug(p.next)] }) : c.top}</span>
        </div>
        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={p.percent} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-teal-500" style={{ width: `${p.percent}%` }} />
        </div>
      </div>

      {rep.decay < 1 && (
        <p className="mt-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {fmt(c.decay, { pct: Math.round(rep.decay * 100), pts: n(rep.raw) })}
        </p>
      )}

      <h3 className="mt-5 text-sm font-semibold">{c.nextSteps}</h3>
      <ul className="mt-2 divide-y divide-border" data-list="reputation-steps">
        {steps.map((s) => {
          const isNext = s === next;
          const pts = fmt(s.from ? c.pointsFrom : c.points, { n: n(s.points) });
          return (
            <li key={s.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" data-step={s.key} data-done={s.done ? "1" : "0"}>
              <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
                <span
                  className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border ${s.done ? "border-teal-500 bg-teal-500 text-white" : "border-border"}`}
                  aria-hidden
                >
                  {s.done && <Check className="size-3.5" />}
                </span>
                <span className={`text-sm ${s.done ? "text-muted-foreground" : "text-foreground"}`}>
                  {c.hints[s.key]}{" "}
                  <span className="whitespace-nowrap text-xs font-semibold text-teal-700">{s.done ? c.done : pts}</span>
                </span>
              </div>
              {!s.done && s.href && (
                <Link
                  href={s.href}
                  className={isNext ? buttonVariants({ size: "sm" }) : "text-sm font-medium text-primary hover:underline"}
                  data-next={isNext ? "1" : undefined}
                >
                  {c.cta[s.key]}
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      {rep.ledger.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-primary">{c.ledger}</summary>
          <LedgerList rows={shown} />
          {rest.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-medium text-primary">{fmt(c.showAll, { n: n(rep.ledger.length) })}</summary>
              <LedgerList rows={rest} />
            </details>
          )}
        </details>
      )}

      <p className="mt-3 text-sm"><Link href="/reputation" className="font-medium text-primary hover:underline">{c.how} →</Link></p>
    </section>
  );
}

function LedgerList({ rows }: { rows: LedgerRow[] }) {
  const k = getT("karma");
  const c = k.card;
  const lang = getLang();
  return (
    <ul className="mt-2 divide-y divide-border text-sm" data-list="ledger">
      {rows.map((r) => {
        const status = r.reversed ? c.reversed : r.capped ? c.capped[r.capped] : null;
        return (
          <li key={r.id} className="flex items-start justify-between gap-3 py-2">
            <span className="min-w-0">
              <span className={r.reversed || r.capped ? "text-muted-foreground line-through" : undefined}>{k.kinds[r.kind]}</span>
              {r.reason && <span className="block text-xs text-muted-foreground">{r.reason}</span>}
              <span className="block text-xs text-muted-foreground">
                {formatDate(r.createdAt, lang)}
                {status && ` · ${status}`}
              </span>
            </span>
            <span className={`shrink-0 tabular-nums font-semibold ${r.counted < 0 ? "text-red-600" : r.counted > 0 ? "text-teal-700" : "text-muted-foreground"}`}>
              {r.points > 0 ? "+" : ""}{formatNumber(r.points, lang)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
