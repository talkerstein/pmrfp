import type { ReactNode } from "react";
import Image from "next/image";
import Link from "@/i18n/link";
import type { RfpListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { NAV_ICON_PATH, SIGN_UP, type NavIcon } from "@/lib/platform/nav";
import { ROLE_SIGNUP } from "@/lib/platform/prefs";
import { getLang, getT } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { fmt, formatNumber } from "@/i18n/format";
import { MemberWall } from "./member-wall";
import { OpportunityCard } from "./opportunity-card";
import { compactDollars } from "@/lib/data/fomo";
import type { VisitorStat } from "@/lib/platform/visitor-stats";

const TILE_ICONS: NavIcon[] = ["compass", "mark", "cup", "bldg", "plus", "chart"];
const PREVIEW = 3;

/**
 * The home page for a signed-out visitor: what the platform is, a short real
 * preview of the board, and one action repeated, a free account. No pop-up
 * and no question: the visitor says what they are once, by the door they
 * pick at sign-up. Every number comes from live data, and a zero is left out.
 */
const FORM_ROLES = ["trade", "property_manager", "real_estate_agent", "supplier", "general_contractor"] as const;

export function VisitorHome({ countryName, open, stats, regions, sponsor, work }: { countryName: string; open: RfpListItem[]; stats: VisitorStat[]; regions: { slug: string; label: string }[]; /** One labelled sponsor tile after the doors (components/sponsors/home-sponsor). */ sponsor?: ReactNode; /** Recently added work from listed companies (components/work/recent-work). */ work?: ReactNode }) {
  const t = getT("platformGate").home;
  const f = t.form;
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  const doors = [
    { ...t.doors.trade, href: ROLE_SIGNUP.contractor, photo: PHOTOS.roof },
    { ...t.doors.pm, href: ROLE_SIGNUP.pm, photo: PHOTOS.lobby },
    { ...t.doors.re, href: ROLE_SIGNUP.realestate, photo: PHOTOS.officeTower },
  ];
  return (
    <div className="pf-stack pf-visitor" style={{ gap: 28 }}>
      <section className="pf-navy pf-vhero">
        <div className="pf-stack" style={{ flex: "1 1 420px", minWidth: 0, gap: 14 }}>
          <div className="pf-mo">{fmt(t.eyebrow, { country: countryName })}</div>
          <h1 className="pf-h" style={{ fontSize: 46, lineHeight: 1.04, letterSpacing: -1.6 }}>{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>
          <p className="pf-mu" style={{ margin: 0, fontSize: 18, maxWidth: 560 }}>{fmt(t.sub, { country: countryName })}</p>
          <a href={L("/platform/sign-in")} className="pf-onnavy">{t.signIn}</a>
        </div>
        {/* A plain GET to the sign-up page: only the side and the area travel in the link, nothing personal. */}
        <form action={L(SIGN_UP)} className="pf-vform">
          <strong className="pf-h md" style={{ fontSize: 22, color: "var(--pf-card)" }}>{f.title}</strong>
          <fieldset>
            <legend>{f.role}</legend>
            {FORM_ROLES.map((r, i) => (
              <label key={r} className="pf-vopt">
                <input type="radio" name="role" value={r} defaultChecked={i === 0} />
                <span>{f.roles[r]}</span>
              </label>
            ))}
          </fieldset>
          <label className="pf-stack" style={{ gap: 6 }}>
            <span className="pf-vlabel">{f.region}</span>
            <select name="region" className="pf-input" defaultValue="">
              <option value="">{fmt(f.all, { country: countryName })}</option>
              {regions.map((r) => <option key={r.slug} value={r.slug}>{r.label}</option>)}
            </select>
          </label>
          <button type="submit" className="pf-btn mint" style={{ minHeight: 54, fontSize: 17 }}>{f.submit}</button>
          <span style={{ fontSize: 13, color: "var(--pf-meta)" }}>{f.note}</span>
        </form>
        {stats.length > 1 && (
          <dl className="pf-vstats">
            {stats.map(({ key, n }) => (
              <div key={key}><dt>{key === "awards" ? compactDollars(n, lang) : formatNumber(n, lang)}</dt><dd>{t.stats[key]}</dd></div>
            ))}
          </dl>
        )}
      </section>

      {open.length > 0 && (
        <section className="pf-stack" style={{ gap: 12 }}>
          <div className="pf-wrap" style={{ justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
            <h2 className="pf-h md">{fmt(t.previewTitle, { country: countryName })}</h2>
            <span className="pf-mu" style={{ fontSize: 14 }}>{t.previewNote}</span>
          </div>
          {open.slice(0, PREVIEW).map((r) => <OpportunityCard key={r.slug} item={r} />)}
          <MemberWall held={open.length - Math.min(open.length, PREVIEW)} />
        </section>
      )}

      {work}

      <section className="pf-stack" style={{ gap: 16 }}>
        <div className="pf-mo">{t.insideEyebrow}</div>
        <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}>{t.insideTitle}</h2>
        <div className="pf-vtiles">
          {t.tiles.map((tile, i) => (
            <article key={tile.t} className="pf-card pf-stack" style={{ gap: 8, padding: 20, borderRadius: 18 }}>
              <span className="pf-vicon" aria-hidden>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={NAV_ICON_PATH[TILE_ICONS[i] ?? "compass"]} /></svg>
              </span>
              <strong className="pf-h md" style={{ fontSize: 18 }}>{tile.t}</strong>
              <span className="pf-mu">{tile.b}</span>
            </article>
          ))}
        </div>
      </section>

      <section className="pf-stack" style={{ gap: 14 }}>
        <h2 className="pf-h" style={{ fontSize: 32, letterSpacing: -1 }}>{t.doorsTitle}</h2>
        <p className="pf-mu" style={{ margin: 0 }}>{t.doorsNote}</p>
        <div className="pf-vdoors">
          {doors.map((d) => (
            <a key={d.href} href={L(d.href)} className="pf-card pf-vdoor">
              <Image src={d.photo.src} alt="" width={360} height={150} />
              <strong className="pf-h md" style={{ fontSize: 20 }}>{d.t}</strong>
              <span className="pf-mu">{d.b}</span>
              <span className="pf-btn sm" style={{ alignSelf: "flex-start" }}>{d.cta}</span>
            </a>
          ))}
          {sponsor}
        </div>
      </section>

      <section className="pf-navy pf-wrap" style={{ borderRadius: 24, padding: 32, gap: 20, alignItems: "center" }}>
        <h2 className="pf-h" style={{ flex: "1 1 360px", fontSize: 30, lineHeight: 1.12, letterSpacing: -1 }}>{t.finalTitle}</h2>
        <div className="pf-stack" style={{ gap: 8, alignItems: "flex-start" }}>
          <a href={L(SIGN_UP)} className="pf-btn mint" style={{ minHeight: 54, fontSize: 17, padding: "0 26px" }}>{t.cta}</a>
          <Link href="/pricing" className="pf-onnavy">{t.proLink}</Link>
        </div>
      </section>
    </div>
  );
}
