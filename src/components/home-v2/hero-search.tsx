"use client";

import { Search } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { carrySearch, withFilters } from "@/lib/home-v2/carry";
import { homeEvent } from "@/lib/home-v2/track";

export interface HeroLink {
  label: string;
  href: string;
  /** Who the button is for, for the click count (contractor, supplier, manager, builder). */
  role: string;
}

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
  /** The mint button for this mode's visitor, and the other side of the market. */
  join: HeroLink;
  other?: HeroLink;
}

interface Option {
  slug: string;
  label: string;
}

/**
 * The hero's marketplace search (home-v2 prototype). Four modes, each a plain
 * GET to a results page that already exists, with the filters that page
 * already reads (q, category, region). Nothing here needs an account.
 *
 * What is typed and picked stays put when the mode changes, and both buttons
 * under the field carry it: into sign-up, through set-up, and back to the same
 * filtered page (lib/home-v2/carry).
 *
 * Without script the form still submits the first mode.
 */
export function HeroSearch({ modes, trades, regions, regionLabel }: { modes: HeroSearchMode[]; trades: Option[]; regions: Option[]; regionLabel: string }) {
  const [active, setActive] = useState(modes[0].key);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [region, setRegion] = useState("");
  const mode = modes.find((m) => m.key === active) ?? modes[0];
  const id = useId();
  const byTrade = mode.byTrade && trades.length > 0;
  const byRegion = mode.byRegion && regions.length > 0;
  // Only what this mode's page can use.
  const pick = { q, category: byTrade ? category : "", region: byRegion ? region : "" };

  function submit(e: FormEvent<HTMLFormElement>) {
    // Leave empty filters out of the address.
    e.preventDefault();
    homeEvent("home_search", { mode: mode.key, words: Boolean(pick.q.trim()), trade: Boolean(pick.category), region: Boolean(pick.region) });
    window.location.assign(withFilters(mode.action, pick));
  }

  function choose(key: string) {
    if (key === active) return;
    setActive(key);
    homeEvent("home_mode_selected", { mode: key });
  }

  const button = (l: HeroLink, cls: string) => (
    <a href={carrySearch(l.href, pick)} className={cls} data-ev="home_cta_clicked" data-ev-place="hero" data-ev-role={l.role}>
      {l.label}
    </a>
  );

  return (
    <div className="hv2-find">
      <div className="hv2-find-modes" role="group" aria-label="What are you looking for?">
        {modes.map((m) => (
          <button key={m.key} type="button" className="hv2-find-mode" aria-pressed={m.key === mode.key} onClick={() => choose(m.key)}>
            {m.label}
          </button>
        ))}
      </div>
      <form className="hv2-find-form" role="search" method="get" action={mode.action} onSubmit={submit}>
        <label className="hv2-sr" htmlFor={`${id}-q`}>{mode.label}: keyword</label>
        <input id={`${id}-q`} name="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode.placeholder} autoComplete="off" maxLength={120} enterKeyHint="search" />
        {byTrade && (
          <>
            <label className="hv2-sr" htmlFor={`${id}-c`}>Trade</label>
            <select id={`${id}-c`} name="category" value={category} onChange={(e) => setCategory(e.target.value)} className="hv2-find-trade">
              <option value="">All trades</option>
              {trades.map((t) => (
                <option key={t.slug} value={t.slug}>{t.label}</option>
              ))}
            </select>
          </>
        )}
        {byRegion && (
          <>
            <label className="hv2-sr" htmlFor={`${id}-r`}>{regionLabel}</label>
            <select id={`${id}-r`} name="region" value={region} onChange={(e) => setRegion(e.target.value)} className="hv2-find-region">
              <option value="">{regionLabel}</option>
              {regions.map((r) => (
                <option key={r.slug} value={r.slug}>{r.label}</option>
              ))}
            </select>
          </>
        )}
        <button type="submit" className="hv2-find-go">
          <Search aria-hidden size={20} strokeWidth={2.25} />
          <span>Search</span>
        </button>
      </form>
      <div className="hv2-find-join">
        {button(mode.join, "pf-btn mint hv2-cta")}
        {mode.other && button(mode.other, "hv2-cta2 hv2-find-other")}
        <p aria-live="polite">{mode.pitch}</p>
      </div>
    </div>
  );
}
