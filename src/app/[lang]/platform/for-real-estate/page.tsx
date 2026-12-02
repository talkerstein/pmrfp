import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { listVendors } from "@/lib/data/directory";
import type { VendorListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { loadAudience } from "@/lib/sponsors/audience-load";
import { FREE_LIMIT } from "@/lib/trusted/rules";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/** Canvas board "For real estate - trusted trades page, market intel". Counts are live; the brokerage plan is marked as not available yet. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.realestate.metaTitle };
}

const TILES = ["var(--pf-mint)", "#FFD98A", "#C9CCF2"];

export default async function PlatformForRealEstatePage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformAudience").realestate;
  const home = getT("platformCore").home;
  const country = await getVisitorMarket();
  const [vendors, loaded] = await Promise.all([
    listVendors({ country }).catch(() => [] as VendorListItem[]),
    loadAudience(country).catch(() => null),
  ]);
  const audience = loaded?.audience ?? null;
  const sample = vendors.slice(0, 3);
  const join = "/sign-up?role=real_estate_agent";
  const stats = [
    audience?.projects ? { n: audience.projects, label: fmt(t.statProjects, { country: home.country[country] }) } : null,
    audience && audience.awards > 0 ? { n: audience.awards, label: t.statAwards } : null,
    audience && audience.open > 0 ? { n: audience.open, label: t.statOpen } : null,
  ].filter((s): s is { n: number; label: string } => !!s).slice(0, 2);

  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "48px 32px 56px", gap: 48, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 16 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 68, lineHeight: 0.98, letterSpacing: -2.6 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 19, maxWidth: 540 }}>{t.lead}</p>
          <div className="pf-wrap" style={{ gap: 16 }}>
            <Link href={join} className="pf-btn mint" style={{ minHeight: 56, fontSize: 17 }}>{t.cta}</Link>
            <span className="pf-mo" style={{ color: "var(--pf-lav)" }}>{fmt(t.free, { n: FREE_LIMIT })}</span>
          </div>
        </div>
        {sample.length > 0 && (
          <div className="pf-card pf-stack" style={{ flex: "0 1 380px", borderRadius: 28, padding: 18, gap: 10, transform: "rotate(3deg)", color: "var(--pf-card)" }}>
            <div className="pf-mo" style={{ fontSize: 11, color: "var(--pf-sub)" }}>{t.cardUrl}</div>
            <div className="pf-row">
              <Image src={PHOTOS.keys.src} alt="" width={56} height={56} style={{ width: 56, height: 56, borderRadius: "50%", objectFit: "cover" }} />
              <span><strong className="pf-h md" style={{ fontSize: 19, color: "var(--pf-indigo)" }}>{t.cardTitle}</strong><br /><span style={{ fontSize: 14, color: "var(--pf-sub)" }}>{t.cardSub}</span></span>
            </div>
            {sample.map((v, i) => (
              <div key={v.slug} className="pf-soft pf-row" style={{ borderRadius: 14 }}>
                <span className="pf-mono" style={{ width: 40, height: 40, borderRadius: 12, background: TILES[i], fontSize: 16 }}>{v.name.charAt(0)}</span>
                <span><strong>{v.name}</strong><br /><span style={{ fontSize: 14, color: "var(--pf-sub)" }}>{v.categories.slice(0, 2).map((c) => tradeName(c, lang)).join(", ")}</span></span>
              </div>
            ))}
            <div className="pf-mo" style={{ fontSize: 11, letterSpacing: 0, color: "var(--pf-sub)" }}>{t.cardNote}</div>
          </div>
        )}
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
        {([["01", t.b1t, t.b1b, false], ["02", t.b2t, t.b2b, true], ["03", t.b3t, t.b3b, false]] as const).map(([num, title, body, mint]) => (
          <div key={num} className={mint ? "pf-mint pf-stack" : "pf-card pf-stack"} style={{ borderRadius: 24, padding: 28, gap: 10 }}>
            <span className="pf-num">{num}</span>
            <strong className="pf-h" style={{ fontSize: 24, color: mint ? "var(--pf-card)" : undefined }}>{title}</strong>
            <span className={mint ? undefined : "pf-mu"}>{body}</span>
          </div>
        ))}
      </section>

      <section className="pf-navy pf-wrap" style={{ borderRadius: 24, padding: 40, gap: 36 }}>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-mo">{t.intelTag}</div>
          <h2 className="pf-h" style={{ fontSize: 48, letterSpacing: -1.8 }}>{t.intelA} <span style={{ color: "var(--pf-mint)" }}>{t.intelB}</span></h2>
          <p className="pf-mu" style={{ margin: 0, fontSize: 18 }}>{t.intelBody}</p>
          <Link href="/platform/winners" className="pf-btn mint" style={{ alignSelf: "flex-start", minHeight: 52 }}>{t.intelCta}</Link>
        </div>
        <div className="pf-stack" style={{ flex: "1 1 340px", maxWidth: 460, gap: 12 }}>
          {stats.length > 0 && (
            <div className="pf-steps" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))`, gap: 12 }}>
              {stats.map((s, i) => (
                <div key={s.label} className="pf-stat" style={{ padding: 20 }}>
                  <div className={`n${i === 1 ? " outline" : ""}`} style={{ fontSize: 40 }}>{formatNumber(s.n, lang)}</div>
                  <div className="pf-mu">{s.label}</div>
                </div>
              ))}
            </div>
          )}
          <Image src={PHOTOS.retailAerial.src} alt={PHOTOS.retailAerial.alt} width={460} height={150} style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 18 }} />
        </div>
      </section>

      <section className="pf-card strong pf-wrap" style={{ borderRadius: 24, padding: 32, gap: 24 }}>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 6 }}>
          <div className="pf-mo">{t.officeTag}</div>
          <h2 className="pf-h" style={{ fontSize: 34, letterSpacing: -1.1 }}>{t.officeTitle}</h2>
          <span className="pf-mu">{t.officeBody}</span>
        </div>
        <Link href="/contact" className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.officeCta}</Link>
      </section>
    </>
  );
}
