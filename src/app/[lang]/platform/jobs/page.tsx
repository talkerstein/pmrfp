import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { listOpenJobs, type Job } from "@/lib/jobs/data";
import { EMPLOYMENT_TYPES, FREE_JOB_LIMIT, payLabelIn, type EmploymentType } from "@/lib/jobs/rules";
import { PHOTOS } from "@/lib/photos";
import { platformContext } from "@/lib/platform/feed";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Careers - job board". Real open jobs in the visitor's country; applying stays on the live job page. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformPeople.jobs.metaTitle };
}

const PATH = "/platform/jobs";
const TILE = ["var(--pf-mint)", "var(--pf-amber-bg)", "var(--pf-line-soft)", "var(--pf-mint-soft)"];

export default async function PlatformJobsPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ trade?: string; where?: string; type?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformPeople").jobs;
  const words = getT("jobsClient");
  const home = getT("platformCore").home;
  const { categories, regions, country } = ctx;
  const trade = categories.find((c) => c.slug === sp.trade);
  const region = regions.find((r) => r.slug === sp.where);
  const type = (EMPLOYMENT_TYPES as readonly string[]).includes(sp.type ?? "") ? (sp.type as EmploymentType) : null;
  const found = await listOpenJobs({ ...(trade ? { trade: trade.slug } : {}), ...(region ? { region: region.slug } : {}), ...(type ? { type } : {}) }).catch(() => ({ ready: false, jobs: [] as Job[] }));
  const jobs = found.jobs.filter((j) => j.country === country);
  const href = (ty: EmploymentType | null) => {
    const u = new URLSearchParams();
    if (trade) u.set("trade", trade.slug);
    if (region) u.set("where", region.slug);
    if (ty) u.set("type", ty);
    const s = u.toString();
    return s ? `${PATH}?${s}` : PATH;
  };
  const filtered = !!trade || !!region || !!type;

  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "40px 32px 48px", gap: 32 }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 16 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 60, lineHeight: 1, letterSpacing: -2.2 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <form action={localizePath(PATH, lang)} role="search" className="pf-dirsearch" style={{ maxWidth: 760 }}>
            <label htmlFor="pf-jt" className="pf-sr">{t.tradeLabel}</label>
            <select id="pf-jt" name="trade" defaultValue={trade?.slug ?? ""}>
              <option value="">{t.anyTrade}</option>
              {categories.map((c) => <option key={c.slug} value={c.slug}>{tradeName(c.name, lang)}</option>)}
            </select>
            <label htmlFor="pf-jw" className="pf-sr">{t.whereLabel}</label>
            <select id="pf-jw" name="where" defaultValue={region?.slug ?? ""}>
              <option value="">{fmt(t.anywhere, { country: home.country[country] })}</option>
              {regions.map((r) => <option key={r.slug} value={r.slug}>{regionName(r.name, lang)}</option>)}
            </select>
            {type && <input type="hidden" name="type" value={type} />}
            <button type="submit" className="pf-btn">{t.find}</button>
          </form>
        </div>
        <div className="pf-winart" style={{ flex: "0 1 360px", height: 230 }}>
          <i aria-hidden style={{ left: "auto", right: 0, top: 0, width: 220, height: 220 }} />
          <Image src={PHOTOS.electrical.src} alt={PHOTOS.electrical.alt} width={280} height={185} style={{ left: 0, right: "auto", top: 30, width: 280, height: 185, transform: "rotate(-3deg)" }} />
        </div>
      </section>

      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <div className="pf-main" style={{ flex: "999 1 560px" }}>
          <div className="pf-card pf-wrap" style={{ borderRadius: 18, padding: 12, gap: 8 }}>
            <Link href={href(null)} className={`pf-chip${type ? "" : " on"}`}>{t.all}</Link>
            {EMPLOYMENT_TYPES.map((ty) => <Link key={ty} href={href(ty)} className={`pf-chip${type === ty ? " on" : ""}`}>{words.employment[ty]}</Link>)}
          </div>
          {jobs.length === 0 && (
            <div className="pf-card pf-stack" style={{ padding: 24, borderStyle: "dashed", borderColor: "var(--pf-field)", gap: 8 }}>
              <strong style={{ fontSize: 18 }}>{t.empty}</strong>
              {filtered && <Link href={PATH} className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.clear}</Link>}
            </div>
          )}
          {jobs.map((j, i) => {
            const pay = payLabelIn(lang, words.pay, j.payMin, j.payMax, j.payUnit);
            return (
              <article key={j.id} className="pf-card pf-row" style={{ borderRadius: 18, padding: 18, gap: 16 }}>
                <div className="pf-mono" style={{ width: 60, height: 60, borderRadius: 16, background: TILE[i % TILE.length] }}>{(j.trade ?? j.title).charAt(0)}</div>
                <div className="pf-grow pf-stack" style={{ gap: 4 }}>
                  <div className="pf-mo" style={{ letterSpacing: 0 }}>{[words.employment[j.employmentType], j.trade ? tradeName(j.trade, lang) : null].filter(Boolean).join(" - ")}{j.pro ? ` - ${t.pro}` : ""}</div>
                  <Link href={`/jobs/${j.slug}`} className="pf-opp-title" style={{ fontSize: 20 }}>{j.title}</Link>
                  <span className="pf-mu">{[j.company.name, [j.city, j.province].filter(Boolean).join(", "), pay].filter(Boolean).join(" - ")}</span>
                </div>
                <Link href={`/jobs/${j.slug}`} className="pf-btn">{t.apply}</Link>
              </article>
            );
          })}
        </div>

        <aside className="pf-rail" style={{ flex: "1 1 300px", maxWidth: 380 }}>
          <section className="pf-mint pf-stack" style={{ padding: 24, gap: 8 }}>
            <strong className="pf-h" style={{ fontSize: 24, color: "var(--pf-card)" }}>{t.postTitle}</strong>
            <span>{fmt(t.postBody, { n: FREE_JOB_LIMIT })}</span>
            <Link href="/jobs/post" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.postCta}</Link>
          </section>
          <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 8 }}>
            <Image src={PHOTOS.floorCrew.src} alt={PHOTOS.floorCrew.alt} width={332} height={130} style={{ width: "100%", height: 130, objectFit: "cover", borderRadius: 14 }} />
            <strong className="pf-h md">{t.seekTitle}</strong>
            <span className="pf-mu">{t.seekBody}</span>
            <Link href="/talent/edit" style={{ fontWeight: 700 }}>{t.seekCta}</Link>
          </section>
        </aside>
      </div>
    </>
  );
}
