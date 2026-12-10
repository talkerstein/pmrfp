"use client";

import { useMemo, useState } from "react";
import { WorkCard, type WorkCardData } from "./work-card";

/** A company's imported entries with a filter by service (shown when there are at least two services). */
export function WorkGrid({ cards, allLabel }: { cards: WorkCardData[]; allLabel: string }) {
  const services = useMemo(() => [...new Set(cards.map((c) => c.service))], [cards]);
  const [service, setService] = useState<string | null>(null);
  const shown = service ? cards.filter((c) => c.service === service) : cards;
  return (
    <>
      {services.length > 1 && (
        <div className="pw-chips" role="group">
          <button type="button" className="pw-chip" aria-pressed={service === null} onClick={() => setService(null)}>{allLabel}</button>
          {services.map((s) => (
            <button key={s} type="button" className="pw-chip" aria-pressed={service === s} onClick={() => setService(s)}>{s}</button>
          ))}
        </div>
      )}
      <ul className="pw-grid">
        {shown.map((c) => <li key={c.href}><WorkCard c={c} /></li>)}
      </ul>
    </>
  );
}
