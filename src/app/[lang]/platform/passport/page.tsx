import type { Metadata } from "next";
import Link from "@/i18n/link";
import { CopyLink } from "@/components/platform/bets-widgets";
import { getSession } from "@/lib/access/access";
import { listOrgProjects } from "@/lib/data/projects";
import { SITE } from "@/lib/site";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/**
 * Canvas board "Contractor Passport" (proposed). There is no document store
 * yet, so this reads what the company profile already holds: insurance and
 * workers' compensation status (self-reported) and finished projects. Items
 * PMRFP does not collect are shown as "not collected yet", never as current.
 * The link is the company's existing public profile.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.passport.metaTitle };
}

type RowKey = "registration" | "insurance" | "wsib" | "licences" | "safety" | "references" | "projects";
type RowState = "onFile" | "missing" | "soon";
const ORDER: RowKey[] = ["registration", "insurance", "wsib", "licences", "safety", "references", "projects"];

export default async function PlatformPassportPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("platformBets").passport;
  const session = await getSession().catch(() => null);
  const org = session?.organization ?? null;
  const projects = org ? (await listOrgProjects(org.id, 50).catch(() => [])).length : 0;

  const state: Record<RowKey, RowState> = {
    registration: "soon",
    insurance: org?.insurance_status ? "onFile" : "missing",
    wsib: org?.wsib_status ? "onFile" : "missing",
    licences: "soon",
    safety: "soon",
    references: "soon",
    projects: projects > 0 ? "onFile" : "missing",
  };
  // The stored status values are internal keys, so the row keeps its plain description.
  const detail: Partial<Record<RowKey, string>> = {
    projects: fmt(t.rows.projects.d, { n: projects }),
  };
  const href: Partial<Record<RowKey, string>> = { insurance: "/dashboard/company", wsib: "/dashboard/company", projects: "/dashboard/projects" };
  const onFile = ORDER.filter((k) => state[k] === "onFile").length;
  const url = org ? `${SITE.url}${localizePath(`/directory/${org.slug}`, lang)}` : null;

  return (
    <div className="pf-stack" style={{ gap: 0 }}>
      <section className="pf-hero pf-wrap" style={{ borderRadius: 24, gap: 32, alignItems: "center", padding: "32px 24px 64px" }}>
        <div className="pf-stack" style={{ flex: "1 1 520px", gap: 14 }}>
          <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
          <div className="pf-mo">{t.eyebrow}</div>
          <h1 className="pf-h" style={{ fontSize: 56, lineHeight: 1, letterSpacing: -2.1 }}>{t.h1a} <span style={{ color: "var(--pf-mint)" }}>{t.h1b}</span></h1>
          <div className="pf-wrap" style={{ gap: 10 }}>
            {url ? (
              <>
                <span className="pf-row" style={{ minHeight: 48, padding: "0 16px", borderRadius: 999, background: "var(--pf-card)", border: "1px solid #5D60A6", fontFamily: "var(--pf-fm)", fontSize: 13, overflowWrap: "anywhere" }}>{url.replace(/^https?:\/\//, "")}</span>
                <CopyLink url={url} label={t.copy} done={t.copied} />
                <Link href="/dashboard/company" className="pf-btn out-navy" style={{ minHeight: 48 }}>{t.edit}</Link>
              </>
            ) : session ? (
              <>
                <span className="pf-mu">{t.noCompany}</span>
                <Link href="/onboarding" className="pf-btn mint" style={{ minHeight: 48 }}>{t.addCompany}</Link>
              </>
            ) : (
              <Link href="/platform/sign-in" className="pf-btn mint" style={{ minHeight: 48 }}>{t.signIn}</Link>
            )}
          </div>
        </div>
        {org && (
          <div className="pf-mint pf-stack pf-tilt" style={{ flex: "0 1 300px", borderRadius: 24, padding: 22, gap: 6 }}>
            <span className="pf-mo" style={{ fontSize: 11, color: "inherit" }}>{fmt(t.cardTitle, { name: org.name })}</span>
            <strong className="pf-h" style={{ fontSize: 64, letterSpacing: -2.5, color: "inherit" }}>{onFile} / {ORDER.length}</strong>
            <strong>{t.onFile}</strong>
            <span className="pf-meter light"><i style={{ width: `${Math.round((onFile / ORDER.length) * 100)}%` }} /></span>
          </div>
        )}
      </section>

      <div className="pf-wrap" style={{ gap: 24, alignItems: "flex-start", margin: "-36px 0 0", padding: "0 16px" }}>
        <div className="pf-stack" style={{ flex: "999 1 560px", gap: 10 }}>
          {ORDER.map((k) => {
            const s = org ? state[k] : "soon";
            const link = org && s !== "soon" ? href[k] : undefined;
            return (
              <div key={k} className={`pf-prow${s === "missing" ? " hot" : ""}`}>
                <span className={`pf-mark${s === "missing" ? " bad" : s === "soon" ? " idle" : ""}`} aria-hidden>{s === "onFile" ? "✓" : s === "missing" ? "!" : "~"}</span>
                <span className="pf-grow">
                  <strong className="pf-h" style={{ fontSize: 17 }}>{t.rows[k].t}</strong>
                  <br />
                  <span className="pf-mu" style={{ fontSize: 14 }}>{(org && detail[k]) || t.rows[k].d}</span>
                </span>
                <span className={`pf-tag ${s === "onFile" ? "green" : s === "missing" ? "red" : "line"}`}>{t.status[s]}</span>
                {s === "onFile" && <span className="pf-mo" style={{ fontSize: 11 }}>{k === "projects" ? t.proof.profile : t.proof.self}</span>}
                {link && <Link href={link} className={`pf-btn${s === "missing" ? "" : " out"}`}>{s === "missing" ? t.add : k === "projects" ? t.view : t.update}</Link>}
              </div>
            );
          })}
          <span className="pf-mu" style={{ fontSize: 13 }}>{t.foot}</span>
        </div>
        <aside className="pf-stack" style={{ flex: "1 1 300px", maxWidth: 360, gap: 16 }}>
          {t.side.map((c) => (
            <div key={c.t} className="pf-card pf-stack" style={{ padding: 20, borderRadius: 20, gap: 6 }}>
              <strong className="pf-h" style={{ fontSize: 18 }}>{c.t}</strong>
              <span className="pf-mu">{c.b}</span>
            </div>
          ))}
          <div className="pf-mint pf-stack" style={{ padding: 20, borderRadius: 20, gap: 6 }}>
            <strong className="pf-h" style={{ fontSize: 19, lineHeight: 1.2, color: "inherit" }}>{t.rideT}</strong>
            <span>{t.rideB}</span>
          </div>
        </aside>
      </div>
    </div>
  );
}
