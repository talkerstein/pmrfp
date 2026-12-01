import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { getCategories } from "@/lib/data/taxonomy";
import { PHOTOS } from "@/lib/photos";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";

/** Canvas board "For property managers - post, vet, tools, company page". The company-page section is marked as not available yet. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.pms.metaTitle };
}

const TOOLS = [
  ["insurance", "/vendor-insurance-tracker", -1],
  ["renewal", "/contract-renewal-calendar", 1],
  ["bids", "/bid-comparison", -0.5],
  ["roster", "/after-hours-vendor-roster", 1.5],
] as const;
const VET = [PHOTOS.hvac, PHOTOS.electrical, PHOTOS.lobby, PHOTOS.snow];
const TILT = [-2, 1.5, 1, -1];

export default async function PlatformForPmsPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformAudience").pms;
  const trades = (await getCategories().catch(() => [])).length;
  const post = "/rfp-writer";
  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "48px 32px 56px", gap: 40, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 16 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 64, lineHeight: 1, letterSpacing: -2.4 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 19, maxWidth: 560 }}>{t.lead}</p>
          <div className="pf-wrap">
            <Link href={post} className="pf-btn mint" style={{ minHeight: 52 }}>{t.ctaPost}</Link>
            <Link href="/platform/directory" className="pf-btn out-navy" style={{ minHeight: 52 }}>{t.ctaBrowse}</Link>
          </div>
          <div className="pf-mo" style={{ color: "var(--pf-lav)" }}>{t.note}</div>
        </div>
        <div className="pf-heroart" style={{ flex: "0 1 440px", height: 330 }}>
          <i aria-hidden style={{ width: 300, height: 300, right: -40, top: -30 }} />
          <Image src={PHOTOS.retailAerial.src} alt={PHOTOS.retailAerial.alt} width={240} height={180} className="a" style={{ width: 240, height: 180, top: 30 }} />
          <Image src={PHOTOS.keys.src} alt={PHOTOS.keys.alt} width={240} height={180} className="b" style={{ width: 240, height: 180, top: 120, right: 10 }} />
          <span className="pf-sticker" style={{ left: 30, bottom: 6 }}>{t.sticker}</span>
        </div>
      </section>

      <section id="post" className="pf-sec pf-wrap" style={{ gap: 36 }}>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-row"><span className="pf-num">01</span><span className="pf-mo">{t.post.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.post.h2a} <span className="pf-hl">{t.post.h2b}</span></h2>
          <p className="pf-mu" style={{ margin: 0 }}>{t.post.body}</p>
          <span>- {t.post.p1}</span><span>- {t.post.p2}</span><span>- {t.post.p3}</span>
          <Link href={post} className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.post.cta}</Link>
        </div>
        <div className="pf-card strong pf-stack" style={{ flex: "1 1 360px", maxWidth: 480, borderRadius: 18, padding: 20, gap: 10, transform: "rotate(1.5deg)" }}>
          <div className="pf-tags"><span className="pf-tag navy">{t.post.exTag}</span><span className="pf-tag amber">{t.post.exLabel}</span></div>
          <strong className="pf-h" style={{ fontSize: 22 }}>{t.post.exTitle}</strong>
          <span className="pf-mu">{t.post.exBody}</span>
          <span className="pf-btn mint xs" style={{ alignSelf: "flex-start", cursor: "default" }}>{t.post.exCta}</span>
        </div>
      </section>

      <section id="vet" className="pf-sec pf-wrap" style={{ gap: 36, flexWrap: "wrap-reverse" }}>
        <div className="pf-shots plain" style={{ flex: "1 1 360px", maxWidth: 480 }}>
          {VET.map((p, i) => <Image key={p.src} src={p.src} alt={p.alt} width={234} height={140} style={{ transform: `rotate(${TILT[i]}deg)` }} />)}
        </div>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-row"><span className="pf-num">02</span><span className="pf-mo">{t.vet.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.vet.h2a} <span className="pf-hl">{t.vet.h2b}</span></h2>
          <p className="pf-mu" style={{ margin: 0 }}>{t.vet.body}</p>
          <span>- {fmt(t.vet.p1, { trades: formatNumber(trades, lang) })}</span><span>- {t.vet.p2}</span><span>- {t.vet.p3}</span>
          <Link href="/platform/directory" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.vet.cta}</Link>
        </div>
      </section>

      <section id="tools" className="pf-mint pf-stack" style={{ borderRadius: 24, padding: 36, gap: 20 }}>
        <div className="pf-stack" style={{ gap: 12, maxWidth: 760 }}>
          <div className="pf-row"><span className="pf-num">03</span><span className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.tools.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4, color: "var(--pf-card)" }}>{t.tools.h2}</h2>
        </div>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 14 }}>
          {TOOLS.map(([key, href, tilt]) => (
            <Link key={key} href={href} className="pf-jump" style={{ transform: `rotate(${tilt}deg)`, minHeight: 0 }}>
              <strong className="pf-h md" style={{ fontSize: 18 }}>{t.tools[key].t}</strong>
              <span>{t.tools[key].b}</span>
            </Link>
          ))}
        </div>
      </section>

      <section id="site" className="pf-navy pf-stack" style={{ borderRadius: 24, padding: 36, gap: 12 }}>
        <div className="pf-row"><span className="pf-num inv">04</span><span className="pf-mo">{t.site.tag}</span></div>
        <h2 className="pf-h" style={{ fontSize: 44, letterSpacing: -1.6 }}>{t.site.h2a} <span style={{ color: "var(--pf-mint)" }}>{t.site.h2b}</span></h2>
        <p className="pf-mu" style={{ margin: 0, fontSize: 18, maxWidth: 760 }}>{t.site.body}</p>
        <span>- {t.site.p1}</span><span>- {t.site.p2}</span><span>- {t.site.p3}</span>
        <span className="pf-mu" style={{ fontSize: 14 }}>{t.site.price}</span>
        <Link href="/contact" className="pf-btn mint" style={{ alignSelf: "flex-start" }}>{t.site.cta}</Link>
      </section>

      <section className="pf-card strong pf-wrap" style={{ borderRadius: 24, padding: 32, gap: 24, justifyContent: "space-between" }}>
        <h2 className="pf-h" style={{ fontSize: 36, letterSpacing: -1.2, flex: "1 1 420px" }}>{t.close}</h2>
        <Link href={post} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.ctaPost}</Link>
      </section>
    </>
  );
}
