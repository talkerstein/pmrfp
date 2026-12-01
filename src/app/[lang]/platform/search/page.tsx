import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import { SavePill } from "@/components/platform/save-pill";
import { daysUntil } from "@/lib/data/fomo";
import type { RfpListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { MemberWall } from "@/components/platform/member-wall";
import { visitorCut } from "@/lib/platform/nav";
import { frenchLast, openTenders, platformContext } from "@/lib/platform/feed";
import { ALL_REGION, MAX_PICKS, ROLE_SIGNUP } from "@/lib/platform/prefs";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Search results and no-results state". */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformCore.search.metaTitle };
}

const PATH = "/platform/search";
const LIMIT = 40;
type SP = { q?: string; trade?: string | string[]; add?: string; where?: string; closing?: string; who?: string };

const list = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? v.split(",") : []);

export default async function PlatformSearchPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<SP> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformCore").search;
  const home = getT("platformCore").home;
  const save = getT("boardClient").save;
  const errorLabel = getT("platformCore").tender.saveError;
  const { categories, regions, country } = ctx;
  const countryName = home.country[country];

  // Only values that exist in the taxonomy are honoured.
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const trades = [...new Set([...list(sp.trade), sp.add ?? ""].filter((s) => bySlug.has(s)))].slice(0, MAX_PICKS);
  const where = regions.some((r) => r.slug === sp.where) ? (sp.where as string) : ALL_REGION;
  const closing = sp.closing === "7" || sp.closing === "30" ? Number(sp.closing) : 0;
  const who = sp.who === "public" || sp.who === "pm" ? sp.who : "all";
  const q = (sp.q ?? "").replace(/\s+/g, " ").trim().slice(0, 80);

  const href = (patch: { trades?: string[]; where?: string; closing?: number; who?: string; q?: string }) => {
    const u = new URLSearchParams();
    const tr = patch.trades ?? trades;
    if ((patch.q ?? q) !== "") u.set("q", patch.q ?? q);
    if (tr.length) u.set("trade", tr.join(","));
    if ((patch.where ?? where) !== ALL_REGION) u.set("where", patch.where ?? where);
    if (patch.closing ?? closing) u.set("closing", String(patch.closing ?? closing));
    if ((patch.who ?? who) !== "all") u.set("who", patch.who ?? who);
    const s = u.toString();
    return s ? `${PATH}?${s}` : PATH;
  };

  const names = new Set(trades.map((s) => bySlug.get(s)!.name));
  const rows: RfpListItem[] = (await openTenders(country, where, q || undefined)).filter((r) => {
    if (names.size && !r.categories.some((c) => names.has(c))) return false;
    if (closing) {
      const d = daysUntil(r.deadline);
      if (d === null || d > closing) return false;
    }
    if (who === "public" && r.sourceType !== "public_source") return false;
    if (who === "pm" && r.sourceType === "public_source") return false;
    return true;
  });
  const regionRow = regions.find((r) => r.slug === where);
  const place = regionRow ? regionName(regionRow.name, lang) : countryName;
  const filtered = trades.length > 0 || where !== ALL_REGION || closing > 0 || who !== "all" || q !== "";
  const join = localizePath(ctx.prefs ? ROLE_SIGNUP[ctx.prefs.role] : "/sign-up", lang);
  const unpicked = categories.filter((c) => !trades.includes(c.slug));

  const cut = visitorCut(rows.length, LIMIT, !!ctx.session);
  return (
    <div className="pf-cols" style={{ alignItems: "flex-start" }}>
      <aside className="pf-card pf-filters">
        <div className="pf-navy pf-stack" style={{ borderRadius: 16, padding: 14, gap: 8, marginBottom: 10 }}>
          <strong className="pf-h md" style={{ fontSize: 17 }}>{t.savedTitle}</strong>
          {ctx.session ? <Link href="/dashboard/saved-rfps" className="pf-onnavy">{t.savedLink}</Link> : <a href={join} className="pf-onnavy">{t.savedGuest}</a>}
        </div>
        <strong className="pf-h md" style={{ fontSize: 18 }}>{t.narrow}</strong>
        <form action={localizePath(PATH, lang)} className="pf-stack" style={{ gap: 6 }}>
          <label htmlFor="pf-sq" className="pf-mo pf-flabel">{t.q}</label>
          <input id="pf-sq" name="q" type="search" defaultValue={q} className="pf-input" />

          <div className="pf-mo pf-flabel">{t.trade}</div>
          {trades.length > 0 && (
            <div className="pf-wrap" style={{ gap: 6 }}>
              {trades.map((s) => (
                <Link key={s} href={href({ trades: trades.filter((x) => x !== s) })} className="pf-chip on" aria-label={fmt(t.remove, { name: tradeName(bySlug.get(s)!.name, lang) })}>
                  {tradeName(bySlug.get(s)!.name, lang)} ×
                </Link>
              ))}
            </div>
          )}
          {trades.length > 0 && <input type="hidden" name="trade" value={trades.join(",")} />}
          <label htmlFor="pf-add" className="pf-sr">{t.addTrade}</label>
          <select id="pf-add" name="add" defaultValue="" className="pf-input">
            <option value="">{t.addTrade}</option>
            {unpicked.map((c) => <option key={c.slug} value={c.slug}>{tradeName(c.name, lang)}</option>)}
          </select>

          <label htmlFor="pf-where" className="pf-mo pf-flabel">{t.where}</label>
          <select id="pf-where" name="where" defaultValue={where === ALL_REGION ? "" : where} className="pf-input">
            <option value="">{fmt(home.allOf, { country: countryName })}</option>
            {regions.map((r) => <option key={r.slug} value={r.slug}>{regionName(r.name, lang)}</option>)}
          </select>

          <fieldset className="pf-fset">
            <legend className="pf-mo pf-flabel">{t.closing}</legend>
            {([["", t.any], ["7", t.in7], ["30", t.in30]] as const).map(([v, label]) => (
              <label key={v} className="pf-opt"><input type="radio" name="closing" value={v} defaultChecked={String(closing || "") === v} /> {label}</label>
            ))}
          </fieldset>

          <fieldset className="pf-fset">
            <legend className="pf-mo pf-flabel">{t.who}</legend>
            {([["", t.all, false], ["public", t.public, false], ["pm", t.pm, true]] as const).map(([v, label, pro]) => (
              <label key={v} className="pf-opt">
                <input type="radio" name="who" value={v} defaultChecked={(who === "all" ? "" : who) === v} /> {label}
                {pro && <span className="pf-tag navy" style={{ fontSize: 11 }}>Trade Pro</span>}
              </label>
            ))}
          </fieldset>

          <button type="submit" className="pf-btn" style={{ marginTop: 10 }}>{t.apply}</button>
          {filtered && <Link href={PATH} className="pf-textbtn" style={{ textAlign: "center" }}>{t.clear}</Link>}
        </form>
      </aside>

      <div className="pf-main" style={{ flex: "999 1 560px", gap: 14 }}>
        {rows.length > 0 ? (
          <>
            <div className="pf-wrap" style={{ justifyContent: "space-between", gap: 12 }}>
              <h1 className="pf-h lg">
                <span className="pf-hl">{plural(rows.length, t.count, { n: formatNumber(rows.length, lang) })}</span> {fmt(t.across, { place })}
              </h1>
              <div className="pf-row" style={{ gap: 8 }}><span className="pf-mu">{t.sort}</span><span className="pf-btn out sm" style={{ cursor: "default" }}>{t.soonest}</span></div>
            </div>
            <div className="pf-navy pf-wrap" style={{ borderRadius: 18, padding: "14px 18px", gap: 12 }}>
              <div style={{ flex: "1 1 260px" }}><strong>{t.saveTitle}</strong> <span className="pf-mu">{t.saveBody}</span></div>
              <Link href="/weekly-email" className="pf-btn mint sm">{t.saveCta}</Link>
            </div>
            {frenchLast(rows, lang).slice(0, cut.shown).map((r) => (
              <OpportunityCard
                key={r.slug}
                item={r}
                action={ctx.canSave ? <SavePill slug={r.slug} initialSaved={ctx.saved.has(r.slug)} label={save.save} savedLabel={save.saved} errorLabel={errorLabel} /> : undefined}
              />
            ))}
            <MemberWall held={cut.held} />
            <span className="pf-mu" style={{ fontSize: 13 }}>{ctx.session && rows.length > LIMIT ? `${fmt(t.more, { n: LIMIT })} ` : ""}{t.footnote}</span>
          </>
        ) : (
          <div className="pf-card pf-wrap" style={{ padding: 36, borderRadius: 24, gap: 28 }}>
            <div className="pf-emptyart">
              <i aria-hidden />
              <Image src={PHOTOS.snow.src} alt={PHOTOS.snow.alt} width={200} height={150} />
            </div>
            <div className="pf-stack" style={{ flex: "1 1 340px", gap: 12 }}>
              <div className="pf-mo">{[t.empty.kicker, ...trades.map((s) => tradeName(bySlug.get(s)!.name, lang)), place].join(" - ")}</div>
              <h1 className="pf-h lg">{t.empty.h1}</h1>
              <p className="pf-mu" style={{ margin: 0 }}>{t.empty.body}</p>
              <div className="pf-wrap" style={{ gap: 8 }}>
                <Link href="/weekly-email" className="pf-btn">{t.empty.email}</Link>
                {filtered && <Link href={href({ where: ALL_REGION, closing: 0, who: "all", q: "" })} className="pf-btn out">{fmt(t.empty.widen, { country: countryName })}</Link>}
                <Link href="/platform/winners" className="pf-btn out">{t.empty.winners}</Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
