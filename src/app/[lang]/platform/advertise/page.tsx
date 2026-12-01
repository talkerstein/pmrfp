import type { Metadata } from "next";
import Link from "@/i18n/link";
import { loadAudience } from "@/lib/sponsors/audience-load";
import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { slotState, torontoDay } from "@/lib/sponsors/model";
import { currencyFor, sponsorPrice } from "@/lib/sponsors/pricing";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/**
 * Canvas board "Advertise - sponsor a trade and province". Numbers, slot
 * availability and the price come from the live sponsorship product
 * (lib/sponsors). Reserving goes to the live /advertise page, which owns the
 * enquiry form and the Stripe checkout for sponsors.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.advertise.metaTitle };
}

const WHO_TILE = ["var(--pf-mint)", "#FFD98A", "#C9CCF2", "#FFB4A8", "#A8D8FF"];

export default async function PlatformAdvertisePage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformAudience").advertise;
  const home = getT("platformCore").home;
  const country = await getVisitorMarket();
  const [loaded, sponsors] = await Promise.all([loadAudience(country).catch(() => null), getSponsorSnapshot().catch(() => [])]);
  const audience = loaded?.audience ?? null;
  const today = torontoDay();
  const n = (x: number) => formatNumber(x, lang);
  const stats = audience
    ? [
        audience.open > 0 && { v: n(audience.open), k: t.statOpen },
        audience.awards > 0 && { v: n(audience.awards), k: t.statAwards },
        audience.projects && { v: n(audience.projects), k: t.statProjects },
        audience.tradesWithWork > 0 && { v: n(audience.tradesWithWork), k: t.statTrades },
      ].filter((x): x is { v: string; k: string } => !!x)
    : [];
  const slots = (audience?.slots ?? []).filter((s) => s.open + s.awards + s.projects > 0).slice(0, 6);
  const showProjects = slots.some((s) => s.projects > 0);
  const live = (trade: string, where: string) => `/advertise?trade=${trade}&where=${encodeURIComponent(where)}#check`;

  return (
    <>
      <section className="pf-hero pf-stack" style={{ borderRadius: 20, padding: "48px 32px 56px" }}>
        <div className="pf-mo">{t.eyebrow}</div>
        <h1 className="pf-h" style={{ fontSize: 72, lineHeight: 0.98, letterSpacing: -2.8, maxWidth: 900 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
        <p className="pf-mu" style={{ margin: 0, fontSize: 20, maxWidth: 640 }}>{t.lead}</p>
        {stats.length > 0 && (
          <>
            <div className="pf-wrap" style={{ gap: 28, alignItems: "flex-start" }}>
              {stats.map((s, i) => (
                <div key={s.k}>
                  <div className={`pf-statn${i % 2 ? " outline" : ""}`}>{s.v}</div>
                  <div className="pf-mu">{s.k}</div>
                </div>
              ))}
            </div>
            <div className="pf-mo" style={{ color: "var(--pf-lav)" }}>{fmt(t.live, { country: home.country[country] })}</div>
          </>
        )}
      </section>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(210px, 100%), 1fr))", gap: 14 }}>
        {t.who.map((label, i) => (
          <div key={label} className="pf-card pf-stack" style={{ borderRadius: 20, padding: 20, gap: 12 }}>
            <i aria-hidden style={{ display: "block", width: 44, height: 44, borderRadius: 14, background: WHO_TILE[i % WHO_TILE.length] }} />
            <strong className="pf-h md" style={{ fontSize: 17 }}>{label}</strong>
          </div>
        ))}
      </section>

      <section className="pf-sec pf-wrap" style={{ gap: 36 }}>
        <div className="pf-stack" style={{ flex: "1 1 380px", gap: 12 }}>
          <h2 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.slotA} <span className="pf-hl">{t.slotB}</span></h2>
          <span>- {t.s1}</span><span>- {t.s2}</span><span>- {t.s3}</span>
          <span className="pf-mu">{t.report}</span>
        </div>
        <div className="pf-stack" style={{ flex: "1 1 340px", maxWidth: 420, background: "var(--pf-indigo)", color: "#fff", borderRadius: 20, padding: 18, gap: 12, transform: "rotate(2deg)" }}>
          <div className="pf-row" style={{ justifyContent: "space-between" }}><span className="pf-mo" style={{ fontSize: 11, color: "var(--pf-lav)" }}>{t.sampleTag}</span><span className="pf-mo" style={{ fontSize: 11, color: "var(--pf-lav)" }}>{t.sampleSlot}</span></div>
          <span className="pf-mono" style={{ width: 60, height: 60, background: "#fff", fontFamily: "var(--pf-fm)", fontSize: 10, color: "var(--pf-sub)" }}>{t.sampleLogo}</span>
          <strong className="pf-h" style={{ fontSize: 24, color: "#fff" }}>{t.sampleHeadline}</strong>
          <span className="pf-btn mint xs" style={{ alignSelf: "flex-start", cursor: "default" }}>{t.sampleCta}</span>
        </div>
      </section>

      <section id="slots" className="pf-card" style={{ borderRadius: 24, padding: 0, overflowX: "auto" }}>
        <div className="pf-wrap" style={{ justifyContent: "space-between", padding: "24px 24px 12px" }}>
          <h2 className="pf-h" style={{ fontSize: 28, letterSpacing: -1 }}>{t.busiest}</h2>
          <Link href="/advertise#check" className="pf-btn out sm">{t.closeCta}</Link>
        </div>
        {slots.length === 0 ? (
          <div className="pf-mu" style={{ padding: "0 24px 24px" }}>{t.empty}</div>
        ) : (
          <table className="pf-table" style={{ minWidth: 720 }}>
            <thead>
              <tr><th>{t.thTrade}</th><th>{t.thWhere}</th><th>{t.thOpen}</th><th>{t.thAwards}</th>{showProjects && <th>{t.thProjects}</th>}<th>{t.thSlot}</th><th /></tr>
            </thead>
            <tbody>
              {slots.map((s) => {
                const taken = slotState({ country, trade: s.trade, region: s.province, tier: "province" }, sponsors, today).taken;
                return (
                  <tr key={`${s.trade}|${s.province}`}>
                    <td><strong>{tradeName(s.tradeName, lang)}</strong></td>
                    <td>{regionName(s.province, lang)}</td>
                    <td><strong className="pf-h" style={{ fontSize: 18 }}>{n(s.open)}</strong></td>
                    <td>{n(s.awards)}</td>
                    {showProjects && <td>{n(s.projects)}</td>}
                    <td><span className={`pf-tag ${taken ? "amber" : "green"}`} style={{ fontSize: 11 }}>{taken ? t.taken : t.open}</span></td>
                    <td style={{ textAlign: "right" }}>{!taken && <Link href={live(s.trade, s.province)} className="pf-btn sm">{t.reserve}</Link>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div className="pf-mu" style={{ fontSize: 14, padding: "12px 24px 24px" }}>
          {fmt(t.foot, { price: `$${n(sponsorPrice("province", country).amount)}`, currency: currencyFor(country) })}{" "}
          <Link href="/advertise#pricing" style={{ fontWeight: 700 }}>{t.all}</Link>
        </div>
      </section>

      <section className="pf-mint pf-wrap" style={{ borderRadius: 24, padding: 32, gap: 24, justifyContent: "space-between" }}>
        <h2 className="pf-h" style={{ fontSize: 36, letterSpacing: -1.2, color: "var(--pf-card)", flex: "1 1 420px" }}>{t.close}</h2>
        <Link href="/advertise#check" className="pf-btn" style={{ minHeight: 56, fontSize: 17 }}>{t.closeCta}</Link>
      </section>
    </>
  );
}
