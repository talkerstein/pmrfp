import type { Metadata } from "next";
import Image from "next/image";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { WebsiteAnchor } from "@/components/links/website-anchor";
import { getSession } from "@/lib/access/access";
import { publicImageSource } from "@/lib/d1/public-asset-preview";
import { getVendor } from "@/lib/data/directory";
import { listOrgProjects, listPublishedReviews } from "@/lib/data/projects";
import { websiteLink } from "@/lib/links/policy";
import { insuranceText } from "@/lib/organizations/insurance";
import { tradePhotoForName } from "@/lib/photos";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { reviewStats } from "@/lib/projects/reviews";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { propertyTypeName, regionName, tradeName } from "@/i18n/terms";

/**
 * Canvas board "Company profile with project pages". Real company, projects
 * and reviews only; the owner-only blocks show to the company's own account.
 * Quote requests and saving stay on the live profile, which owns those forms.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string; slug: string }> }): Promise<Metadata> {
  const { lang, slug } = await params;
  const v = await getVendor(slug).catch(() => null);
  return { title: v?.name ?? getDictionary(hasLocale(lang) ? lang : "en").platformPeople.profile.notFound };
}

export default async function PlatformCompanyPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { slug } = await params;
  const v = await getVendor(slug).catch(() => null);
  if (!v) notFound();
  const t = getT("platformPeople").profile;
  const [session, projects, reviews] = await Promise.all([
    getSession().catch(() => null),
    listOrgProjects(v.id, 5).catch(() => []),
    listPublishedReviews({ organizationId: v.id }, 6).catch(() => []),
  ]);
  const owner = session?.organization?.id === v.id;
  const org = owner ? session.organization : null;
  const stats = reviewStats(reviews);
  const site = v.website ? websiteLink({ ...v.link, website: v.website, slug: v.slug }) : null;
  const trades = v.categories.map((c) => tradeName(c, lang));
  const areas = v.regions.map((r) => regionName(r, lang));
  const place = [v.city, v.province].filter(Boolean).join(", ");
  const live = `/directory/${v.slug}`;
  const [lead, ...rest] = projects;
  const cover = lead?.heroUrl ? publicImageSource(lead.heroUrl).src : null;
  const fallback = tradePhotoForName(v.categories[0]);
  const todo = org
    ? [
        !org.logo_url && t.todoLogo,
        !org.insurance_status && t.todoInsurance,
        !org.short_description && t.todoAbout,
      ].filter((x): x is string => !!x)
    : [];
  const projectPlace = (p: { city: string | null; province: string | null }) => [p.city, p.province].filter(Boolean).join(", ");

  return (
    <div className="pf-stack" style={{ gap: 24, maxWidth: 1200 }}>
      <Link href="/platform/directory" style={{ fontWeight: 700 }}>{t.back}</Link>

      {org && (
        <div className="pf-navy pf-wrap" style={{ background: "var(--pf-card)", borderRadius: 14, padding: "12px 24px", gap: 12 }}>
          <strong style={{ flex: "1 1 300px" }}>{t.ownerBar}</strong>
          <span className="pf-mu">{fmt(t.ownerScore, { n: org.profile_completion_score })}</span>
          <span className="pf-progress" style={{ width: 120, background: "var(--pf-rule-navy)" }}><i style={{ width: `${Math.min(100, org.profile_completion_score)}%`, background: "var(--pf-mint)" }} /></span>
          <Link href="/dashboard/company" className="pf-btn mint sm">{t.edit}</Link>
        </div>
      )}

      <section className="pf-card" style={{ padding: 0, borderRadius: 20, overflow: "hidden" }}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element -- member upload served from the project store
          <img src={cover} alt={lead.title} style={{ display: "block", width: "100%", height: 260, objectFit: "cover" }} />
        ) : (
          <Image src={fallback.src} alt={fallback.alt} width={1200} height={260} style={{ display: "block", width: "100%", height: 260, objectFit: "cover" }} />
        )}
        <div className="pf-wrap" style={{ alignItems: "flex-end", gap: 20, padding: "0 24px 24px" }}>
          <div className="pf-logo-tile">
            {v.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- member upload
              <img src={publicImageSource(v.logoUrl).src} alt="" />
            ) : (
              <span>{v.name.charAt(0)}</span>
            )}
          </div>
          <div className="pf-stack" style={{ flex: "1 1 360px", minWidth: 0, gap: 6, paddingTop: 16 }}>
            <h1 className="pf-h" style={{ fontSize: 36, letterSpacing: -1.2 }}>{v.name}</h1>
            <span className="pf-mu">{[trades.slice(0, 3).join(", "), place, v.yearsInBusiness ? fmt(t.years, { n: v.yearsInBusiness }) : null].filter(Boolean).join(" - ")}</span>
            <div className="pf-tags">
              {v.featured && <span className="pf-tag navy">{t.featured}</span>}
              {v.verified && <span className="pf-tag green">{t.verified}</span>}
              {v.insuranceStatus && <span className="pf-tag green">{fmt(t.insurance, { status: insuranceText(v.insuranceStatus, lang) ?? "" })}</span>}
              {projects.length > 0 && <span className="pf-tag">{plural(projects.length, t.projects, { n: formatNumber(projects.length, lang) })}</span>}
              <span className="pf-tag">pmrfp.com/directory/{v.slug}</span>
            </div>
          </div>
          <div className="pf-wrap">
            <Link href={live} className="pf-btn">{t.quote}</Link>
            <Link href={live} className="pf-btn out">{t.save}</Link>
          </div>
        </div>
      </section>

      <div className="pf-cols" style={{ alignItems: "flex-start" }}>
        <div className="pf-main" style={{ flex: "999 1 560px", gap: 24 }}>
          {(v.fullDescription || v.shortDescription) && (
            <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 8 }}>
              <h2 className="pf-h md" style={{ fontSize: 22 }}>{t.about}</h2>
              <p className="pf-mu" style={{ margin: 0, whiteSpace: "pre-line" }}>{v.fullDescription || v.shortDescription}</p>
            </section>
          )}

          {lead && (
            <section className="pf-stack" style={{ gap: 14 }}>
              <div className="pf-mo">{t.featuredProject}</div>
              <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}><span className="pf-hl">{lead.title}</span></h2>
              {projectPlace(lead) && <span className="pf-mu">{projectPlace(lead)}</span>}
              <Link href={`/case-studies/${lead.slug}`} className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.openProject}</Link>
            </section>
          )}

          {rest.length > 0 && (
            <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 12 }}>
              <h2 className="pf-h md" style={{ fontSize: 22 }}>{t.moreProjects}</h2>
              <div className="pf-projgrid">
                {rest.map((p) => (
                  <Link key={p.slug} href={`/case-studies/${p.slug}`}>
                    {p.heroUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- member upload
                      <img src={publicImageSource(p.heroUrl).src} alt="" loading="lazy" />
                    ) : (
                      <Image src={fallback.src} alt="" width={260} height={130} />
                    )}
                    <strong>{p.title}</strong>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(stats.count > 0 || v.googleRating) && (
            <section className="pf-stack" style={{ gap: 16 }}>
              <div className="pf-wrap" style={{ justifyContent: "space-between", alignItems: "flex-end", gap: 12 }}>
                <div className="pf-stack" style={{ gap: 6 }}>
                  <div className="pf-mo">{t.reviewsEyebrow}</div>
                  <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}>{t.reviewsA} <span className="pf-hl">{t.reviewsB}</span></h2>
                </div>
                <Link href={live} className="pf-btn out">{t.leave}</Link>
              </div>
              <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(165px, 100%), 1fr))", gap: 12 }}>
                {stats.count > 0 && (
                  <div className="pf-navy" style={{ borderRadius: 18, padding: 18 }}>
                    <div className="pf-mo">{t.allSources}</div>
                    <div className="pf-h" style={{ fontSize: 40, color: "var(--pf-mint)" }}>{stats.average.toFixed(1)}</div>
                    <div className="pf-mu">{plural(stats.count, t.reviewCount, { n: formatNumber(stats.count, lang) })}</div>
                  </div>
                )}
                {v.googleRating && (
                  <div className="pf-card" style={{ borderRadius: 18, padding: 18 }}>
                    <div className="pf-mo">{t.google}</div>
                    <div className="pf-h" style={{ fontSize: 32 }}>{v.googleRating.toFixed(1)}</div>
                    <div className="pf-mu">{v.googleReviewCount ? `${plural(v.googleReviewCount, t.reviewCount, { n: formatNumber(v.googleReviewCount, lang) })} - ` : ""}{t.googleNote}</div>
                  </div>
                )}
              </div>
              {reviews.length > 0 && (
                <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 14 }}>
                  {reviews.map((r) => (
                    <article key={r.id} className="pf-card pf-stack" style={{ borderRadius: 18, padding: 18, gap: 8 }}>
                      <div aria-label={`${r.rating} / 5`} style={{ letterSpacing: 2, color: "var(--pf-card)" }}>{"★".repeat(Math.max(0, Math.min(5, r.rating)))}</div>
                      {r.verifiedVia && <span className="pf-tag green" style={{ alignSelf: "flex-start", fontSize: 11 }}>{t.verifiedJob}</span>}
                      <p style={{ margin: 0 }}>{r.body}</p>
                      <span className="pf-mu"><strong style={{ color: "var(--pf-card)" }}>{r.name}</strong>{r.company ? `, ${r.company}` : ""}</span>
                    </article>
                  ))}
                </div>
              )}
              <span className="pf-mu" style={{ fontSize: 14 }}>{t.reviewsNote}</span>
            </section>
          )}
        </div>

        <aside className="pf-rail" style={{ flex: "1 1 300px", maxWidth: 380 }}>
          <section className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 12 }}>
            <strong className="pf-h md" style={{ fontSize: 18 }}>{t.glance}</strong>
            {trades.length > 0 && <div><strong>{t.trades}</strong><br /><span className="pf-mu">{trades.join(", ")}</span></div>}
            {areas.length > 0 && <div><strong>{t.area}</strong><br /><span className="pf-mu">{areas.join(", ")}</span></div>}
            {v.propertyTypes.length > 0 && <div><strong>{t.worksOn}</strong><br /><span className="pf-mu">{v.propertyTypes.map((p) => propertyTypeName(p, lang)).join(", ")}</span></div>}
            {site && <div><strong>{t.website}</strong><br /><WebsiteAnchor link={site} /></div>}
          </section>

          {org && (
            <section className="pf-navy pf-stack" style={{ padding: 20, gap: 10 }}>
              <div className="pf-mo">{t.todoTag}</div>
              <strong className="pf-h md">{t.todoTitle}</strong>
              {todo.map((label) => <Link key={label} href="/dashboard/company" className="pf-todo">{label}</Link>)}
              <span className="pf-mu" style={{ fontSize: 14 }}>{fmt(t.todoNote, { free: FREE_PROJECT_LIMIT })}</span>
            </section>
          )}

          {org && (
            <section className="pf-mint pf-stack" style={{ padding: 20, gap: 8 }}>
              <strong className="pf-h md" style={{ fontSize: 18, color: "var(--pf-card)" }}>{t.badgeTitle}</strong>
              <span>{t.badgeBody}</span>
              <Link href="/badge" className="pf-btn sm" style={{ alignSelf: "flex-start" }}>{t.badgeCta}</Link>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
