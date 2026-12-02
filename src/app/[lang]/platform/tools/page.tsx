import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { PHOTOS } from "@/lib/photos";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas board "Free tools hub: value before signup". Only tools that exist
 * today are listed, each linking to the live tool, so there are no "designed"
 * or "proposed" cards that lead nowhere.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformAudience.tools.metaTitle };
}

const PATH = "/platform/tools";
type Tab = "pm" | "trade" | "re";
type Item = "insurance" | "renewal" | "bids" | "roster" | "templates" | "writer" | "costs" | "badge" | "winners" | "permits" | "trusted";
const TOOLS: Record<Tab, readonly (readonly [Item, string])[]> = {
  pm: [["insurance", "/vendor-insurance-tracker"], ["renewal", "/contract-renewal-calendar"], ["bids", "/bid-comparison"], ["roster", "/after-hours-vendor-roster"], ["templates", "/rfp-templates"], ["writer", "/rfp-writer"]],
  trade: [["costs", "/cost-guides"], ["badge", "/widgets"], ["winners", "/platform/winners"], ["permits", "/permit-history"]],
  re: [["trusted", "/platform/for-real-estate"], ["permits", "/permit-history"], ["winners", "/platform/winners"]],
};
const TILE = ["var(--pf-mint)", "#FFD98A", "#C9CCF2", "#FFB4A8", "#A8D8FF", "var(--pf-mint)"];

export default async function PlatformToolsPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ for?: string }> }) {
  await setLangFrom(params);
  const t = getT("platformAudience").tools;
  const sp = await searchParams;
  const tab: Tab = sp.for === "trade" || sp.for === "re" ? sp.for : "pm";
  return (
    <>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 20, padding: "36px 32px 48px", gap: 32, overflow: "hidden" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 12 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 60, lineHeight: 0.98, letterSpacing: -2.3 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
        </div>
        <div className="pf-heroart" style={{ flex: "0 1 340px", height: 210 }}>
          <Image src={PHOTOS.siteCrew.src} alt={PHOTOS.siteCrew.alt} width={210} height={150} className="a" style={{ width: 210, height: 150, top: 10, transform: "rotate(-5deg)" }} />
          <Image src={PHOTOS.keys.src} alt={PHOTOS.keys.alt} width={170} height={130} className="b" style={{ width: 170, height: 130, top: "auto", bottom: 0, transform: "rotate(6deg)" }} />
        </div>
      </section>

      <div className="pf-wrap" style={{ gap: 8 }}>
        {(["pm", "trade", "re"] as const).map((k) => (
          <Link key={k} href={k === "pm" ? PATH : `${PATH}?for=${k}`} className={`pf-chip${tab === k ? " on" : ""}`} aria-current={tab === k ? "true" : undefined} style={{ minHeight: 48, padding: "0 20px" }}>{t.tabs[k]}</Link>
        ))}
      </div>

      <section className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(330px, 100%), 1fr))", gap: 16 }}>
        {TOOLS[tab].map(([key, href], i) => (
          <Link key={key} href={href} className="pf-jump" style={{ borderRadius: 22, padding: 22, gap: 8, minHeight: 0 }}>
            <span className="pf-mono" style={{ width: 48, height: 48, borderRadius: 16, background: TILE[i % TILE.length] }}>{t.items[key].t.charAt(0)}</span>
            <strong className="pf-h md">{t.items[key].t}</strong>
            <span>{t.items[key].b}</span>
            <span style={{ marginTop: "auto", fontWeight: 700, textDecoration: "underline", color: "var(--pf-indigo)" }}>{t.open}</span>
          </Link>
        ))}
      </section>

      <section className="pf-mint pf-wrap" style={{ borderRadius: 22, padding: "22px 24px", gap: 16 }}>
        <div style={{ flex: "1 1 320px" }}><strong className="pf-h md" style={{ color: "var(--pf-card)" }}>{t.saveTitle}</strong><br />{t.saveBody}</div>
        <Link href="/sign-up" className="pf-btn" style={{ minHeight: 52 }}>{t.saveCta}</Link>
      </section>
    </>
  );
}
