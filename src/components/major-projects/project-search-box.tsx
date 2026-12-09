"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

interface Suggestion {
  slug: string;
  name: string;
  place: string;
  status: string;
  value: string | null;
}

export interface ProjectSearchBoxProps {
  lang: string;
  /** Localized /major-projects path the form submits to. */
  action: string;
  /** Localized "/major-projects/" prefix for a project link. */
  projectBase: string;
  q: string;
  keep: Record<string, string | undefined>;
  copy: { placeholder: string; button: string; label: string; suggestTitle: string; seeAll: string; noSuggest: string };
}

/**
 * The /major-projects search box: a plain GET form (works without JavaScript),
 * plus live suggestions as you type from /api/major-projects/suggest. Arrow keys
 * move, Enter opens the highlighted project (or searches), Escape closes.
 */
export function ProjectSearchBox({ lang, action, projectBase, q, keep, copy }: ProjectSearchBoxProps) {
  const [value, setValue] = useState(q);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [loaded, setLoaded] = useState(false);
  const listId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const seq = useRef(0);
  const router = useRouter();

  useEffect(() => {
    const text = value.trim();
    // Under 2 characters nothing is shown (see `show`), so nothing is fetched.
    if (text.length < 2) return;
    const mine = ++seq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/major-projects/suggest?${new URLSearchParams({ q: text, lang })}`);
        const body = (await res.json()) as { total: number; items: Suggestion[] };
        if (mine !== seq.current) return;
        setItems(body.items ?? []);
        setTotal(body.total ?? 0);
        setActive(-1);
        setLoaded(true);
      } catch {
        if (mine === seq.current) setItems([]);
      }
    }, 160);
    return () => clearTimeout(timer);
  }, [value, lang]);

  const show = open && value.trim().length >= 2 && loaded;
  // The hero hides its overflow (a decorative circle), so the list is fixed to the
  // screen just under the box, and follows it on scroll and resize.
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  useEffect(() => {
    if (!show) return;
    const place = () => {
      const r = formRef.current?.getBoundingClientRect();
      if (r) setPos({ left: r.left, top: r.bottom + 8, width: r.width });
    };
    place();
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
    };
  }, [show]);
  const go = (i: number) => {
    const s = items[i];
    if (s) router.push(`${projectBase}${s.slug}`);
  };

  return (
    <form
      ref={formRef}
      method="get"
      action={action}
      className="v3-dl-search v3-mp-search"
      role="search"
      onSubmit={(e) => {
        if (show && active >= 0) {
          e.preventDefault();
          go(active);
        }
      }}
    >
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label>
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#282B59" strokeWidth="2.5" aria-hidden>
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="M13 13l5 5" />
        </svg>
        <span className="v3-sr">{copy.label}</span>
        <input
          type="search"
          name="q"
          value={value}
          placeholder={copy.placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setValue(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (!show) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(items.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(-1, a - 1));
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
      </label>
      <button type="submit">{copy.button} →</button>
      {show && (
        <div className="v3-mp-sug" id={listId} role="listbox" style={pos ? { position: "fixed", left: pos.left, top: pos.top, width: pos.width, right: "auto" } : undefined}>
          {items.length ? (
            <>
              <div className="hd">{copy.suggestTitle}</div>
              {items.map((s, i) => (
                <a
                  key={s.slug}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  href={`${projectBase}${s.slug}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="nm">{s.name}</span>
                  <span className="v">{s.value ?? ""}</span>
                  <span className="mt">{[s.place, s.status].filter(Boolean).join(" · ")}</span>
                </a>
              ))}
              {total > items.length && (
                <a className="all" href="#" onMouseDown={(e) => e.preventDefault()} onClick={(e) => { e.preventDefault(); formRef.current?.requestSubmit(); }}>
                  {copy.seeAll.replace("{n}", total.toLocaleString(lang))}
                </a>
              )}
            </>
          ) : (
            <div className="none">{copy.noSuggest}</div>
          )}
        </div>
      )}
    </form>
  );
}
