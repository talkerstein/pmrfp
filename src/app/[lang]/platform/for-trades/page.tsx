import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { Money, PriceLine } from "@/components/v3-pages/price";
import { FREE_JOB_LIMIT } from "@/lib/jobs/rules";
import { PHOTOS } from "@/lib/photos";
import { WEBSITE_MONTHLY_CAD } from "@/lib/platform/website";
import { PROFILE_PHOTOS } from "@/lib/pricing/plan-matrix";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { PRICING } from "@/lib/site";
import { FREE_CONTACTS_PER_MONTH } from "@/lib/talent/rules";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/** Canvas board "For trades - website, portfolio, careers, SEO engine". Limits and prices are read from the code that enforces them. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.trades.metaTitle };
}

const JUMP = ["website", "portfolio", "careers", "seo"] as const;
const SHOTS = [PHOTOS.officeTower, PHOTOS.siteCrew, PHOTOS.roof, PHOTOS.hvac];
const TILT = [-2, 1.5, 1, -1];

export default async function PlatformForTradesPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformAudience").trades;
  const join = "/sign-up?role=trade";
  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "48px 32px 56px", gap: 40, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 16 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 64, lineHeight: 1, letterSpacing: -2.4 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 19, maxWidth: 560 }}>{t.lead}</p>
          <div className="pf-wrap">
            <Link href={join} className="pf-btn mint" style={{ minHeight: 52 }}>{t.ctaList}</Link>
            <Link href="/platform/trade-pro" className="pf-btn out-navy" style={{ minHeight: 52 }}>{t.ctaPricing}</Link>
          </div>
        </div>
        <div className="pf-heroart" style={{ flex: "0 1 440px", height: 330 }}>
          <i aria-hidden style={{ width: 300, height: 300, right: -40, top: -30 }} />
          <Image src={PHOTOS.electrical.src} alt={PHOTOS.electrical.alt} width={230} height={180} className="a" style={{ width: 230, height: 180, top: 30 }} />
          <Image src={PHOTOS.roof.src} alt={PHOTOS.roof.alt} width={250} height={190} className="b" style={{ width: 250, height: 190, top: 110, right: 10 }} />
          <span className="pf-sticker" style={{ left: 30, bottom: 6 }}>{t.sticker}</span>
        </div>
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 14 }}>
        {JUMP.map((k) => (
          <a key={k} href={`#${k}`} className={`pf-jump${k === "seo" ? " dark" : ""}`}>
            <strong className="pf-h md">{t.jump[k].t}</strong>
            <span>{t.jump[k].b}</span>
          </a>
        ))}
      </section>

      <section id="website" className="pf-sec pf-wrap" style={{ gap: 36, alignItems: "flex-start" }}>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-row"><span className="pf-num">01</span><span className="pf-mo">{t.web.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.web.h2a} <span className="pf-hl">{t.web.h2b}</span></h2>
          <p className="pf-mu" style={{ margin: 0 }}>{t.web.body}</p>
          <span>- {t.web.p1}</span><span>- {t.web.p2}</span><span>- {t.web.p3}</span>
          <div className="pf-navy pf-wrap" style={{ borderRadius: 18, padding: "18px 20px", gap: 16 }}>
            <div className="pf-stack" style={{ flex: "1 1 220px", gap: 4 }}>
              <div className="pf-mo">{t.web.ownTag}</div>
              <div><span className="pf-h" style={{ fontSize: 40, color: "var(--pf-mint)" }}><Money cad={WEBSITE_MONTHLY_CAD} lang={lang} /></span> <span className="pf-mu">{t.web.perMonth}</span></div>
              <span className="pf-mu" style={{ fontSize: 14 }}>{t.web.ownBody}</span>
            </div>
            <Link href="/platform/website-setup" className="pf-btn mint" style={{ minHeight: 52 }}>{t.web.ownCta}</Link>
          </div>
          <div className="pf-soft" style={{ fontSize: 14 }}>{t.web.custom} <Link href="/services-for-trades" style={{ fontWeight: 700 }}>{t.web.customLink}</Link></div>
        </div>
        <div className="pf-mockb" style={{ flex: "1 1 380px", maxWidth: 520, transform: "rotate(1.5deg)" }}>
          <div className="bar"><i /><i /><span>{t.web.mockUrl}</span></div>
          <Image src={PHOTOS.roof.src} alt="" width={520} height={150} style={{ width: "100%", height: 150, objectFit: "cover" }} />
          <div className="pf-stack" style={{ padding: 16, gap: 6 }}>
            <strong className="pf-h md">{t.web.mockName}</strong>
            <span className="pf-mu">{t.web.mockLine}</span>
            <div className="pf-wrap" style={{ gap: 8 }}><span className="pf-btn xs">{t.web.mockQuote}</span><span className="pf-btn out xs">{t.web.mockProjects}</span></div>
          </div>
        </div>
      </section>

      <section id="portfolio" className="pf-sec pf-wrap" style={{ gap: 36, flexWrap: "wrap-reverse" }}>
        <div className="pf-shots" style={{ flex: "1 1 380px", maxWidth: 520 }}>
          {t.port.shots.map((label, i) => (
            <figure key={label} style={{ transform: `rotate(${TILT[i]}deg)` }}>
              <Image src={SHOTS[i].src} alt={label} width={250} height={120} />
              <figcaption>{label}</figcaption>
            </figure>
          ))}
        </div>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-row"><span className="pf-num">02</span><span className="pf-mo">{t.port.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.port.h2a} <span className="pf-hl">{t.port.h2b}</span></h2>
          <p className="pf-mu" style={{ margin: 0 }}>{t.port.body}</p>
          <span>- {fmt(t.port.p1, { free: FREE_PROJECT_LIMIT })}</span><span>- {t.port.p2}</span>
          <Link href="/platform/directory" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.port.cta}</Link>
        </div>
      </section>

      <section id="careers" className="pf-mint pf-wrap" style={{ borderRadius: 24, padding: 36, gap: 36 }}>
        <div className="pf-stack" style={{ flex: "1 1 420px", gap: 12 }}>
          <div className="pf-row"><span className="pf-num">03</span><span className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.careers.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4, color: "var(--pf-card)" }}>{t.careers.h2}</h2>
          <p style={{ margin: 0 }}>{t.careers.body}</p>
          <span>- {fmt(t.careers.p1, { jobs: FREE_JOB_LIMIT })}</span><span>- {t.careers.p2}</span><span>- {fmt(t.careers.p3, { contacts: FREE_CONTACTS_PER_MONTH })}</span>
          <Link href="/jobs/post" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.careers.cta}</Link>
        </div>
        <Image src={PHOTOS.siteCrew.src} alt={PHOTOS.siteCrew.alt} width={480} height={220} style={{ flex: "1 1 360px", maxWidth: 480, width: "100%", height: 220, objectFit: "cover", borderRadius: 16, border: "5px solid #fff", transform: "rotate(-0.5deg)" }} />
      </section>

      <section id="seo" className="pf-navy pf-stack" style={{ borderRadius: 24, padding: 36, gap: 24 }}>
        <div className="pf-stack" style={{ gap: 12, maxWidth: 820 }}>
          <div className="pf-row"><span className="pf-num inv">04</span><span className="pf-mo">{t.seo.tag}</span></div>
          <h2 className="pf-h" style={{ fontSize: 48, letterSpacing: -1.8 }}>{t.seo.h2a} <span style={{ color: "var(--pf-mint)" }}>{t.seo.h2b}</span></h2>
          <p className="pf-mu" style={{ margin: 0, fontSize: 18 }}>{t.seo.body}</p>
        </div>
        <div className="pf-flow">
          {t.seo.flow.map((step, i) => <span key={step} className={i === t.seo.flow.length - 1 ? "last" : undefined}>{step}</span>)}
        </div>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 14 }}>
          <div className="pf-stat"><div className="n" style={{ fontSize: 44 }}>{t.seo.s1n}</div><div className="pf-mu">{t.seo.s1b}</div></div>
          <div className="pf-stat"><div className="n outline" style={{ fontSize: 44 }}>{t.seo.s2n}</div><div className="pf-mu">{t.seo.s2b}</div></div>
          <div className="pf-stat"><div className="n outline" style={{ fontSize: 44 }}>{t.seo.s3n}</div><div className="pf-mu">{t.seo.s3b}</div></div>
        </div>
      </section>

      <section className="pf-stack" style={{ gap: 14 }}>
        <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}>{t.ladder.h2}</h2>
        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 14 }}>
          <div className="pf-card pf-stack" style={{ borderRadius: 20, padding: 24, gap: 6 }}>
            <strong className="pf-h md">{t.ladder.free}</strong>
            <div className="pf-h" style={{ fontSize: 32 }}>{t.ladder.freePrice}</div>
            <span>- {t.ladder.f1}</span><span>- {t.ladder.f2}</span><span>- {t.ladder.f3}</span><span>- {t.ladder.f4}</span>
          </div>
          <div className="pf-navy pf-stack" style={{ background: "var(--pf-card)", padding: 24, gap: 6 }}>
            <strong className="pf-h md">{t.ladder.pro}</strong>
            <div><span className="pf-h" style={{ fontSize: 32, color: "var(--pf-mint)" }}><Money cad={PRICING.proAnnual} lang={lang} /></span> <span className="pf-mu"><PriceLine tpl={t.ladder.perYear} cad={{}} lang={lang} w="6em" /></span></div>
            <span>- {t.ladder.p1}</span><span>- {t.ladder.p2}</span><span>- {t.ladder.p3}</span><span>- {fmt(t.ladder.p4, { photos: PROFILE_PHOTOS.paid })}</span>
          </div>
          <div className="pf-card pf-stack" style={{ borderRadius: 20, padding: 24, gap: 6 }}>
            <strong className="pf-h md">{t.ladder.featured}</strong>
            <div><span className="pf-h" style={{ fontSize: 32 }}><Money cad={PRICING.featuredAnnual} lang={lang} /></span> <span className="pf-mu"><PriceLine tpl={t.ladder.perYear} cad={{}} lang={lang} w="6em" /></span></div>
            <span>- {t.ladder.x1}</span><span>- {t.ladder.x2}</span><span>- {t.ladder.x3}</span><span>- {t.ladder.x4}</span>
          </div>
        </div>
        <span className="pf-mu" style={{ fontSize: 14 }}>{t.ladder.note}</span>
      </section>

      <section className="pf-mint pf-wrap" style={{ borderRadius: 24, padding: 32, gap: 24, justifyContent: "space-between" }}>
        <h2 className="pf-h" style={{ fontSize: 36, letterSpacing: -1.2, color: "var(--pf-card)", flex: "1 1 420px" }}>{t.close}</h2>
        <Link href={join} className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.ctaList}</Link>
      </section>
    </>
  );
}
