import "./global-footer.css";
import type { Messages } from "@/i18n/dictionaries";
import { localizePath, type Locale } from "@/i18n/config";
import { tradeName } from "@/i18n/terms";
import { FOOTER_COLUMNS, FOOTER_TRADES } from "@/lib/site-footer-links";
import { SITE } from "@/lib/site";
import { FooterLang, FooterMarket } from "./footer-controls";

/**
 * The site footer: every section of the marketplace as plain links in the page
 * HTML, the free weekly email, country and language, contact and the legal
 * line. No hooks here, so a server page renders it without shipping it, and
 * the v3 chrome (a client file) uses the same one.
 */
export function GlobalFooter({ t, lang }: { t: Messages["homeV3"]["footer"]; lang: Locale }) {
  const L = (p: string) => localizePath(p, lang);
  const trades = (
    <div key="trades" className="gfoot-col">
      <h2>{t.tradesTitle}</h2>
      <ul>
        {FOOTER_TRADES.map((x) => <li key={x.slug}><a href={L(`/trades/${x.slug}`)}>{tradeName(x.name, lang)}</a></li>)}
        <li><a href={L("/trades")}>{t.allTrades}</a></li>
        <li><a href={L("/regions")}>{t.byRegion}</a></li>
      </ul>
    </div>
  );
  const cols = FOOTER_COLUMNS.map((c) => (
    <div key={c.title} className="gfoot-col">
      <h2>{t[c.title]}</h2>
      <ul>
        {c.links.map((l) => <li key={l.label}><a href={L(l.href)}>{t[l.label]}</a></li>)}
      </ul>
    </div>
  ));
  // Company closes the list, after the trades.
  cols.splice(cols.length - 1, 0, trades);
  return (
    <footer className="gfoot">
      <div className="gfoot-in">
        <div className="gfoot-top">
          <div className="gfoot-brand">
            <a href={L("/")} className="gfoot-logo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/mark-white.svg" alt="" width={32} height={32} loading="lazy" decoding="async" />
              <span>pmrfp.com</span>
            </a>
            <p className="gfoot-tag">{t.tagline}</p>
            <p>{t.blurb}</p>
          </div>
          <div className="gfoot-mail">
            <h2>{t.inboxTitle}</h2>
            <p>{t.inboxBody}</p>
            <a href={L("/weekly-email")} className="gfoot-btn">{t.inboxCta}</a>
          </div>
        </div>
        <nav aria-label={t.footerNav} className="gfoot-grid">{cols}</nav>
        <div className="gfoot-sets">
          <FooterMarket label={t.country} canada={t.canada} us={t.us} />
          <FooterLang />
        </div>
        <div className="gfoot-legal">
          <p>{t.legal}</p>
          <p className="gfoot-contact">
            <span>© {new Date().getFullYear()} {SITE.name}. {t.rights}</span>
            <span>{t.address}</span>
            <a href={`mailto:${SITE.email}`}>{SITE.email}</a>
          </p>
        </div>
      </div>
    </footer>
  );
}
