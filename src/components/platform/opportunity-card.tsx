import type { ReactNode } from "react";
import Link from "@/i18n/link";
import type { RfpListItem } from "@/lib/data/types";
import { daysUntil } from "@/lib/data/fomo";
import { deadlineTone } from "@/lib/platform/deadline";
import { publicTenderSource } from "@/lib/tenders/sources";
import { getLang, getT } from "@/i18n/server";
import { fmt } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import { DeadlineTile } from "./deadline-tile";

/**
 * One tender, always in the same order: deadline, title, trade and place,
 * where it came from, one action. No value unless the buyer states it.
 * `action` replaces the default "View" pill (the save button, once signed in).
 * `reasons` goes under the tags (the dashboard's "why it matches" chips).
 */
export function OpportunityCard({ item, action, reasons }: { item: RfpListItem; action?: ReactNode; reasons?: ReactNode }) {
  const t = getT("platform").card;
  const sources = getT("board").detail.sources;
  const lang = getLang();
  const days = daysUntil(item.deadline);
  const tone = deadlineTone(days);
  const left = days === null ? t.noDate : days <= 0 ? t.today : days === 1 ? t.tomorrow : fmt(t.daysLeft, { n: days });
  const place = regionName(item.city ? `${item.city}${item.province ? `, ${item.province}` : ""}` : (item.regionName ?? item.province ?? ""), lang);
  const trade = item.categories[0] ? tradeName(item.categories[0], lang) : null;
  const src = item.sourceType === "public_source" ? publicTenderSource(item.slug) : null;
  const portal = src ? (sources[src.key]?.portal ?? src.portal).replace(/^(the|le|la|les|el|los|las) /i, "") : null;
  // The card opens the live tender page.
  const href = `/rfps/${item.slug}`;
  return (
    <article className="pf-opp">
      <DeadlineTile deadline={item.deadline} />
      <div className="pf-opp-main">
        <Link href={href} className="pf-opp-title">{item.title}</Link>
        <span className="pf-opp-meta">
          {[trade, place].filter(Boolean).join(" - ")}
          {(trade || place) && " - "}
          <strong className={tone}>{left}</strong>
        </span>
        <div className="pf-tags">
          {src ? <span className="pf-tag line">{t.publicTender}</span> : <span className="pf-tag navy">{t.direct}</span>}
          {portal && <span className="pf-tag">{fmt(t.source, { portal })}</span>}
          {item.isDemo && <span className="pf-tag amber">{t.demo}</span>}
        </div>
        {reasons}
      </div>
      <div className="pf-opp-act">{action ?? <Link href={href} className="pf-btn out sm">{t.view}</Link>}</div>
    </article>
  );
}
