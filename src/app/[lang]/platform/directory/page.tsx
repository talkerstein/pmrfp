import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { listVendors } from "@/lib/data/directory";
import type { VendorListItem } from "@/lib/data/types";
import { PHOTOS, tradePhoto } from "@/lib/photos";
import { MemberWall } from "@/components/platform/member-wall";
import { visitorCut } from "@/lib/platform/nav";
import { platformContext } from "@/lib/platform/feed";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Trade directory". Real companies from the directory, in the visitor's country only. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformDaily.directory.metaTitle };
}

const PATH = "/platform/directory";
const LIMIT = 12;
/** The five photo tiles, when the taxonomy has them. */
const TILE_SLUGS = ["roofing", "hvac", "electrical", "cleaning-janitorial", "snow-removal"];
const TILTS = [-1.5, 1, -1, 1.5, -0.5];

export default async function PlatformDirectoryPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ q?: string; trade?: string; where?: string }> }) {
  const lang = await setLangFrom(params);
  const [sp, ctx] = await Promise.all([searchParams, platformContext()]);
  const t = getT("platformDaily").directory;
  const home = getT("platformCore").home;
  const { categories, regions, country } = ctx;
  const countryName = home.country[country];

  const trade = categories.find((c) => c.slug === sp.trade);
  const region = regions.find((r) => r.slug === sp.where);
  const q = (sp.q ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  const vendors: VendorListItem[] = await listVendors({ country, ...(trade ? { category: trade.slug } : {}), ...(region ? { region: region.slug } : {}), ...(q ? { q } : {}) }).catch(() => []);
  const featured = vendors.find((v) => v.featured);
  const others = vendors.filter((v) => v !== featured);
  const cut = visitorCut(others.length, LIMIT, !!ctx.session);
  const rest = others.slice(0, cut.shown);
  const filtered = !!trade || !!region || q !== "";

  const tiles = TILE_SLUGS.map((s) => categories.find((c) => c.slug === s)).filter((c) => !!c);
  const chips = categories.filter((c) => !TILE_SLUGS.includes(c.slug)).slice(0, 10);
  const meta = (v: VendorListItem) =>
    [v.categories.slice(0, 3).map((c) => tradeName(c, lang)).join(", "), [v.city, v.province].filter(Boolean).join(", "), v.yearsInBusiness ? fmt(t.years, { n: v.yearsInBusiness }) : null].filter(Boolean).join(" - ");
  const liveHref = `/directory${trade ? `?category=${trade.slug}` : ""}`;

  return (
    <>
      <section className="pf-hero pf-stack" style={{ borderRadius: 20, padding: "40px 32px 56px" }}>
        <div className="pf-mo">{fmt(t.eyebrow, { trades: formatNumber(categories.length, lang), regions: formatNumber(regions.length, lang) })}</div>
        <h1 className="pf-h" style={{ fontSize: 56, lineHeight: 1.02, letterSpacing: -2, maxWidth: 800 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
        <form action={localizePath(PATH, lang)} role="search" className="pf-dirsearch">
          <label htmlFor="pf-dq" className="pf-sr">{t.whatLabel}</label>
          <input id="pf-dq" name="q" type="search" defaultValue={q} placeholder={t.whatPlaceholder} />
          <label htmlFor="pf-dw" className="pf-sr">{t.whereLabel}</label>
          <select id="pf-dw" name="where" defaultValue={region?.slug ?? ""}>
            <option value="">{fmt(t.anywhere, { country: countryName })}</option>
            {regions.map((r) => <option key={r.slug} value={r.slug}>{regionName(r.name, lang)}</option>)}
          </select>
          {trade && <input type="hidden" name="trade" value={trade.slug} />}
          <button type="submit" className="pf-btn">{t.search}</button>
        </form>
      </section>

      {tiles.length > 0 && (
        <section className="pf-tiles">
          {tiles.map((c, i) => {
            const p = tradePhoto(c.slug);
            return (
              <Link key={c.slug} href={`${PATH}?trade=${c.slug}`} style={{ transform: `rotate(${TILTS[i % TILTS.length]}deg)` }}>
                <Image src={p.src} alt={p.alt} width={240} height={190} />
                <span>{tradeName(c.name, lang)}</span>
              </Link>
            );
          })}
        </section>
      )}

      <section className="pf-wrap" style={{ gap: 8 }}>
        {chips.map((c) => (
          <Link key={c.slug} href={`${PATH}?trade=${c.slug}`} className={`pf-chip${trade?.slug === c.slug ? " on" : ""}`}>{tradeName(c.name, lang)}</Link>
        ))}
        <Link href="/directory" style={{ minHeight: 44, display: "inline-flex", alignItems: "center", padding: "0 16px", fontWeight: 700 }}>{fmt(t.allTrades, { n: formatNumber(categories.length, lang) })}</Link>
      </section>

      <section className="pf-stack" style={{ gap: 12 }}>
        <div className="pf-wrap" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}>
            {trade ? t.matching : region ? t.near : t.inCountry} <span className="pf-hl">{trade ? tradeName(trade.name, lang) : region ? regionName(region.name, lang) : countryName}</span>
          </h2>
          <span className="pf-mu">{vendors.length > 0 ? `${plural(vendors.length, t.count, { n: formatNumber(vendors.length, lang) })} - ` : ""}{t.live}</span>
        </div>

        {featured && (
          <article className="pf-navy pf-wrap" style={{ background: "var(--pf-card)", borderRadius: 18, padding: 20, gap: 20 }}>
            <div className="pf-mono" style={{ width: 72, height: 72, borderRadius: 18, background: "var(--pf-mint)", color: "var(--pf-card)", fontSize: 32 }}>{featured.name.charAt(0)}</div>
            <div className="pf-stack" style={{ flex: "1 1 320px", minWidth: 0, gap: 4 }}>
              <div className="pf-tags">
                <span className="pf-tag" style={{ background: "var(--pf-mint)", color: "var(--pf-card)" }}>{t.featured}</span>
                {featured.verified && <span className="pf-tag" style={{ background: "transparent", border: "1px solid var(--pf-out-navy)", color: "var(--pf-lav)" }}>{t.verified}</span>}
              </div>
              <Link href={`/platform/company/${featured.slug}`} className="pf-h" style={{ fontSize: 24, color: "#fff", textDecoration: "none" }}>{featured.name}</Link>
              <span className="pf-mu">{meta(featured)}</span>
            </div>
            <Link href={`/platform/company/${featured.slug}`} className="pf-btn mint">{t.view}</Link>
          </article>
        )}

        {vendors.length === 0 ? (
          <div className="pf-card pf-stack" style={{ padding: 24, borderStyle: "dashed", borderColor: "var(--pf-field)", gap: 8 }}>
            <strong style={{ fontSize: 18 }}>{t.empty}</strong>
            {filtered && <Link href={PATH} className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.clear}</Link>}
          </div>
        ) : (
          <div className="pf-cogrid">
            {rest.map((v) => (
              <article key={v.slug} className="pf-card pf-row" style={{ borderRadius: 18, gap: 16 }}>
                <div className="pf-mono" style={{ width: 56, height: 56, background: "var(--pf-mint-soft)", color: "var(--pf-indigo)", fontSize: 24 }}>{v.name.charAt(0)}</div>
                <div className="pf-grow">
                  <Link href={`/platform/company/${v.slug}`} className="pf-opp-title">{v.name}</Link>
                  <div className="pf-mu">{meta(v)}</div>
                </div>
                <Link href={`/platform/company/${v.slug}`} className="pf-btn out sm">{t.view}</Link>
              </article>
            ))}
          </div>
        )}
        <MemberWall held={cut.held} />
        {ctx.session && vendors.length > rest.length + (featured ? 1 : 0) && <Link href={liveHref} className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{fmt(t.more, { n: formatNumber(vendors.length, lang) })}</Link>}
      </section>

      <section className="pf-mint pf-wrap" style={{ padding: 28, gap: 24 }}>
        <Image src={PHOTOS.loadingDocks.src} alt={PHOTOS.loadingDocks.alt} width={200} height={130} style={{ width: 200, height: 130, objectFit: "cover", borderRadius: 16, border: "5px solid #fff", transform: "rotate(-3deg)" }} />
        <div style={{ flex: "1 1 340px" }}>
          <h2 className="pf-h" style={{ fontSize: 30, letterSpacing: -1, lineHeight: 1.1, color: "var(--pf-card)" }}>{t.bandTitle}</h2>
          <p style={{ margin: "6px 0 0" }}>{t.bandBody}</p>
        </div>
        <Link href="/rfp-writer" className="pf-btn" style={{ minHeight: 52, padding: "0 24px" }}>{t.bandCta}</Link>
      </section>
    </>
  );
}
