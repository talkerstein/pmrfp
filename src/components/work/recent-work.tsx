import "./work.css";
import type { VendorListItem } from "@/lib/data/types";
import { listWork, spreadAcrossCompanies, workPath } from "@/lib/portfolio-imports/store";
import { IMPORTED_PORTFOLIOS } from "@/data/portfolio-imports";
import { getLang, getT } from "@/i18n/server";
import { localizePath } from "@/i18n/config";
import { fmt, plural } from "@/i18n/format";
import { WorkCard, workCardData } from "./work-card";

/**
 * "Recently added work" on the home page: real entries from listed companies,
 * one company at a time so no single business fills the strip. Renders
 * nothing when there is no imported work or the directory cannot be read.
 */
export function RecentWork({ vendors, limit = 4 }: { /** The live directory, read by the page. Empty when it can't be read. */ vendors: Pick<VendorListItem, "slug" | "name">[]; limit?: number }) {
  if (!IMPORTED_PORTFOLIOS.length) return null;
  const t = getT("work");
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  const names = new Map(vendors.map((v) => [v.slug, v.name]));
  const items = spreadAcrossCompanies(listWork(names.keys()), limit);
  if (items.length < 2) return null;
  return (
    <section className="pw-home" aria-labelledby="pw-home-h">
      <div className="hd">
        <div>
          <div className="ey">{t.home.eyebrow}</div>
          <h2 id="pw-home-h">{t.home.head}</h2>
          <p>{t.home.sub}</p>
        </div>
        <a className="al" href={L("/directory?photos=1")}>{t.home.all} →</a>
      </div>
      <ul className="pw-grid">
        {items.map((w) => (
          <li key={w.orgSlug + w.entry.slug}>
            <WorkCard c={workCardData(w.entry, {
              href: L(workPath(w.orgSlug, w.entry.slug)),
              kind: t.kind[w.entry.kind],
              count: w.entry.images.length > 1 ? plural(w.entry.images.length, t.photos) : null,
              by: fmt(t.home.by, { name: names.get(w.orgSlug) ?? "" }),
            })} />
          </li>
        ))}
      </ul>
    </section>
  );
}
