import type { Metadata } from "next";
import { DeadlineTile } from "@/components/platform/deadline-tile";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import { closingSoon } from "@/components/platform/platform-shell";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { tradeName } from "@/i18n/terms";

/** The canvas's "Design system" board, built from the real components. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platform.kit.metaTitle };
}

const SWATCHES = [
  ["navy", "#161834"],
  ["card", "#1E2147"],
  ["indigo", "#282B59"],
  ["mint", "#91F2CF"],
  ["lavender", "#A9ADCE"],
  ["ground", "#F5F7FB"],
  ["soon", "#6B3A00"],
  ["now", "#B42318"],
] as const;

/** A date `n` days from today (Toronto), for the three sample tiles. */
function inDays(n: number): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto" }).format(new Date());
  return new Date(Date.parse(today) + n * 86_400_000).toISOString().slice(0, 10);
}

export default async function PlatformKitPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platform").kit;
  const shell = getT("platform").shell;
  const tenders = await closingSoon(3);
  return (
    <>
      <div className="pf-hero pf-kit-hero">
        <div className="pf-stack" style={{ gap: 8 }}>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h">{t.h1}</h1>
        </div>
        <p>{t.lead}</p>
      </div>

      <section className="pf-kit-sec">
        <h2 className="pf-mo">{t.color}</h2>
        <div className="pf-kit-sw">
          {SWATCHES.map(([key, hex]) => (
            <div key={key}>
              <i style={{ background: hex, border: key === "ground" ? "1px solid var(--pf-line)" : undefined }} />
              <strong>{t.swatches[key].name}</strong>
              <div className="pf-mu">{hex} {t.swatches[key].use}</div>
            </div>
          ))}
        </div>
      </section>

      <div className="pf-kit-two">
        <section className="pf-kit-sec">
          <h2 className="pf-mo">{t.type}</h2>
          <div className="pf-h xl">{t.display.a} <span className="pf-hl">{t.display.b}</span></div>
          <div className="pf-h md">{t.titleSample}</div>
          <div style={{ fontSize: 16 }}>{t.bodySample}</div>
          <div className="pf-mu" style={{ fontSize: 14 }}>{t.metaSample}</div>
          <div className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.monoSample}</div>
        </section>
        <section className="pf-kit-sec">
          <h2 className="pf-mo">{t.buttons}</h2>
          <div className="pf-navy pf-wrap" style={{ borderRadius: 14 }}>
            <button type="button" className="pf-btn mint">{t.btn.primaryNavy}</button>
            <button type="button" className="pf-btn out-navy">{t.btn.outlineNavy}</button>
          </div>
          <div className="pf-wrap">
            <button type="button" className="pf-btn">{t.btn.primaryLight}</button>
            <button type="button" className="pf-btn out">{t.btn.secondary}</button>
            <button type="button" className="pf-btn saved">{t.btn.saved}</button>
            <button type="button" className="pf-btn" disabled>{t.btn.disabled}</button>
          </div>
          <div className="pf-wrap" style={{ gap: 8 }}>
            {["HVAC", "Electrical", "Roofing"].map((name, i) => (
              <button key={name} type="button" className="pf-chip" aria-pressed={i === 0}>{tradeName(name, lang)}</button>
            ))}
          </div>
        </section>
      </div>

      <div className="pf-kit-two">
        <section className="pf-kit-sec">
          <h2 className="pf-mo">{t.tile}</h2>
          <div className="pf-row" style={{ gap: 16, alignItems: "flex-start" }}>
            <DeadlineTile deadline={inDays(1)} />
            <DeadlineTile deadline={inDays(6)} />
            <DeadlineTile deadline={inDays(14)} />
            <div className="pf-grow pf-mu">{t.tileRule}</div>
          </div>
        </section>
        <section className="pf-kit-sec">
          <h2 className="pf-mo">{t.card}</h2>
          {tenders.length === 0 ? <div className="pf-card pf-mu">{t.cardEmpty}</div> : tenders.map((r) => <OpportunityCard key={r.slug} item={r} />)}
          <div className="pf-mu">{t.cardRule} {tenders.length > 0 && t.cardLive}</div>
        </section>
      </div>
      <span className="pf-sr">{shell.ticker}</span>
    </>
  );
}
