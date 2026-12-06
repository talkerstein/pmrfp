import Link from "@/i18n/link";
import { ArrowRight } from "lucide-react";

export interface HeroStat {
  label: string;
  value: string | number;
  hint?: string;
  href?: string;
  /** The value is a short prompt ("Add your trades"), not a number: drawn smaller. */
  prompt?: boolean;
}

/**
 * The navy welcome at the top of a dashboard home: who you are, the numbers
 * that matter today (each a link to its page) and the one next thing to do.
 * Same navy and mint as the public site, so signing in feels like one product.
 * Only real numbers: a page leaves a count out rather than showing a fake one.
 */
export function DashHero({
  eyebrow,
  title,
  sub,
  stats,
  cta,
  secondary,
}: {
  eyebrow: string;
  title: string;
  sub?: string;
  stats: HeroStat[];
  cta?: { href: string; label: string };
  secondary?: { href: string; label: string };
}) {
  return (
    <section className="dash-hero">
      <div className="dash-hero-top">
        <div className="dash-hero-copy">
          <p className="dash-hero-eyebrow">{eyebrow}</p>
          <h1>{title}</h1>
          {sub && <p className="dash-hero-sub">{sub}</p>}
        </div>
        {(cta || secondary) && (
          <div className="dash-hero-acts">
            {cta && (
              <Link href={cta.href} className="dash-hero-go">
                {cta.label} <ArrowRight className="size-4" aria-hidden />
              </Link>
            )}
            {secondary && (
              <Link href={secondary.href} className="dash-hero-alt">
                {secondary.label}
              </Link>
            )}
          </div>
        )}
      </div>
      {stats.length > 0 && (
        <dl className="dash-hero-stats" style={{ ["--n" as string]: stats.length }}>
          {stats.map((s) => {
            const body = (
              <>
                <dt>{s.label}</dt>
                <dd className={s.prompt ? "p" : undefined}>{s.value}</dd>
                {s.hint && <dd className="h">{s.hint}</dd>}
              </>
            );
            return s.href ? (
              <Link key={s.label} href={s.href} className="dash-stat">{body}</Link>
            ) : (
              <div key={s.label} className="dash-stat">{body}</div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

/** A small section heading with an optional "see all" link, for lists under the hero. */
export function DashSection({ title, sub, all, children }: { title: string; sub?: string; all?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <section className="dash-section">
      <div className="dash-section-head">
        <div>
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {all && <Link href={all.href} className="dash-section-all">{all.label} →</Link>}
      </div>
      {children}
    </section>
  );
}
