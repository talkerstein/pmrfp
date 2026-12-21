"use client";

import { Search } from "lucide-react";
import { useId, useState, type FormEvent } from "react";

export interface HeroSearchMode {
  key: string;
  /** Tab label, e.g. "Find work". */
  label: string;
  /** The existing results page this mode searches. */
  action: string;
  placeholder: string;
  /** Whether that page filters by trade (?category=) and by region (?region=). */
  byTrade: boolean;
  byRegion: boolean;
  /** Who this mode is for and what joining gives them today. */
  pitch: string;
  join: { label: string; href: string };
}

interface Option {
  slug: string;
  label: string;
}

/**
 * The hero's marketplace search (home-v2 prototype). Four modes, each a plain
 * GET to a results page that already exists, with the filters that page
 * already reads (q, category, region). Nothing here needs an account. The line
 * under the field changes with the mode, and its button carries the visitor's
 * role and where they were heading into sign-up.
 *
 * Without script the form still submits the first mode.
 */
export function HeroSearch({ modes, trades, regions, regionLabel }: { modes: HeroSearchMode[]; trades: Option[]; regions: Option[]; regionLabel: string }) {
  const [active, setActive] = useState(modes[0].key);
  const mode = modes.find((m) => m.key === active) ?? modes[0];
  const id = useId();

  function submit(e: FormEvent<HTMLFormElement>) {
    // Leave empty filters out of the address.
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const qs = new URLSearchParams();
    for (const [k, v] of data.entries()) {
      const s = String(v).trim();
      if (s) qs.set(k, s);
    }
    const tail = qs.toString();
    window.location.assign(tail ? `${mode.action}?${tail}` : mode.action);
  }

  return (
    <div className="hv2-find">
      <div className="hv2-find-modes" role="group" aria-label="What are you looking for?">
        {modes.map((m) => (
          <button key={m.key} type="button" className="hv2-find-mode" aria-pressed={m.key === mode.key} onClick={() => setActive(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <form className="hv2-find-form" role="search" method="get" action={mode.action} onSubmit={submit}>
        <label className="hv2-sr" htmlFor={`${id}-q`}>{mode.label}: keyword</label>
        <input id={`${id}-q`} name="q" type="search" placeholder={mode.placeholder} autoComplete="off" maxLength={120} />
        {mode.byTrade && trades.length > 0 && (
          <>
            <label className="hv2-sr" htmlFor={`${id}-c`}>Trade</label>
            <select id={`${id}-c`} name="category" defaultValue="" className="hv2-find-trade">
              <option value="">All trades</option>
              {trades.map((t) => (
                <option key={t.slug} value={t.slug}>{t.label}</option>
              ))}
            </select>
          </>
        )}
        {mode.byRegion && regions.length > 0 && (
          <>
            <label className="hv2-sr" htmlFor={`${id}-r`}>{regionLabel}</label>
            <select id={`${id}-r`} name="region" defaultValue="" className="hv2-find-region">
              <option value="">{regionLabel}</option>
              {regions.map((r) => (
                <option key={r.slug} value={r.slug}>{r.label}</option>
              ))}
            </select>
          </>
        )}
        <button type="submit" className="hv2-find-go">
          <Search aria-hidden size={18} strokeWidth={2.25} />
          <span>Search</span>
        </button>
      </form>
      <div className="hv2-find-join" aria-live="polite">
        <a href={mode.join.href} className="pf-btn mint hv2-cta">{mode.join.label}</a>
        <p>{mode.pitch}</p>
      </div>
    </div>
  );
}
