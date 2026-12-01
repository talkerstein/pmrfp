import type { Metadata } from "next";
import Link from "@/i18n/link";
import { platformContext } from "@/lib/platform/feed";
import { PLATFORM_HOME } from "@/lib/platform/nav";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/** Canvas board "Returning member - finish setup": what is left before the feed is matched. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformCore.setup.metaTitle };
}

export default async function PlatformFinishSetupPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("platformCore").setup;
  const roles = getT("platformCore").journey.roles;
  const { prefs, session } = await platformContext();
  const hasRole = !!prefs && prefs.role !== "exploring";
  const hasTrades = (prefs?.picks.length ?? 0) > 0;
  const hasArea = !!prefs?.region;
  const todo = [!hasRole, !hasTrades, !hasArea].filter(Boolean).length;
  const done = 4 - todo;
  // The first unfinished step is the highlighted one.
  const next = !hasRole ? "role" : !hasTrades ? "trades" : !hasArea ? "area" : null;
  const go = `${PLATFORM_HOME}?setup=${hasRole ? "tailor" : "role"}`;
  const row = (key: "role" | "trades" | "area", isDone: boolean, title: string, body?: string) =>
    isDone ? (
      <div key={key} className="pf-setrow done"><span className="o" aria-hidden>✓</span><span>{title}</span></div>
    ) : (
      <Link key={key} href={go} className={`pf-setrow${next === key ? " next" : ""}`}>
        <span className="o" aria-hidden />
        <span className="pf-grow"><strong>{title}</strong>{body && <><br /><span className="pf-mu">{body}</span></>}</span>
        {next === key && <strong>{t.startHere}</strong>}
      </Link>
    );
  return (
    <div className="pf-navy pf-setwrap">
      <section aria-label={t.label} className="pf-dialog" style={{ maxWidth: 680 }}>
        <div className="pf-mo">{t.eyebrow}</div>
        <h1 className="pf-h" style={{ fontSize: 30, lineHeight: 1.1 }}>{todo === 0 ? t.h1Done : todo === 1 ? t.h1One : t.h1Two}</h1>
        <p className="pf-mu" style={{ margin: 0 }}>{todo === 0 ? t.bodyDone : t.body}</p>
        <div className="pf-row">
          <strong>{fmt(t.of, { done, total: 4 })}</strong>
          <div className="pf-progress pf-grow"><i style={{ width: `${(100 * done) / 4}%` }} /></div>
        </div>
        <div className="pf-stack" style={{ gap: 8 }}>
          <div className="pf-setrow done"><span className="o" aria-hidden>✓</span><span>{session ? t.acct : t.acctGuest}</span></div>
          {row("role", hasRole, hasRole ? fmt(t.role, { role: roles[prefs!.role].label }) : t.roleMissing)}
          {row("trades", hasTrades, t.tradesT, t.tradesB)}
          {row("area", hasArea, t.areaT, t.areaB)}
        </div>
        <Link href={todo === 0 ? PLATFORM_HOME : go} className="pf-btn" style={{ minHeight: 52, fontSize: 16 }}>{todo === 0 ? t.ctaDone : t.cta}</Link>
        {todo > 0 && <Link href={PLATFORM_HOME} className="pf-textbtn" style={{ textAlign: "center" }}>{t.skip}</Link>}
        <div className="pf-mu" style={{ fontSize: 13, textAlign: "center" }}>{t.note}</div>
      </section>
    </div>
  );
}
