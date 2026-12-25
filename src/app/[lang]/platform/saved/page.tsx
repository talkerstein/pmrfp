import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { DeadlineTile } from "@/components/platform/deadline-tile";
import { FREE_SAVE_ROLES } from "@/lib/access/free-actions";
import { daysUntil } from "@/lib/data/fomo";
import { listRfps } from "@/lib/data/rfps";
import { isOpenListing } from "@/lib/data/site-counters";
import { SaveButton } from "@/components/dashboard/save-button";
import type { RfpListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { deadlineTone } from "@/lib/platform/deadline";
import { openTenders, platformContext } from "@/lib/platform/feed";
import { PLATFORM_HOME, roleKind } from "@/lib/platform/nav";
import { ROLE_SIGNUP, isPersonalized, splitMatches } from "@/lib/platform/prefs";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatDate, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Saved, notifications and alert settings". Everything shown is derived from the member's real saved list. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformDaily.saved.metaTitle };
}

const PATH = "/platform/saved";

export default async function PlatformSavedPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ show?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformDaily").saved;
  const home = getT("platformCore").home;
  const card = getT("platformCore").tender;
  const { session, prefs, country, categories, regions } = ctx;

  if (!session) {
    return (
      <div className="pf-card pf-stack" style={{ padding: 32, borderRadius: 20, gap: 12, maxWidth: 640 }}>
        <h1 className="pf-h lg">{t.guestTitle}</h1>
        <p className="pf-mu" style={{ margin: 0 }}>{t.guestBody}</p>
        <div className="pf-wrap">
          <a href={localizePath(`/sign-in?next=${encodeURIComponent(PATH)}`, lang)} className="pf-btn">{t.signIn}</a>
          <a href={localizePath(prefs ? ROLE_SIGNUP[prefs.role] : "/sign-up", lang)} className="pf-btn out">{t.join}</a>
        </div>
      </div>
    );
  }

  const bookmarks = ctx.savedItems ?? [];
  const board = bookmarks.length ? await listRfps({}).catch(() => null) : [];
  const boardBySlug = new Map(board?.filter(r => ctx.saved.has(r.slug)).map(r => [r.slug, r]));
  const unavailable = ctx.savedItems === null || (!board && bookmarks.some(r => !r.status));
  type SavedRow = Pick<RfpListItem, "slug" | "title" | "deadline" | "status" | "sourceType"> &
    Partial<Pick<RfpListItem, "categories" | "city" | "province" | "regionName">> & { endedId?: string };
  const saved = bookmarks.flatMap<SavedRow>(bookmark => {
    if (bookmark.status && bookmark.status !== "published") {
      return [{ ...bookmark, status: bookmark.status === "awarded" ? "awarded" : "closed",
        deadline: bookmark.deadline ?? null, sourceType: bookmark.sourceType ?? null, endedId: bookmark.rfpId }];
    }
    const row = boardBySlug.get(bookmark.slug);
    if (row) return [row];
    if (!bookmark.status) return [];
    const deadline = bookmark.deadline ?? null;
    return [{ ...bookmark, deadline, sourceType: bookmark.sourceType ?? null,
      status: (daysUntil(deadline) ?? 0) < 0 ? "closed" : "open" }];
  }).sort((a, b) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999"));
  const open = saved.filter(isOpenListing);
  const closed = saved.filter((r) => !isOpenListing(r));
  const show = sp.show === "closed" ? "closed" : sp.show === "all" ? "all" : "open";
  const rows = show === "closed" ? closed : show === "all" ? saved : open;
  const tomorrow = open.filter((r) => { const d = daysUntil(r.deadline); return d !== null && d <= 1; }).length;
  const week = open.filter((r) => { const d = daysUntil(r.deadline); return d !== null && d <= 7; }).length;
  const headline = tomorrow > 0 ? plural(tomorrow, t.weekTomorrow, { n: tomorrow }) : week > 0 ? plural(week, t.weekSoon, { n: week }) : t.weekNone;

  const hasRole = !!prefs && prefs.role !== "exploring";
  const personalized = isPersonalized(prefs);
  const pickNames = new Set(categories.filter((c) => prefs?.picks.includes(c.slug)).map((c) => c.name));
  const regionRow = regions.find((r) => r.slug === prefs?.region);
  const place = regionRow ? regionName(regionRow.name, lang) : fmt(home.allOf, { country: home.country[country] });
  const feedCount = personalized ? splitMatches([], await openTenders(country, prefs.region), pickNames).matches.length : 0;

  const at = (d: string) => `${d.slice(0, 10)}T12:00:00Z`;
  const left = (r: SavedRow) => {
    const d = daysUntil(r.deadline);
    if (!isOpenListing(r)) return r.deadline ? fmt(t.closedOn, { date: formatDate(at(r.deadline), lang, { month: "short", day: "numeric" }) }) : card.closed;
    return d === null ? card.noDate : d <= 0 ? card.today : d === 1 ? card.tomorrow : fmt(card.daysLeft, { n: d });
  };
  const notes = [
    ...open.filter((r) => { const d = daysUntil(r.deadline); return d !== null && d <= 3; }).map((r) => ({ href: `/rfps/${r.slug}`, title: fmt(t.noteCloses, { when: left(r).toLowerCase() }), body: r.title, hot: true })),
    ...(session.organization && session.organization.profile_completion_score < 100 ? [{ href: "/dashboard/company", title: t.noteProfile, body: t.noteProfileBody, hot: false }] : []),
    ...(!personalized ? [{ href: `${PLATFORM_HOME}?setup=${hasRole ? "tailor" : "role"}`, title: t.noteFeed, body: t.setFeed, hot: false }] : []),
  ];
  const tab = (key: string, label: string) => (
    <Link key={key} href={key === "open" ? PATH : `${PATH}?show=${key}`} className={`pf-chip${show === key ? " on" : ""}`} aria-current={show === key ? "true" : undefined}>{label}</Link>
  );
  const hire = roleKind(session.profile.primary_role) === "hire";
  // Trades and suppliers have a Bid Room for each job they saved (/dashboard/saved-rfps/[slug]).
  const bidder = (FREE_SAVE_ROLES as readonly string[]).includes(session.profile.primary_role);

  return (
    <div className="pf-stack" style={{ gap: 24 }}>
      <h1 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6, lineHeight: 1.05 }}>{t.week} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{headline}</span></h1>
      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <div className="pf-main" style={{ flex: "999 1 520px", gap: 14 }}>
          <div className="pf-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
            <h2 className="pf-h md" style={{ fontSize: 22 }}>{t.tenders}</h2>
            <span className="pf-mu">{t.sorted}</span>
          </div>
          <div className="pf-wrap" style={{ gap: 8 }}>
            {tab("open", fmt(t.tabOpen, { n: formatNumber(open.length, lang) }))}
            {tab("closed", fmt(t.tabClosed, { n: formatNumber(closed.length, lang) }))}
            {tab("all", fmt(t.tabAll, { n: formatNumber(saved.length, lang) }))}
          </div>
          <span className="pf-mu" style={{ fontSize: 14 }}>{ctx.canSave ? t.how : t.notTrade}</span>

          {unavailable && <p role="status" className="pf-mu">{t.unavailable}</p>}
          {!unavailable && saved.length === 0 && (
            <div className="pf-card pf-stack" style={{ padding: 24, borderStyle: "dashed", borderColor: "var(--pf-field)", gap: 8 }}>
              <strong className="pf-h md" style={{ fontSize: 18 }}>{t.emptyTitle}</strong>
              <span className="pf-mu">{t.emptyBody}</span>
              <Link href="/rfps" className="pf-btn sm" style={{ alignSelf: "flex-start" }}>{t.browse}</Link>
            </div>
          )}
          {rows.map((r) => {
            const tone = isOpenListing(r) ? deadlineTone(daysUntil(r.deadline)) : "later";
            const meta = [r.categories?.[0] ? tradeName(r.categories[0], lang) : null,
              regionName(r.city ? `${r.city}${r.province ? `, ${r.province}` : ""}` : (r.regionName ?? r.province ?? ""), lang)]
              .filter(Boolean).join(" - ");
            return (
              <article key={r.slug} className="pf-opp" style={{ borderRadius: 18, ...(tone === "now" ? { border: "2px solid var(--pf-red)" } : {}) }}>
                <DeadlineTile deadline={r.deadline} closed={!isOpenListing(r)} />
                <div className="pf-opp-main">
                  {r.endedId ? <strong className="pf-opp-title">{r.title}</strong> : <Link href={`/rfps/${r.slug}`} className="pf-opp-title">{r.title}</Link>}
                  <span className="pf-opp-meta">
                    {meta && `${meta} - `}<strong className={tone}>{left(r)}</strong>
                  </span>
                </div>
                <div className="pf-opp-act pf-wrap" style={{ gap: 8 }}>
                  {bidder && isOpenListing(r) && <Link href={`/dashboard/saved-rfps/${r.slug}`} prefetch={false} className="pf-btn out sm">{getT("bidRoom").work}</Link>}
                  {r.endedId ? <SaveButton rfpId={r.endedId} initialSaved removeOnly /> : <Link href={`/rfps/${r.slug}`} className="pf-btn sm">{t.open}</Link>}
                </div>
              </article>
            );
          })}

          <h2 className="pf-h md" style={{ fontSize: 22, marginTop: 12 }}>{t.searches}</h2>
          <div className="pf-card pf-wrap" style={{ borderRadius: 18, gap: 12 }}>
            {personalized ? (
              <>
                <div style={{ flex: "1 1 260px" }}>
                  <strong>{[...pickNames].map((n) => tradeName(n, lang)).join(", ")} - {place}</strong>
                  <div className="pf-mu">{plural(feedCount, t.openNow, { n: formatNumber(feedCount, lang) })}</div>
                </div>
                <Link href={PLATFORM_HOME} style={{ minHeight: 44, display: "inline-flex", alignItems: "center", fontWeight: 700 }}>{t.run}</Link>
              </>
            ) : (
              <>
                <div className="pf-mu" style={{ flex: "1 1 260px" }}>{t.setFeed}</div>
                <Link href={`${PLATFORM_HOME}?setup=role`} className="pf-btn out sm">{t.setFeedCta}</Link>
              </>
            )}
          </div>

          <div className="pf-wrap" style={{ gap: 20, padding: 24, border: "1.5px dashed var(--pf-field)", borderRadius: 20 }}>
            <Image src={PHOTOS.keys.src} alt={PHOTOS.keys.alt} width={130} height={96} style={{ width: 130, height: 96, objectFit: "cover", borderRadius: 14, border: "5px solid #fff", transform: "rotate(-4deg)" }} />
            <div style={{ flex: "1 1 280px" }}>
              <strong className="pf-h md" style={{ fontSize: 18 }}>{t.vendorsTitle}</strong>
              <div className="pf-mu">{t.vendorsBody}</div>
            </div>
            {hire ? <Link href="/pm-dashboard/saved-vendors" className="pf-btn sm">{t.vendorsOpen}</Link> : <Link href="/directory" className="pf-btn sm">{t.vendorsBrowse}</Link>}
          </div>
        </div>

        <aside className="pf-rail" style={{ flex: "1 1 320px", maxWidth: 400 }}>
          <section className="pf-navy pf-stack" style={{ padding: 20, gap: 4 }}>
            <strong className="pf-h md" style={{ fontSize: 18, paddingBottom: 8 }}>{t.notes}</strong>
            {notes.length === 0 && <span className="pf-mu">{t.notesEmpty}</span>}
            {notes.map((n) => (
              <Link key={n.href + n.title} href={n.href} className="pf-note">
                <i aria-hidden style={{ background: n.hot ? "#FFB4A8" : "var(--pf-mint)" }} />
                <span><strong>{n.title}</strong><br /><span className="pf-mu">{n.body}</span></span>
              </Link>
            ))}
          </section>

          <section className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 10 }}>
            <strong className="pf-h md" style={{ fontSize: 18 }}>{t.reach}</strong>
            <div><strong>{t.reachDeadline}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{t.reachDeadlineBody}</span></div>
            <div><strong>{t.reachDigest}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{t.reachDigestBody}</span></div>
            <div><strong>{t.reachDaily}</strong> <span className="pf-tag navy" style={{ fontSize: 11 }}>Trade Pro</span><br /><span className="pf-mu" style={{ fontSize: 14 }}>{t.reachDailyBody}</span></div>
            <Link href="/dashboard/settings" className="pf-btn out sm">{t.reachCta}</Link>
            <span className="pf-mu" style={{ fontSize: 13 }}>{t.reachNote}</span>
          </section>
        </aside>
      </div>
    </div>
  );
}
