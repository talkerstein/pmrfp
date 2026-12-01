import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { CHANNEL_ORDER, FORUM_CHANNELS } from "@/lib/forum/categories";
import { listLatestThreads, type ThreadWithCategory } from "@/lib/forum/data";
import { listOpenJobs, type Job } from "@/lib/jobs/data";
import { FREE_JOB_LIMIT } from "@/lib/jobs/rules";
import { PHOTOS } from "@/lib/photos";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";

/**
 * Canvas board "Forum and jobs feed". Real rooms and the latest real threads;
 * posting, replying and search stay on the live forum, which owns those forms.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformPeople.forum.metaTitle };
}

const AVATAR = ["var(--pf-mint)", "var(--pf-amber-bg)", "var(--pf-line-soft)"];

export default async function PlatformForumPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformPeople").forum;
  const rooms = getT("forum").categories as Record<string, { name: string }>;
  const types = getT("jobsClient").employment;
  const country = await getVisitorMarket();
  const [threads, found] = await Promise.all([
    listLatestThreads(8).catch(() => [] as ThreadWithCategory[]),
    listOpenJobs().catch(() => ({ ready: false, jobs: [] as Job[] })),
  ]);
  // Country-first: a thread tagged for the other country is left out; untagged threads are for both.
  const shown = threads.filter((th) => !th.country || String(th.country).toUpperCase() === country);
  const jobs = found.jobs.filter((j) => j.country === country).slice(0, 3);
  const topics = [...FORUM_CHANNELS[CHANNEL_ORDER[0]], ...FORUM_CHANNELS.trades.slice(0, 5)];

  return (
    <div className="pf-cols" style={{ alignItems: "flex-start" }}>
      <nav aria-label={t.topics} className="pf-topics">
        <div className="pf-mo">{t.topics}</div>
        <Link href="/forum" aria-current="page">{t.all}</Link>
        {topics.map((slug) => <Link key={slug} href={`/forum/${slug}`}>{rooms[slug]?.name ?? slug}</Link>)}
        <Link href="/forum/rules" style={{ fontWeight: 700, textDecoration: "underline" }}>{t.rules}</Link>
      </nav>

      <div className="pf-main" style={{ flex: "999 1 520px" }}>
        <section className="pf-navy pf-wrap" style={{ borderRadius: 24, padding: 24, gap: 20 }}>
          <div className="pf-stack" style={{ flex: "1 1 320px", gap: 8 }}>
            <div className="pf-mo">{t.eyebrow}</div>
            <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          </div>
          <Image src={PHOTOS.siteCrew.src} alt={PHOTOS.siteCrew.alt} width={210} height={140} style={{ width: 210, height: 140, objectFit: "cover", borderRadius: 16, border: "5px solid #fff", transform: "rotate(3deg)" }} />
        </section>

        <form action={localizePath("/forum", lang)} role="search" className="pf-card pf-wrap" style={{ padding: 14, borderRadius: 20 }}>
          <label htmlFor="pf-fq" className="pf-sr">{t.askLabel}</label>
          <input id="pf-fq" name="q" type="search" placeholder={t.askPlaceholder} className="pf-input" style={{ flex: "1 1 280px", border: 0, background: "var(--pf-ground)" }} />
          <button type="submit" className="pf-btn out">{t.askCta}</button>
          <Link href="/forum" className="pf-btn">{t.post}</Link>
        </form>

        <h2 className="pf-h md" style={{ fontSize: 22 }}>{t.latest}</h2>
        {shown.length === 0 && <div className="pf-card pf-mu">{t.empty}</div>}
        {shown.map((th, i) => {
          const who = th.isAuto ? t.board : (th.author?.displayName ?? t.board);
          return (
            <article key={th.id} className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 10 }}>
              <div className="pf-row">
                <span className="pf-avatar" style={{ background: AVATAR[i % AVATAR.length] }}>{who.charAt(0).toUpperCase()}</span>
                <span className="pf-grow"><strong>{who}</strong><br /><span className="pf-mu" style={{ fontSize: 13 }}>{th.type === "question" ? t.question : t.discussion}{th.region ? ` - ${th.region}` : ""}</span></span>
                <span className="pf-tag green">{rooms[th.categorySlug]?.name ?? th.categorySlug}</span>
              </div>
              <Link href={th.path} className="pf-opp-title" style={{ fontSize: 20 }}>{th.title}</Link>
              <div className="pf-wrap">
                <Link href={th.path} className="pf-btn out sm">{t.reply}</Link>
                <span className="pf-mu">{plural(th.replyCount, t.replies, { n: formatNumber(th.replyCount, lang) })}</span>
              </div>
            </article>
          );
        })}
        <Link href="/forum" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.browseAll}</Link>
      </div>

      <aside className="pf-rail">
        <section className="pf-mint pf-stack" style={{ padding: 20, gap: 8 }}>
          <strong className="pf-h md" style={{ color: "var(--pf-card)" }}>{t.hiringTitle}</strong>
          <span>{fmt(t.hiringBody, { n: FREE_JOB_LIMIT })}</span>
          <Link href="/jobs/post" className="pf-btn sm" style={{ alignSelf: "flex-start" }}>{t.hiringCta}</Link>
        </section>
        <section className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 10 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.jobsTitle}</strong>
          {jobs.length === 0 && <div className="pf-mu" style={{ padding: 12, border: "1px dashed var(--pf-field)", borderRadius: 14 }}>{t.jobsEmpty}</div>}
          {jobs.map((j) => (
            <Link key={j.id} href={`/jobs/${j.slug}`} className="pf-simrow" style={{ flexDirection: "column", gap: 2 }}>
              <strong style={{ width: "auto" }}>{j.title}</strong>
              <span className="pf-mu" style={{ fontSize: 13 }}>{[types[j.employmentType], j.company.name, j.city].filter(Boolean).join(" - ")}</span>
            </Link>
          ))}
          <Link href="/platform/jobs" className="pf-railink" style={{ fontWeight: 700 }}>{t.jobsAll}</Link>
        </section>
        <section className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 6 }}>
          <strong className="pf-h md" style={{ fontSize: 18 }}>{t.houseTitle}</strong>
          <span>- {t.house1}</span><span>- {t.house2}</span><span>- {t.house3}</span>
        </section>
      </aside>
    </div>
  );
}
