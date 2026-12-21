"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { carrySearch } from "@/lib/home-v2/carry";
import { LEAD_DAYS, biddableFirst } from "@/lib/home-v2/live-rows";

/** One open tender as the in-page board shows it (home-v2 prototype). Built on the server. */
export interface BoardItem {
  slug: string;
  title: string;
  trade: string | null;
  /** Category name as stored, for the trade chips. */
  tradeKey: string | null;
  place: string;
  /** Region slug in the visitor's country, when it could be matched. */
  region: string | null;
  days: number | null;
  /** Deadline tile parts, formatted on the server so both renders agree. */
  day: string;
  month: string;
  /** Posted by a property manager (not a public tender). */
  pm: boolean;
  demo: boolean;
}

export interface BoardTrade {
  key: string;
  label: string;
  /** Category slug for the full board's filter link. */
  slug: string | null;
  count: number;
}

const PREVIEW_OUT = 8;
const PREVIEW_IN = 20;

const tone = (days: number | null) => (days === null ? "later" : days <= 2 ? "now" : days <= 7 ? "soon" : "later");
const left = (days: number | null) =>
  days === null ? "No closing date" : days <= 0 ? "Closes today" : days === 1 ? "Closes tomorrow" : `${days} days left`;

/**
 * The live board at the bottom of the home-v2 prototype: search, region, trade
 * and "closing in 7 days", all working in place on the open tenders the server
 * sent. Signed out, the first 8 matches show and the rest sit behind one push
 * to a free account; the full public board is one link away either way.
 */
export function HomeBoard({
  items,
  total,
  countryName,
  areaLabel,
  regions,
  trades,
  signedIn,
  hrefs,
  alertLabel,
}: {
  items: BoardItem[];
  total: number;
  countryName: string;
  /** What the place list holds: "Province or city", "State". */
  areaLabel: string;
  regions: { slug: string; label: string }[];
  trades: BoardTrade[];
  alertLabel: string;
  signedIn: boolean;
  hrefs: { tender: string; board: string; signUp: string; alert: string };
}) {
  const [q, setQ] = useState("");
  const [trade, setTrade] = useState<string | null>(null);
  const [region, setRegion] = useState("");
  const [closing, setClosing] = useState(false);
  const dq = useDeferredValue(q);

  // The hero search and the "close within 7 days" number both land here.
  useEffect(() => {
    const onSearch = (e: Event) => {
      setQ(String((e as CustomEvent<string>).detail ?? ""));
      setTrade(null);
      setRegion("");
      setClosing(false);
    };
    const onHash = () => {
      if (window.location.hash === "#closing-soon") setClosing(true);
    };
    window.addEventListener("hv2:search", onSearch);
    window.addEventListener("hashchange", onHash);
    const first = window.setTimeout(onHash, 0);
    return () => {
      window.removeEventListener("hv2:search", onSearch);
      window.removeEventListener("hashchange", onHash);
      window.clearTimeout(first);
    };
  }, []);

  const results = useMemo(() => {
    const words = dq.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const match = items.filter(
      (it) =>
        (!trade || it.tradeKey === trade) &&
        (!region || it.region === region) &&
        (!closing || (it.days !== null && it.days >= 0 && it.days <= 7)) &&
        words.every((w) => `${it.title} ${it.trade ?? ""} ${it.place}`.toLowerCase().includes(w)),
    );
    // Someone who asked for what closes this week wants it soonest first.
    return closing ? match : biddableFirst(match);
  }, [items, dq, trade, region, closing]);

  const filtered = Boolean(dq.trim() || trade || region || closing);
  const limit = signedIn ? PREVIEW_IN : PREVIEW_OUT;
  const shown = results.slice(0, limit);
  // The server sends the soonest-closing part of a long board. With no filter on, the count is the whole board.
  const found = filtered ? results.length : total;
  const held = found - shown.length;
  const later = !filtered && items.some((it) => it.days !== null && it.days < LEAD_DAYS);
  const regionLabel = regions.find((r) => r.slug === region)?.label;

  const fullHref = (() => {
    const p = new URLSearchParams();
    if (dq.trim()) p.set("q", dq.trim());
    const t = trades.find((x) => x.key === trade);
    if (t?.slug) p.set("category", t.slug);
    if (region) p.set("region", region);
    if (closing) p.set("closing", "week");
    const s = p.toString();
    return s ? `${hrefs.board}?${s}` : hrefs.board;
  })();

  // Joining from here comes back to this same list.
  const joinHref = carrySearch(hrefs.signUp, { q: dq, category: trades.find((x) => x.key === trade)?.slug ?? undefined, region: region || undefined });

  const clear = () => {
    setQ("");
    setTrade(null);
    setRegion("");
    setClosing(false);
  };

  return (
    <section id="board" className="hv2-board" aria-labelledby="hv2-board-h">
      <div className="hv2-board-in">
        <div className="hv2-board-head">
          <h2 id="hv2-board-h">Open tenders in {regionLabel ?? countryName}</h2>
          <a href={fullHref} className="hv2-textlink" data-ev="home_card_clicked" data-ev-place="board" data-ev-kind="full-board">Open the full board</a>
        </div>

        <div className="hv2-tools">
          <div className="hv2-tools-row">
            <label className="hv2-field hv2-field-q">
              <span className="hv2-sr">Search the board</span>
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles, trades, places" autoComplete="off" enterKeyHint="search" />
            </label>
            {regions.length > 0 && (
              <label className="hv2-field">
                <span className="hv2-sr">{areaLabel}</span>
                <select value={region} onChange={(e) => setRegion(e.target.value)}>
                  <option value="">All of {countryName}</option>
                  {regions.map((r) => (
                    <option key={r.slug} value={r.slug}>{r.label}</option>
                  ))}
                </select>
              </label>
            )}
            <button id="closing-soon" type="button" className="hv2-chip" aria-pressed={closing} onClick={() => setClosing((c) => !c)}>
              Closing in 7 days
            </button>
          </div>
          {trades.length > 0 && (
            <div className="hv2-chips" role="group" aria-label="Trade">
              <button type="button" className="hv2-chip" aria-pressed={!trade} onClick={() => setTrade(null)}>All trades</button>
              {trades.map((t) => (
                <button key={t.key} type="button" className="hv2-chip" aria-pressed={trade === t.key} onClick={() => setTrade(trade === t.key ? null : t.key)}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <p className="hv2-count" aria-live="polite">
          <span>
            <b>{found}</b> open{filtered ? " match" : ""}
            {filtered && items.length < total ? `, of the ${items.length} closing soonest` : ""}
            {later && ". The ones you still have time to bid on come first."}
          </span>
          {filtered && (
            <button type="button" className="hv2-clear" onClick={clear}>Clear</button>
          )}
        </p>

        {results.length === 0 ? (
          <div className="hv2-empty">
            <strong>Nothing open for that right now.</strong>
            <span>Widen the search, or leave your email for the weekly list.</span>
            <div className="hv2-empty-acts">
              <button type="button" className="pf-btn out sm" onClick={clear}>Clear filters</button>
              <a href={hrefs.alert} className="hv2-textlink">{alertLabel}</a>
            </div>
          </div>
        ) : (
          <div className="hv2-results" key={`${dq}|${trade}|${region}|${closing}`}>
            {shown.map((it) => (
              <article key={it.slug} className="pf-opp hv2-opp">
                <div className={`pf-tile ${tone(it.days)}`}>
                  <div className="k">Closes</div>
                  <div className="n">{it.day}</div>
                  <div className="m">{it.month}</div>
                </div>
                <div className="pf-opp-main">
                  <a href={`${hrefs.tender}${it.slug}`} className="pf-opp-title" data-ev="home_card_clicked" data-ev-place="board" data-ev-kind="tender">{it.title}</a>
                  <span className="pf-opp-meta">
                    {[it.trade, it.place].filter(Boolean).join(" - ")}
                    {(it.trade || it.place) && " - "}
                    <strong className={tone(it.days)}>{left(it.days)}</strong>
                  </span>
                  <div className="pf-tags">
                    {it.pm ? <span className="pf-tag navy">Property manager job</span> : <span className="pf-tag line">Public tender</span>}
                    {it.demo && <span className="pf-tag amber">Sample</span>}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {held > 0 &&
          (signedIn ? (
            <a href={fullHref} className="pf-btn out sm hv2-more">See all {found} on the board</a>
          ) : (
            <div className="hv2-wall">
              <div>
                <strong>{held} more behind a free account.</strong>
                <span>See the full list, save in one tap, and match the board to your trades and area.</span>
              </div>
              <a href={joinHref} className="pf-btn mint" data-ev="home_cta_clicked" data-ev-place="board-wall" data-ev-role="trade">Create free account</a>
            </div>
          ))}
      </div>
    </section>
  );
}
