"use client";

/**
 * A search box with suggestions, in place of a wall of buttons: type a few
 * letters, pick from the short list. What is picked shows as chips above the
 * box, and a handful of common choices stay one tap away below it.
 */
import { useId, useState } from "react";
import { suggest, type PickOption } from "@/lib/platform/suggest";

export interface PickSearchText {
  /** "Popular" */
  popular: string;
  /** "No match for {q}" */
  none: string;
  /** "Remove {name}" */
  remove: string;
}

export function PickSearch({
  label,
  placeholder,
  options,
  quick,
  selected,
  onChange,
  max,
  t,
}: {
  /** Read by screen readers; the visible question is the heading above. */
  label: string;
  placeholder: string;
  options: PickOption[];
  /** Common choices shown as one-tap buttons. */
  quick: PickOption[];
  selected: string[];
  onChange: (next: string[]) => void;
  /** 1 = pick one (a new pick replaces the old one). */
  max: number;
  t: PickSearchText;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const taken = new Set(selected);
  const matches = suggest(options, query, taken);
  const typed = query.trim() !== "";
  const full = max > 1 && selected.length >= max;

  const add = (slug: string) => {
    if (max === 1) onChange([slug]);
    else if (!taken.has(slug) && !full) onChange([...selected, slug]);
    setQuery("");
    setActive(0);
  };
  const remove = (slug: string) => onChange(selected.filter((s) => s !== slug));
  const labelOf = (slug: string) => options.find((o) => o.slug === slug)?.label ?? slug;

  return (
    <div className="pf-pick">
      {selected.length > 0 && (
        <div className="pf-wrap" style={{ gap: 8 }}>
          {selected.map((slug) => (
            <span key={slug} className="pf-chip on pf-pick-sel">
              {labelOf(slug)}
              <button type="button" aria-label={t.remove.replace("{name}", labelOf(slug))} onClick={() => remove(slug)}>
                <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        type="text"
        className="pf-pick-input"
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={matches.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={matches[active] ? `${id}-${matches[active].slug}` : undefined}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="done"
        placeholder={placeholder}
        value={query}
        disabled={full}
        onChange={(e) => { setQuery(e.target.value); setActive(0); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && matches.length) { e.preventDefault(); setActive((i) => (i + 1) % matches.length); }
          else if (e.key === "ArrowUp" && matches.length) { e.preventDefault(); setActive((i) => (i - 1 + matches.length) % matches.length); }
          else if (e.key === "Enter") { e.preventDefault(); if (matches[active]) add(matches[active].slug); }
          else if (e.key === "Escape" && typed) { e.stopPropagation(); setQuery(""); }
          else if (e.key === "Backspace" && !query && selected.length) remove(selected[selected.length - 1]);
        }}
      />
      <ul id={`${id}-list`} role="listbox" aria-label={label} className="pf-pick-list" hidden={matches.length === 0}>
        {matches.map((o, i) => (
          <li
            key={o.slug}
            id={`${id}-${o.slug}`}
            role="option"
            aria-selected={i === active}
            // Keep the box focused, so the phone keyboard stays up between picks.
            onMouseDown={(e) => e.preventDefault()}
            onMouseEnter={() => setActive(i)}
            onClick={() => add(o.slug)}
          >
            {o.label}
          </li>
        ))}
      </ul>
      {typed && matches.length === 0 && <p className="pf-mu" role="status" style={{ margin: 0, fontSize: 14 }}>{t.none.replace("{q}", query.trim())}</p>}
      {!typed && quick.some((o) => !taken.has(o.slug)) && (
        <div className="pf-wrap" style={{ gap: 8, alignItems: "center" }}>
          <span className="pf-pick-cap">{t.popular}</span>
          {quick.filter((o) => !taken.has(o.slug)).map((o) => (
            <button key={o.slug} type="button" className="pf-chip" disabled={full} onClick={() => add(o.slug)}>{o.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
