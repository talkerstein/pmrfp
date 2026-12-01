import { SIGN_UP } from "@/lib/platform/nav";
import { getLang, getT } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { formatNumber, plural } from "@/i18n/format";

/**
 * Where a signed-out visitor's preview of a list ends. Behind it are blank
 * placeholder rows (no real data is sent to the page) and one push to a free
 * account. Renders nothing when no rows were held back.
 */
export function MemberWall({ held, join = SIGN_UP }: { held: number; join?: string }) {
  if (held <= 0) return null;
  const t = getT("platformGate").wall;
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  return (
    <section className="pf-wall">
      <div className="pf-wall-ghost" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className="pf-card pf-row"><i className="sq" /><span><i className="ln w1" /><i className="ln w2" /></span></div>
        ))}
      </div>
      <div className="pf-navy pf-wall-card">
        <div className="pf-stack" style={{ flex: "1 1 320px", gap: 8, minWidth: 0 }}>
          <span className="pf-lock" aria-hidden>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 11h12v9H6v-9zM8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></svg>
          </span>
          <h2 className="pf-h" style={{ fontSize: 24, lineHeight: 1.15 }}>{plural(held, { one: t.titleOne, other: t.titleOther }, { n: formatNumber(held, lang) })}</h2>
          <p className="pf-mu" style={{ margin: 0 }}>{t.body}</p>
          <ul className="pf-wall-list"><li>{t.b1}</li><li>{t.b2}</li><li>{t.b3}</li></ul>
        </div>
        <div className="pf-stack" style={{ gap: 8, alignItems: "flex-start" }}>
          <a href={L(join)} className="pf-btn mint" style={{ minHeight: 52, fontSize: 16 }}>{t.cta}</a>
          <a href={L("/platform/sign-in")} className="pf-onnavy">{t.signIn}</a>
          <span className="pf-mu" style={{ fontSize: 13 }}>{t.note}</span>
        </div>
      </div>
    </section>
  );
}
