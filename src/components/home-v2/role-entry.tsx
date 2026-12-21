"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { homeEvent } from "@/lib/home-v2/track";

export interface RoleEntry {
  key: string;
  /** The tab: who you are. */
  label: string;
  photo: { src: string; alt: string };
  headline: string;
  pitch: string;
  /** What you can do today. Each one is a thing that exists on the site. */
  benefits: string[];
  /** General places on the site for this role. */
  links: { label: string; href: string }[];
  /** Sign-up that carries the role and the place to return to (or that place itself when signed in). */
  cta: { label: string; href: string };
  /** A way in that needs no account. */
  browse?: { label: string; href: string };
  /** Where sign-up drops you, in plain words. */
  lands: string;
}

/**
 * "What brings you to PMRFP?" (home-v2 prototype). Pick who you are; the
 * headline, pitch, benefits, places to look and the sign-up button all change.
 * The button's link already carries the role and the return path, which the
 * existing sign-up reads, so the choice survives account creation.
 */
export function RoleEntryPicker({ roles, signedIn }: { roles: RoleEntry[]; signedIn: boolean }) {
  const [active, setActive] = useState(roles[0]?.key ?? "");
  const id = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const role = roles.find((r) => r.key === active) ?? roles[0];
  if (!role) return null;

  const choose = (key: string) => {
    if (key === role.key) return;
    setActive(key);
    homeEvent("home_role_selected", { role: key });
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    const to = e.key === "Home" ? 0 : e.key === "End" ? roles.length - 1 : step ? (i + step + roles.length) % roles.length : -1;
    if (to < 0) return;
    e.preventDefault();
    choose(roles[to].key);
    tabs.current[to]?.focus();
  };

  return (
    <section className="hv2-eco" aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>What brings you to PMRFP?</h2>
      <div className="hv2-role-tabs" role="tablist" aria-label="Who you are">
        {roles.map((r, i) => (
          <button
            key={r.key}
            ref={(el) => {
              tabs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-t-${r.key}`}
            aria-selected={r.key === role.key}
            aria-controls={`${id}-p`}
            tabIndex={r.key === role.key ? 0 : -1}
            className="hv2-role-tab"
            onClick={() => choose(r.key)}
            onKeyDown={(e) => onKey(e, i)}
          >
            {r.label}
          </button>
        ))}
      </div>

      <div key={role.key} className="hv2-role" role="tabpanel" id={`${id}-p`} aria-labelledby={`${id}-t-${role.key}`}>
        <div className="hv2-role-main">
          <h3>{role.headline}</h3>
          <p>{role.pitch}</p>
          <div className="hv2-hero-ctas">
            <a href={role.cta.href} className="pf-btn mint hv2-cta" data-ev="home_cta_clicked" data-ev-place="roles" data-ev-role={role.key}>{role.cta.label}</a>
            {role.browse && <a href={role.browse.href} className="hv2-cta2" data-ev="home_card_clicked" data-ev-place="roles" data-ev-role={role.key}>{role.browse.label}</a>}
          </div>
          <p className="hv2-role-lands">{signedIn ? role.lands.replace("After sign-up you", "You") : role.lands}</p>
        </div>
        <div className="hv2-role-side">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={role.photo.src} alt={role.photo.alt} width={1200} height={800} loading="lazy" decoding="async" />
          <ul className="hv2-role-gets">
            {role.benefits.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
          <nav className="hv2-role-links" aria-label={`Places for ${role.label.toLowerCase()}`}>
            {role.links.map((l) => (
              <a key={l.href + l.label} href={l.href}>{l.label}</a>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}
