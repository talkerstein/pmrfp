"use client";

/**
 * The four-step "set up your website" walk-through. Choices live in the
 * browser only: nothing is saved or charged, and the last step sends the
 * company to the contact page with its choices in view. There is no checkout
 * for this add-on yet.
 */
import { useState } from "react";
import { WEBSITE_LOOKS, WEBSITE_PARTS, WEBSITE_PARTS_OFF, type WebsiteLook, type WebsitePart } from "@/lib/platform/website";

export interface WizardText {
  step: string;
  s1: string;
  s1now: string;
  s1own: string;
  s2tag: string;
  s2: string;
  s2body: string;
  parts: Record<WebsitePart, { t: string; b: string }>;
  s3: string;
  s3body: string;
  looks: Record<WebsiteLook, string>;
  s4: string;
  s4body: string;
  summary: string;
  back: string;
  next: string;
  send: string;
  preview: string;
  previewNote: string;
  navServices: string;
  navProjects: string;
  navCareers: string;
  quote: string;
}

const LOOK: Record<WebsiteLook, { bg: string; fg: string; pill: string; pillFg: string }> = {
  navy: { bg: "#161834", fg: "#FFFFFF", pill: "#91F2CF", pillFg: "#1E2147" },
  light: { bg: "#FFFFFF", fg: "#1E2147", pill: "#1E2147", pillFg: "#FFFFFF" },
  mint: { bg: "#91F2CF", fg: "#1E2147", pill: "#1E2147", pillFg: "#FFFFFF" },
};
const TOTAL = 4;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ""));

export function WebsiteWizard({ t, company, line, address, photo, sendHref, children }: { t: WizardText; company: string; line: string; address: string; photo: string; sendHref: string; children: React.ReactNode }) {
  const [step, setStep] = useState(1);
  const [off, setOff] = useState<readonly WebsitePart[]>(WEBSITE_PARTS_OFF);
  const [look, setLook] = useState<WebsiteLook>("navy");
  const on = (p: WebsitePart) => !off.includes(p);
  const toggle = (p: WebsitePart) => setOff((a) => (a.includes(p) ? a.filter((x) => x !== p) : [...a, p]));
  const l = LOOK[look];
  const chosen = WEBSITE_PARTS.filter(on).map((p) => t.parts[p].t).join(", ");
  const head = (n: number, title: string) => (
    <button type="button" className={`pf-wstep${step === n ? " on" : step > n ? " done" : ""}`} onClick={() => setStep(n)} aria-current={step === n ? "step" : undefined}>
      <span className="o" aria-hidden>{step > n ? "✓" : n}</span>
      <strong>{title}</strong>
    </button>
  );

  return (
    <div className="pf-cols" style={{ alignItems: "flex-start" }}>
      <div className="pf-main" style={{ flex: "999 1 520px", gap: 12 }}>
        <div className="pf-row">
          <strong>{fill(t.step, { step, total: TOTAL })}</strong>
          <div className="pf-progress pf-grow"><i style={{ width: `${(100 * step) / TOTAL}%` }} /></div>
        </div>

        {head(1, t.s1)}
        {step === 1 && (
          <div className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 24, gap: 10 }}>
            <span>{t.s1now} <strong>{address}</strong></span>
            <span className="pf-mu">{t.s1own}</span>
          </div>
        )}

        {head(2, t.s2)}
        {step === 2 && (
          <div className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 24, gap: 10 }}>
            <div className="pf-mo">{t.s2tag}</div>
            <span className="pf-mu">{t.s2body}</span>
            {WEBSITE_PARTS.map((p) => (
              <label key={p} className="pf-wpart" style={{ background: on(p) ? "#fff" : "var(--pf-ground)" }}>
                <span className="pf-grow"><strong>{t.parts[p].t}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{t.parts[p].b}</span></span>
                <input type="checkbox" checked={on(p)} onChange={() => toggle(p)} aria-label={t.parts[p].t} />
              </label>
            ))}
          </div>
        )}

        {head(3, t.s3)}
        {step === 3 && (
          <div className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 24, gap: 12 }}>
            <span className="pf-mu">{t.s3body}</span>
            <div className="pf-wrap">
              {WEBSITE_LOOKS.map((k) => (
                <button key={k} type="button" className="pf-chip" aria-pressed={look === k} onClick={() => setLook(k)}>
                  <i aria-hidden style={{ display: "inline-block", width: 20, height: 20, marginRight: 8, borderRadius: 6, background: LOOK[k].bg, border: "1px solid var(--pf-field)" }} />
                  {t.looks[k]}
                </button>
              ))}
            </div>
          </div>
        )}

        {head(4, t.s4)}
        {step === 4 && (
          <div className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 24, gap: 12 }}>
            <strong>{fill(t.summary, { parts: chosen, look: t.looks[look] })}</strong>
            <span className="pf-mu">{t.s4body}</span>
          </div>
        )}

        <div className="pf-wrap">
          {step > 1 && <button type="button" className="pf-btn out" onClick={() => setStep(step - 1)}>{t.back}</button>}
          {step < TOTAL ? (
            <button type="button" className="pf-btn" style={{ flex: "1 1 200px", minHeight: 52, fontSize: 16 }} onClick={() => setStep(step + 1)}>{t.next}</button>
          ) : (
            <a href={sendHref} className="pf-btn" style={{ flex: "1 1 200px", minHeight: 52, fontSize: 16 }}>{t.send}</a>
          )}
        </div>
      </div>

      <aside className="pf-rail" style={{ flex: "1 1 400px", maxWidth: 520, gap: 14 }}>
        <div className="pf-row" style={{ justifyContent: "space-between" }}>
          <strong className="pf-h md" style={{ fontSize: 17 }}>{t.preview}</strong>
          <span className="pf-tag amber">{t.previewNote}</span>
        </div>
        <div className="pf-mockb" style={{ transform: "rotate(0.8deg)" }}>
          <div className="bar dark"><i /><i /><span>{address}</span></div>
          <div style={{ background: l.bg, color: l.fg }}>
            <div className="pf-row" style={{ padding: "10px 14px", fontSize: 13, fontWeight: 700 }}>
              <span className="pf-grow" style={{ fontFamily: "var(--pf-fp)" }}>{company}</span>
              {on("about") && <span style={{ opacity: 0.7 }}>{t.navServices}</span>}
              {on("projects") && <span style={{ opacity: 0.7 }}>{t.navProjects}</span>}
              {on("careers") && <span style={{ opacity: 0.7 }}>{t.navCareers}</span>}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative sketch */}
            <img src={photo} alt="" style={{ display: "block", width: "100%", height: 170, objectFit: "cover" }} />
            <div className="pf-stack" style={{ padding: 16, gap: 10 }}>
              <strong style={{ fontFamily: "var(--pf-fp)", fontSize: 22, lineHeight: 1.15 }}>{line}</strong>
              {on("quote") && <span style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 999, background: l.pill, color: l.pillFg, fontWeight: 700, fontSize: 14 }}>{t.quote}</span>}
            </div>
          </div>
        </div>
        {children}
      </aside>
    </div>
  );
}
