"use client";

import { useState, type CSSProperties, type ReactNode } from "react";

/** A demo button that flips between two labels in the browser. Nothing is sent or stored. */
export function DemoToggle({ off, on, className = "pf-btn sm", onClassName = "pf-btn sm out", style, start = false }: { off: string; on: string; className?: string; onClassName?: string; style?: CSSProperties; start?: boolean }) {
  const [v, setV] = useState(start);
  return (
    <button type="button" className={v ? onClassName : className} style={style} aria-pressed={v} onClick={() => setV(!v)}>
      {v ? on : off}
    </button>
  );
}

/** A demo icon button (like, save) that only fills in. */
export function DemoIcon({ label, children }: { label: string; children: ReactNode }) {
  const [v, setV] = useState(false);
  return (
    <button type="button" className="fd-ic" aria-label={label} aria-pressed={v} onClick={() => setV(!v)}>
      {children}
    </button>
  );
}

/** One chip row where a single chip is selected. Filters nothing: the demo has one data set. */
export function DemoChips({ items, label }: { items: string[]; label: string }) {
  const [sel, setSel] = useState(0);
  return (
    <div className="fd-nav" role="group" aria-label={label}>
      {items.map((c, i) => (
        <button key={c} type="button" className="fd-chip" aria-pressed={sel === i} onClick={() => setSel(i)}>{c}</button>
      ))}
    </div>
  );
}

export function DemoSwitch({ label, start }: { label: string; start: boolean }) {
  const [v, setV] = useState(start);
  return (
    <button type="button" role="switch" className="fd-sw" aria-checked={v} aria-label={label} onClick={() => setV(!v)}>
      <i />
    </button>
  );
}

/** Before / after: one photo, greyscale on the left of a line the viewer drags. */
export function BeforeAfter({ src, alt, before, after, label }: { src: string; alt: string; before: string; after: string; label: string }) {
  const [pos, setPos] = useState(50);
  return (
    <div className="fd-ba">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="bw" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
      <i className="ln" style={{ left: `${pos}%` }} />
      <span className="pf-tag navy" style={{ position: "absolute", top: 10, left: 10 }}>{before}</span>
      <span className="pf-tag green" style={{ position: "absolute", top: 10, right: 10 }}>{after}</span>
      <input type="range" min={0} max={100} value={pos} aria-label={label} onChange={(e) => setPos(Number(e.target.value))} />
    </div>
  );
}
