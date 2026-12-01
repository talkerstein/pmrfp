import { daysUntil } from "@/lib/data/fomo";
import { deadlineTone } from "@/lib/platform/deadline";
import { getLang, getT } from "@/i18n/server";
import { formatDate } from "@/i18n/format";

/**
 * The "CLOSES 7 DEC" tile that leads every tender card. Colour comes from the
 * real closing date only: red at 2 days or less, amber at 7 or less.
 */
export function DeadlineTile({ deadline }: { deadline: string | null }) {
  const t = getT("platform").card;
  const lang = getLang();
  const tone = deadlineTone(daysUntil(deadline));
  const at = deadline ? `${deadline.slice(0, 10)}T12:00:00Z` : null;
  return (
    <div className={`pf-tile ${tone}`}>
      <div className="k">{t.closes}</div>
      <div className="n">{deadline ? Number(deadline.slice(8, 10)) : "—"}</div>
      <div className="m">{at ? formatDate(at, lang, { month: "short" }).replace(".", "") : ""}</div>
    </div>
  );
}
