import type { Metadata } from "next";
import Link from "@/i18n/link";
import { loadBuyers } from "@/lib/buyers/load";
import { MemberWall } from "@/components/platform/member-wall";
import { visitorCut } from "@/lib/platform/nav";
import { platformContext } from "@/lib/platform/feed";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";

/** Entry to the "Buyer intelligence" board: every public buyer with something open right now. Canada only (the buyer directory is Canadian). */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.buyers.metaTitle };
}

const SHOWN = 60;
/** The buyer's page in the redesign: /platform/buyer/<province>/<buyer>. */
const profilePath = (province: string, buyer: string) => ["/platform/buyer", province, buyer].join("/");

export default async function PlatformBuyersPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformBets").buyers;
  const ctx = await platformContext();
  const pages = ctx.country === "CA" ? (await loadBuyers().catch(() => ({ pages: [] }))).pages : [];
  const ranked = pages
    .filter((p) => p.openBids.length > 0)
    .sort((a, b) => b.openBids.length - a.openBids.length || b.awards.count - a.awards.count || a.buyer.name.localeCompare(b.buyer.name));
  const cut = visitorCut(ranked.length, SHOWN, !!ctx.session);
  const rows = ranked.slice(0, cut.shown);
  return (
    <div className="pf-stack" style={{ gap: 18, maxWidth: 1160 }}>
      <div className="pf-mo">{t.eyebrow}</div>
      <h1 className="pf-h" style={{ fontSize: 44, lineHeight: 1.02, letterSpacing: -1.6 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>
      <p className="pf-mu" style={{ margin: 0, maxWidth: 640 }}>{t.lead}</p>
      {ctx.country !== "CA" ? (
        <div className="pf-card" style={{ padding: 24, borderRadius: 20 }}>{t.usOnly}</div>
      ) : rows.length === 0 ? (
        <div className="pf-card" style={{ padding: 24, borderRadius: 20 }}>{t.none}</div>
      ) : (
        <div className="pf-stack" style={{ gap: 10 }}>
          {rows.map((p) => (
            <Link key={p.path} href={profilePath(p.provinceSlug, p.buyer.slug)} className="pf-prow">
              <span className="pf-mark" aria-hidden>{p.openBids.length}</span>
              <span className="pf-grow">
                <strong className="pf-h" style={{ fontSize: 17 }}>{p.buyer.name}</strong>
                <br />
                <span className="pf-mu" style={{ fontSize: 14 }}>{p.province}</span>
              </span>
              <span className="pf-tag green">{fmt(t.open, { n: p.openBids.length })}</span>
              {p.awards.count > 0 && <span className="pf-mo" style={{ fontSize: 11 }}>{fmt(t.awards, { n: formatNumber(p.awards.count, lang) })}</span>}
            </Link>
          ))}
          <MemberWall held={cut.held} />
        </div>
      )}
    </div>
  );
}
