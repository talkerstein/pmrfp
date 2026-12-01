"use client";

import { useState } from "react";

/**
 * The "when this, do that" builder from the design, as a demo: three chip
 * rows and a preview line built from what is picked. Nothing is saved.
 */
export function RuleBuilder({ groups, preview }: { groups: { label: string; items: string[]; start: number }[]; preview: string }) {
  const [sel, setSel] = useState(() => groups.map((g) => g.start));
  return (
    <>
      {groups.map((g, gi) => (
        <div key={g.label} className="pf-stack" style={{ gap: 6 }}>
          <strong style={{ fontSize: 13 }}>{g.label}</strong>
          <div className="fd-nav" role="group" aria-label={g.label}>
            {g.items.map((c, i) => (
              <button key={c} type="button" className="fd-chip" aria-pressed={sel[gi] === i} onClick={() => setSel((cur) => cur.map((x, j) => (j === gi ? i : x)))}>{c}</button>
            ))}
          </div>
        </div>
      ))}
      <div className="fd-navy" aria-live="polite">
        <span className="pf-mo" style={{ color: "var(--pf-mint)", fontSize: 11 }}>{preview}</span>
        {groups.map((g, gi) => (
          <span key={g.label}><span className="fd-mu">{g.label}:</span> <strong>{g.items[sel[gi]]}</strong></span>
        ))}
      </div>
    </>
  );
}
