"use client";

/**
 * Small interactive pieces for the money-flow pages: the Stripe billing
 * portal button, the "before you go" cancel panel, and the supply quote
 * builder. None of them stores anything; the portal button calls the same
 * endpoint the dashboard's billing button does.
 */
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useLang, useT } from "@/i18n/provider";

/** Opens Stripe's billing portal (card, receipts, cancel), exactly as the dashboard button does. */
export function PortalButton({ className = "pf-btn mint", children }: { className?: string; children: ReactNode }) {
  const msgs = useT("dashClient").billing;
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  async function open() {
    setBusy(true);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST", body: JSON.stringify({ lang }) });
      const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (json.url) {
        window.location.href = json.url;
        return;
      }
      toast.error(json.error ?? msgs.unavailable);
    } catch {
      toast.error(msgs.failed);
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" className={className} disabled={busy} onClick={open}>{children}</button>;
}

export interface CancelReason {
  r: string;
  t: string;
  b: string;
  cta: string;
  href: string;
}

/** "Before you go": each reason offers something that exists today; "Cancel anyway" opens the Stripe portal. */
export function CancelPanel({ link, title, reasons, cancel, note }: { link: string; title: string; reasons: CancelReason[]; cancel: string; note: string }) {
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState(0);
  if (!open) {
    return <button type="button" className="pf-textbtn" style={{ color: "var(--pf-red)", alignSelf: "flex-start" }} onClick={() => setOpen(true)}>{link}</button>;
  }
  const offer = reasons[pick];
  return (
    <section className="pf-card strong pf-stack" style={{ borderWidth: 2, borderRadius: 24, padding: 24, gap: 12 }}>
      <h2 className="pf-h" style={{ fontSize: 24 }}>{title}</h2>
      <div className="pf-wrap" style={{ gap: 8 }}>
        {reasons.map((x, i) => (
          <button key={x.r} type="button" className="pf-chip" aria-pressed={pick === i} onClick={() => setPick(i)}>{x.r}</button>
        ))}
      </div>
      <div className="pf-tip" style={{ color: "var(--pf-green-ink)", fontSize: 15, borderRadius: 16 }}><strong>{offer.t}</strong> {offer.b}</div>
      <div className="pf-wrap">
        <a href={offer.href} className="pf-btn" style={{ minHeight: 52 }}>{offer.cta}</a>
        <PortalButton className="pf-btn out danger">{cancel}</PortalButton>
      </div>
      <span className="pf-mu" style={{ fontSize: 14 }}>{note}</span>
    </section>
  );
}

export interface QuoteText {
  item: string;
  qty: string;
  unit: string;
  line: string;
  itemPlaceholder: string;
  add: string;
  remove: string;
  total: string;
  delivery: string;
  deliveryPh: string;
  until: string;
  untilPh: string;
  terms: string;
  termsPh: string;
  print: string;
  previewTitle: string;
  itemsOne: string;
  itemsOther: string;
}

interface Line {
  id: number;
  item: string;
  qty: string;
  price: string;
}

const num = (s: string) => {
  const n = Number(s.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) ? n : 0;
};
/** Line total in cents, so sums never drift. */
export const lineCents = (qty: string, price: string) => Math.round(num(qty) * num(price) * 100);

/** A quote the supplier builds and prints. Totals are computed in the browser; nothing is sent or saved. */
export function QuoteBuilder({ t, company, job, locale, children }: { t: QuoteText; company: string; job: string | null; locale: string; children: ReactNode }) {
  const [lines, setLines] = useState<Line[]>([{ id: 1, item: "", qty: "1", price: "" }]);
  const [next, setNext] = useState(2);
  const [terms, setTerms] = useState({ delivery: "", until: "", pay: "" });
  const money = (cents: number) => new Intl.NumberFormat(locale, { style: "currency", currency: "CAD", currencyDisplay: "narrowSymbol" }).format(cents / 100);
  const set = (id: number, patch: Partial<Line>) => setLines((a) => a.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const total = lines.reduce((s, l) => s + lineCents(l.qty, l.price), 0);
  const filled = lines.filter((l) => l.item.trim() !== "").length;

  return (
    <div className="pf-cols" style={{ alignItems: "flex-start" }}>
      <div className="pf-main" style={{ flex: "999 1 560px" }}>
        <div className="pf-card" style={{ borderRadius: 20, padding: 0, overflowX: "auto" }}>
          <table className="pf-table" style={{ minWidth: 560 }}>
            <thead><tr><th>{t.item}</th><th>{t.qty}</th><th>{t.unit}</th><th style={{ textAlign: "right" }}>{t.line}</th><th /></tr></thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id}>
                  <td><input className="pf-input" value={l.item} placeholder={t.itemPlaceholder} aria-label={`${t.item} ${i + 1}`} onChange={(e) => set(l.id, { item: e.target.value })} /></td>
                  <td style={{ width: 96 }}><input className="pf-input" inputMode="decimal" value={l.qty} aria-label={`${t.qty} ${i + 1}`} onChange={(e) => set(l.id, { qty: e.target.value })} /></td>
                  <td style={{ width: 140 }}><input className="pf-input" inputMode="decimal" value={l.price} placeholder="0.00" aria-label={`${t.unit} ${i + 1}`} onChange={(e) => set(l.id, { price: e.target.value })} /></td>
                  <td style={{ textAlign: "right", fontWeight: 700 }}>{money(lineCents(l.qty, l.price))}</td>
                  <td style={{ width: 52 }}>
                    {lines.length > 1 && <button type="button" className="pf-textbtn pf-noprint" aria-label={t.remove.replace("{n}", String(i + 1))} onClick={() => setLines((a) => a.filter((x) => x.id !== l.id))}>×</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pf-wrap" style={{ justifyContent: "space-between", padding: "12px 16px 16px" }}>
            <button type="button" className="pf-btn out sm pf-noprint" style={{ borderStyle: "dashed" }} onClick={() => { setLines((a) => [...a, { id: next, item: "", qty: "1", price: "" }]); setNext(next + 1); }}>{t.add}</button>
            <div style={{ textAlign: "right" }}><span className="pf-mu">{t.total}</span><div className="pf-h" style={{ fontSize: 30 }}>{money(total)}</div></div>
          </div>
        </div>

        <div className="pf-card pf-steps" style={{ borderRadius: 20, padding: 22, gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 14 }}>
          <label className="pf-stack" style={{ gap: 6 }}><strong>{t.delivery}</strong><input className="pf-input" value={terms.delivery} placeholder={t.deliveryPh} onChange={(e) => setTerms({ ...terms, delivery: e.target.value })} /></label>
          <label className="pf-stack" style={{ gap: 6 }}><strong>{t.until}</strong><input className="pf-input" value={terms.until} placeholder={t.untilPh} onChange={(e) => setTerms({ ...terms, until: e.target.value })} /></label>
          <label className="pf-stack" style={{ gap: 6 }}><strong>{t.terms}</strong><input className="pf-input" value={terms.pay} placeholder={t.termsPh} onChange={(e) => setTerms({ ...terms, pay: e.target.value })} /></label>
        </div>

        <button type="button" className="pf-btn pf-noprint" style={{ minHeight: 56, fontSize: 17 }} onClick={() => window.print()}>{t.print}</button>
      </div>

      <aside className="pf-rail pf-noprint" style={{ flex: "1 1 320px", maxWidth: 400 }}>
        <strong className="pf-h md" style={{ fontSize: 17 }}>{t.previewTitle}</strong>
        <div className="pf-card strong pf-stack" style={{ borderRadius: 20, padding: 20, gap: 8, transform: "rotate(1.2deg)" }}>
          <strong>{company}</strong>
          {job && <span className="pf-mu" style={{ fontSize: 14 }}>{job}</span>}
          <div className="pf-h" style={{ fontSize: 30 }}>{money(total)}</div>
          <span className="pf-mu">
            {[(filled === 1 ? t.itemsOne : t.itemsOther).replace("{n}", String(filled)), terms.delivery, terms.until].filter(Boolean).join(" - ")}
          </span>
        </div>
        {children}
      </aside>
    </div>
  );
}
