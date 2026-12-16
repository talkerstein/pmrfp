import "@/components/work/work.css";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getVendor, listVendors } from "@/lib/data/directory";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { SITE } from "@/lib/site";
import { coverOf, entryFor, listWork, portfolioFor, relatedWork, splitBeforeAfter, workPath } from "@/lib/portfolio-imports/store";
import { WorkCard, workCardData } from "@/components/work/work-card";
import { WorkGallery } from "@/components/work/work-gallery";
import { ShareButton } from "@/components/work/share-button";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { alternatesFor, searchRobots } from "@/i18n/metadata";
import { fmt, formatDate, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

// The company's listing (and so whether this page may show at all) is read per request.
export const dynamic = "force-dynamic";

type Params = Promise<{ lang: string; slug: string; entry: string }>;
const base = SITE.url.replace(/\/$/, "");

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { lang, slug, entry: entrySlug } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const t = getDictionary(l).work;
  const entry = entryFor(slug, entrySlug);
  const v = entry ? await getVendor(slug) : null;
  if (!entry || !v) return { title: getDictionary(l).directory.profile.notFound, robots: { index: false, follow: false } };
  const title = fmt(t.meta.title, { title: entry.title, name: v.name });
  const description = fmt(t.meta.description, { service: entry.service, name: v.name, n: entry.images.length });
  const path = workPath(slug, entry.slug);
  const cover = coverOf(entry);
  return {
    title,
    description,
    // The entry is written in English: the French copy is for readers and points
    // here; the Spanish copy is kept out of Google (noindex, canonical to itself).
    alternates: { canonical: `${base}${String(alternatesFor(l, path).canonical)}` },
    ...searchRobots(l, path),
    openGraph: { type: "article", title, description, url: `${base}${localizePath(path, l)}`, images: [{ url: `${base}${cover.src}`, width: Math.min(cover.width, 1600), alt: cover.alt }] },
    twitter: { card: "summary_large_image", title, description, images: [`${base}${cover.src}`] },
  };
}

export default async function WorkEntryPage({ params }: { params: Params }) {
  const lang = await setLangFrom(params);
  const t = getT("work");
  const { slug, entry: entrySlug } = await params;
  const entry = entryFor(slug, entrySlug);
  // No page unless the company is listed and approved right now.
  const v = entry ? await getVendor(slug) : null;
  if (!entry || !v) notFound();
  const portfolio = portfolioFor(slug)!;
  const L = (p: string) => localizePath(p, lang);
  const path = workPath(slug, entry.slug);
  const profile = L(`/directory/${slug}`);
  const similarNext = `/pm-dashboard/rfps/new?invite=${slug}&similar=${slug}/${entry.slug}`;
  const quoteHref = L(`/sign-up?role=property_manager&next=${encodeURIComponent(similarNext)}`);
  const added = formatDate(entry.importedAt, lang, { month: "long", day: "numeric", year: "numeric" });
  const site = new URL(portfolio.site).hostname.replace(/^www\./, "");
  const cover = coverOf(entry);
  const { pairs } = splitBeforeAfter(entry.images);
  const showContact = v.contactVisibility === "show_contact";

  const live = (await listVendors()).map((x) => ({ slug: x.slug, name: x.name }));
  const names = new Map(live.map((x) => [x.slug, x.name]));
  const related = relatedWork({ orgSlug: slug, entry }, listWork(names.keys()));
  const card = (w: { orgSlug: string; entry: typeof entry }, by: boolean) =>
    workCardData(w.entry, {
      href: L(workPath(w.orgSlug, w.entry.slug)),
      kind: t.kind[w.entry.kind],
      count: w.entry.images.length > 1 ? plural(w.entry.images.length, t.photos) : null,
      by: by ? fmt(t.home.by, { name: names.get(w.orgSlug) ?? "" }) : null,
    });

  const facts: [string, string][] = [
    [t.facts.trade, tradeName(entry.trade, lang)],
    [t.facts.service, entry.service],
    ...(entry.sector !== "unknown" ? [[t.facts.sector, t.sector[entry.sector]] as [string, string]] : []),
    ...(entry.propertyType ? [[t.facts.property, entry.propertyType] as [string, string]] : []),
    ...(entry.city ? [[t.facts.location, entry.city] as [string, string]] : []),
    ...(entry.completed ? [[t.facts.completed, formatDate(`${entry.completed}-15T12:00:00Z`, lang, { month: "long", year: "numeric" })] as [string, string]] : []),
    [t.facts.photos, String(entry.images.length)],
  ];

  return (
    <>
      <JsonLd data={breadcrumbSchema([
        { name: "Home", path: "/" },
        { name: getT("directory").profile.directory, path: "/directory" },
        { name: v.name, path: `/directory/${slug}` },
        { name: entry.title, path },
      ])} />
      <JsonLd data={{
        "@context": "https://schema.org",
        "@type": "ImageGallery",
        name: entry.title,
        description: entry.description,
        url: `${base}${path}`,
        about: { "@type": "Service", name: entry.service, provider: { "@type": "LocalBusiness", name: v.name, url: `${base}/directory/${slug}` } },
        ...(entry.city ? { contentLocation: { "@type": "Place", name: entry.city } } : {}),
        ...(entry.completed ? { dateCreated: entry.completed } : {}),
        keywords: entry.tags.join(", "),
        image: entry.images.map((i) => ({
          "@type": "ImageObject",
          contentUrl: `${base}${i.src}`,
          thumbnailUrl: `${base}${i.thumb}`,
          caption: i.alt,
          creditText: v.name,
          width: Math.min(i.width, 1600),
        })),
      }} />

      <div className="pw-page">
        <nav className="pw-crumb" aria-label={getT("directory").profile.breadcrumb}>
          <a href={L("/directory")}>{getT("directory").profile.directory}</a>
          <span aria-hidden>/</span>
          <a href={profile}>{v.name}</a>
          <span aria-hidden>/</span>
          <span>{t.eyebrow}</span>
        </nav>

        <header className="pw-head">
          <div>
            <div className="pw-kicker">{t.kind[entry.kind]} · {entry.service}</div>
            <h1 className="pw-h1">{entry.title}</h1>
            <div className="pw-byline"><a href={profile}>{v.name}</a>{entry.city ? ` · ${entry.city}` : ""}</div>
          </div>
        </header>

        <div className="pw-cols">
          <div className="pw-main">
            <section aria-label={t.gallery}>
              {pairs.length > 0 && <h2 className="pw-h2">{t.beforeAfter}</h2>}
              <WorkGallery
                // Where each photo was found stays on the server: a source page URL can hold a private address.
                images={entry.images.map((i) => ({ ...i, sourceUrl: "", sourcePage: null }))}
                pairs={pairs.map((p) => [p.before.id, p.after.id])}
                labels={{ before: t.before, after: t.after, close: t.lightbox.close, prev: t.lightbox.prev, next: t.lightbox.next, count: t.lightbox.count, open: t.lightbox.open }}
              />
            </section>

            <p className="pw-desc">{entry.description}</p>

            <dl className="pw-facts">
              {facts.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val}</dd></div>)}
            </dl>

            {entry.workPerformed.length > 0 && (
              <section>
                <h2 className="pw-h2">{t.workPerformed}</h2>
                <ul className="pw-list">{entry.workPerformed.map((x) => <li key={x}>{x}</li>)}</ul>
              </section>
            )}
            {entry.materials.length > 0 && (
              <section>
                <h2 className="pw-h2">{t.materials}</h2>
                <ul className="pw-list">{entry.materials.map((x) => <li key={x}>{x}</li>)}</ul>
              </section>
            )}
            {entry.tags.length > 0 && <div className="pw-tags">{entry.tags.map((x) => <span key={x}>{x}</span>)}</div>}

            <p className="pw-source">{fmt(entry.origin === "job-records" ? t.sourceJobs : t.source, { site, date: added, name: v.name })}</p>
          </div>

          <aside className="pw-aside">
            <div className="pw-cta">
              <div className="h">{t.cta.head}</div>
              <p className="p">{t.cta.body}</p>
              <a className="pw-btn mint" href={quoteHref}>{t.cta.button}</a>
              {showContact && v.phone && <a className="pw-btn ghost" href={`tel:${v.phone.replace(/[^\d+]/g, "")}`}>{fmt(t.cta.call, { name: v.name })}</a>}
              <p className="f">{t.cta.free}</p>
            </div>
            <div className="pw-org">
              <div className="nm">{v.name}</div>
              {v.shortDescription && <div className="ds">{v.shortDescription}</div>}
              <a className="pw-btn line" href={profile}>{fmt(t.cta.profile, { name: v.name })}</a>
              <ShareButton title={`${entry.title} · ${v.name}`} label={t.share} copied={t.copied} />
            </div>
          </aside>
        </div>

        {related.sameCompany.length > 0 && (
          <section className="pw-more">
            <h2 className="pw-h2">{fmt(t.moreFrom, { name: v.name })}</h2>
            <ul className="pw-grid">{related.sameCompany.map((w) => <li key={w.entry.slug}><WorkCard c={card(w, false)} /></li>)}</ul>
          </section>
        )}
        {related.otherCompanies.length > 0 && (
          <section className="pw-more">
            <h2 className="pw-h2">{t.similar}</h2>
            <ul className="pw-grid">{related.otherCompanies.map((w) => <li key={w.orgSlug + w.entry.slug}><WorkCard c={card(w, true)} /></li>)}</ul>
          </section>
        )}
      </div>

      <div className="pw-sticky">
        <a className="pw-btn mint" href={quoteHref}>{t.cta.button}</a>
      </div>
      {/* The cover is the page's largest image: let the browser fetch it early. */}
      <link rel="preload" as="image" href={entry.images.length === 1 ? cover.src : cover.thumb} />
    </>
  );
}
