"use client";

import { useState, type ReactNode } from "react";
import type { StoredAnswer, Clarification } from "@/lib/project-intel/ask/engine";
import type getDictionaryType from "@/i18n/messages/projectIntel";

type AskT = (typeof getDictionaryType)["en"]["ask"];

export interface PreviousAnswer {
  id: string;
  question: string;
  status: string;
  createdAt: string;
  projectVersion: number;
  stale: boolean;
  units: number;
  answer: StoredAnswer | null;
}

interface Shown {
  id: string;
  question: string;
  status: string;
  answer: StoredAnswer | null;
  units: number;
  cached: boolean;
  intent?: string;
  assumptions?: { label: string; value: string; source: string }[];
  stale?: boolean;
  version?: number;
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export function AskBox(props: {
  slug: string;
  t: AskT;
  access: "signin" | "upgrade" | "ok";
  signIn: ReactNode;
  upgrade: ReactNode;
  allowance: { limit: number; remaining: number } | null;
  tradeOptions: { value: string; label: string }[];
  profileTrades: string[];
  previous: PreviousAnswer[];
}) {
  const { t } = props;
  const [question, setQuestion] = useState("");
  const [trade, setTrade] = useState<string>("");
  const [role, setRole] = useState<"" | "prime" | "sub">("");
  const [deep, setDeep] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clarify, setClarify] = useState<Clarification | null>(null);
  const [allowance, setAllowance] = useState(props.allowance);
  const [shown, setShown] = useState<Shown | null>(null);

  if (props.access === "signin") return <div className="pi-ask"><p>{t.intro}</p><p style={{ marginTop: 10 }}>{props.signIn}</p></div>;
  if (props.access === "upgrade") return <div className="pi-ask"><p>{t.intro}</p><p style={{ marginTop: 10 }}>{t.upgrade}</p><div style={{ marginTop: 10 }}>{props.upgrade}</div></div>;

  async function send(q: string, overrideTrade?: string) {
    const text = q.trim();
    if (text.length < 3 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const tradeToUse = overrideTrade ?? trade;
      const res = await fetch("/api/project-intel/ask", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          slug: props.slug,
          question: text,
          depth: deep ? "deep" : "standard",
          override: { ...(tradeToUse ? { trades: [tradeToUse] } : {}), ...(role ? { role } : {}) },
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 429 && data.error === "limit_reached") {
        setAllowance({ limit: data.allowance.limit, remaining: data.allowance.remaining });
        setError(t.limit);
        return;
      }
      if (!res.ok) {
        setError(res.status === 402 ? t.upgrade : res.status === 401 ? t.signIn : t.error);
        return;
      }
      if (data.status === "needs_clarification") {
        setClarify(data.clarification);
        setShown(null);
        return;
      }
      setClarify(null);
      setAllowance({ limit: data.allowance.limit, remaining: data.allowance.remaining });
      setShown({ id: data.answerId, question: text, status: data.status, answer: data.answer, units: data.units, cached: data.cached, intent: data.interpretation?.intent, assumptions: data.assumptions });
    } catch {
      setError(t.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pi-ask" data-ask="box">
      <p>{t.intro}</p>
      <form
        style={{ marginTop: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          void send(question);
        }}
      >
        <textarea value={question} onChange={(e) => setQuestion(e.target.value)} placeholder={t.placeholder} maxLength={500} aria-label={t.placeholder} />
        <div className="sugg">
          {t.suggestions.map((s) => (
            <button key={s} type="button" onClick={() => { setQuestion(s); void send(s); }} disabled={busy}>{s}</button>
          ))}
        </div>
        <div className="row">
          <label>
            {t.trades}{" "}
            <select value={trade} onChange={(e) => setTrade(e.target.value)}>
              <option value="">{props.profileTrades.length ? props.profileTrades.join(", ") : "–"}</option>
              {props.tradeOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          <label>
            {t.role.label}{" "}
            <select value={role} onChange={(e) => setRole(e.target.value as "" | "prime" | "sub")}>
              <option value="">{t.role.any}</option>
              <option value="prime">{t.role.prime}</option>
              <option value="sub">{t.role.sub}</option>
            </select>
          </label>
          <label><input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> {t.deep}</label>
        </div>
        <div className="row">
          <button type="submit" className="btn mint" disabled={busy || question.trim().length < 3}>{busy ? "…" : t.button}</button>
          {allowance && <span className="units">{fill(t.remaining, { n: allowance.remaining, limit: allowance.limit })}</span>}
        </div>
      </form>
      {error && <p className="pi-err" role="alert">{error}</p>}
      {clarify && (
        <div className="pi-ans" data-ask="clarify">
          <h4>{t.clarify}</h4>
          <div className="sugg">
            {clarify.options.map((o) => (
              <button key={o.value} type="button" onClick={() => { setTrade(o.value); void send(question, o.value); }}>{o.label}</button>
            ))}
          </div>
        </div>
      )}
      {shown && <Answer t={t} shown={shown} />}
      {props.previous.length > 0 && (
        <details style={{ marginTop: 16 }}>
          <summary>{t.previous} ({props.previous.length})</summary>
          {props.previous.map((p) => (
            <Answer key={p.id} t={t} shown={{ id: p.id, question: p.question, status: p.status, answer: p.answer, units: p.units, cached: false, stale: p.stale, version: p.projectVersion }} />
          ))}
        </details>
      )}
    </div>
  );
}

function Answer({ t, shown }: { t: AskT; shown: Shown }) {
  const [sent, setSent] = useState<string | null>(null);
  const a = shown.answer;
  const b = a?.body;
  const statusNote =
    shown.status === "failed" ? t.failed
    : shown.status === "insufficient" ? t.insufficient
    : shown.status === "limited" ? t.limited
    : shown.cached ? t.cached
    : shown.units > 0 ? fill(t.charged, { n: shown.units }) : t.notCharged;

  async function rate(label: string) {
    setSent(label);
    await fetch("/api/project-intel/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answerId: shown.id, label }) }).catch(() => null);
  }

  return (
    <div className="pi-ans" data-answer={shown.id} data-status={shown.status}>
      <p style={{ fontStyle: "italic" }}>“{shown.question}”{shown.intent ? <span className="q">{t.interpretedAs}: {shown.intent.replace(/_/g, " ")}</span> : null}</p>
      {shown.stale && shown.version != null && <p className="status">{fill(t.stale, { v: shown.version })}</p>}
      {b ? (
        <>
          <h4>{t.direct}</h4>
          {b.verdict && <span className="verdict" data-v={b.verdict}>{t.verdict[b.verdict]}</span>}
          <p className="direct">{b.direct}</p>
          <h4>{t.implication}</h4>
          <p>{b.implication}</p>
          {a!.evidence.length > 0 && (
            <>
              <h4>{t.evidence}</h4>
              <ul>
                {a!.evidence.map((e) => (
                  <li key={e.key} data-evidence={e.key}>
                    {e.note} <span className="q">{e.label}{e.url ? <> · <a href={e.url} rel="nofollow noopener" target="_blank">source</a></> : null}</span>
                    {e.quote && <span className="q">“{e.quote}”</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {b.calculations.length > 0 && (
            <>
              <h4>{t.calculations}</h4>
              <table><tbody>{b.calculations.map((c) => <tr key={c.label}><td>{c.label}</td><td>{c.result}<span className="q">{c.inputs}</span></td></tr>)}</tbody></table>
            </>
          )}
          {b.uncertainty.length > 0 && (
            <>
              <h4>{t.uncertainty}</h4>
              <ul>{b.uncertainty.map((u) => <li key={u}>{u}</li>)}</ul>
            </>
          )}
          <h4>{t.next}</h4>
          <p>{b.next}</p>
          {shown.assumptions && (
            <>
              <h4>{t.assumptions}</h4>
              <ul>{shown.assumptions.map((x) => <li key={x.label}>{x.label}: <strong>{x.value}</strong> <span className="q">{x.source}</span></li>)}</ul>
            </>
          )}
          <p className="status">{a!.basis}</p>
        </>
      ) : null}
      <p className="status">{statusNote}</p>
      {b && (
        <div className="fb">
          <span>{sent ? t.thanks : t.feedback.prompt}</span>
          {(["useful", "helped_decide", "too_generic", "incorrect", "outdated", "missing_evidence"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={sent === l} onClick={() => void rate(l)} disabled={!!sent}>{t.feedback[l]}</button>
          ))}
        </div>
      )}
    </div>
  );
}
