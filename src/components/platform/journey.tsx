"use client";

/**
 * The two-step "which best describes your business?" flow that opens over the
 * home feed: pick a role, then trades (or topics) and one region. No account
 * needed. The answer goes in a first-party cookie and the server re-renders
 * the feed matched to it.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ALL_REGION, MAX_PICKS, PREFS_COOKIE, ROLE_ICON, ROLE_IDS, ROLE_KIND, serializePrefs, type PlatformPrefs, type RoleId } from "@/lib/platform/prefs";
import type { RoleKind } from "@/lib/platform/nav";
import { PickSearch, type PickSearchText } from "@/components/platform/pick-search";

export interface Option {
  slug: string;
  label: string;
}

/** How many common choices show as one-tap buttons under a search box. */
const QUICK = 8;

export interface JourneyText {
  welcomeLabel: string;
  eyebrow: string;
  h2a: string;
  h2b: string;
  note: string;
  personalize: string;
  skip: string;
  roles: Record<RoleId, { label: string; blurb: string; q1: string; q2: string }>;
  tailorLabel: string;
  back: string;
  step: string;
  pickAll: string;
  find: PickSearchText & { trade: string; region: string };
  cta: Record<RoleKind, string>;
}

export function savePrefs(p: PlatformPrefs) {
  document.cookie = `${PREFS_COOKIE}=${serializePrefs(p)}; path=/; max-age=31536000; samesite=lax`;
}

export function Journey({
  t,
  initial,
  start,
  home,
  trades,
  topics,
  regions,
  photos,
}: {
  t: JourneyText;
  initial: PlatformPrefs | null;
  /** Which step to open on. */
  start: "role" | "tailor";
  /** Localized path of the home feed, to return to. */
  home: string;
  trades: Option[];
  topics: Option[];
  /** The visitor's country only; the first entry is "all of the country". */
  regions: Option[];
  photos: { src: string; alt: string }[];
}) {
  const router = useRouter();
  const [step, setStep] = useState<"role" | "tailor">(start === "tailor" && initial && initial.role !== "exploring" ? "tailor" : "role");
  const [role, setRole] = useState<RoleId | "">(initial?.role ?? "");
  const [picks, setPicks] = useState<string[]>(initial?.picks ?? []);
  const [region, setRegion] = useState(initial?.region ?? "");

  const finish = (p: PlatformPrefs) => {
    savePrefs(p);
    router.replace(home);
    router.refresh();
  };
  const kind = role ? ROLE_KIND[role] : "work";
  const options = kind === "intel" ? topics : trades;
  const valid = new Set(options.map((o) => o.slug));
  const chosen = picks.filter((p) => valid.has(p));
  const canGo = chosen.length > 0 && region !== "";
  const toggle = (slug: string) => setPicks((a) => (a.includes(slug) ? a.filter((x) => x !== slug) : a.length < MAX_PICKS ? [...a, slug] : a));

  if (step === "role") {
    return (
      <div className="pf-veil">
        <div role="dialog" aria-modal="true" aria-label={t.welcomeLabel} className="pf-dialog">
          <div className="pf-mo">{t.eyebrow}</div>
          <h2 className="pf-h" style={{ fontSize: 30, lineHeight: 1.15, letterSpacing: -1 }}>{t.h2a} <span className="pf-hl">{t.h2b}</span></h2>
          <div className="pf-dialog-photos">
            {photos.map((p) => (
              // eslint-disable-next-line @next/next/no-img-element -- small decorative strip, already-optimised webp
              <img key={p.src} src={p.src} alt={p.alt} />
            ))}
          </div>
          <p className="pf-mu" style={{ margin: 0 }}>{t.note}</p>
          <div className="pf-roles">
            {ROLE_IDS.map((id) => (
              <button key={id} type="button" className="pf-role" aria-pressed={role === id} onClick={() => { setRole(id); setPicks([]); }}>
                <svg aria-hidden width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={ROLE_ICON[id]} /></svg>
                <span><strong>{t.roles[id].label}</strong><span>{t.roles[id].blurb}</span></span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="pf-btn"
            style={{ minHeight: 52, fontSize: 16 }}
            disabled={!role}
            onClick={() => {
              if (!role) return;
              if (role === "exploring") finish({ role, picks: [], region: "" });
              else setStep("tailor");
            }}
          >
            {t.personalize}
          </button>
          <button type="button" className="pf-textbtn" onClick={() => finish({ role: "exploring", picks: [], region: "" })}>{t.skip}</button>
        </div>
      </div>
    );
  }

  const r = t.roles[role || "contractor"];
  return (
    <div className="pf-veil">
      <div role="dialog" aria-modal="true" aria-label={t.tailorLabel} className="pf-dialog">
        <div className="pf-row" style={{ justifyContent: "space-between", fontSize: 13, fontWeight: 700, color: "var(--pf-meta)" }}>
          <button type="button" className="pf-textbtn" style={{ textDecoration: "none" }} onClick={() => setStep("role")}>{t.back}</button>
          <span>{t.step}</span>
        </div>
        <h2 className="pf-h" style={{ fontSize: 28, lineHeight: 1.1 }}>{r.q1}</h2>
        <p className="pf-mu" style={{ margin: 0 }}>{t.pickAll}</p>
        {options.length > QUICK ? (
          // A long list (about 50 trades): type to search, with the common ones one tap away.
          <PickSearch label={r.q1} placeholder={t.find.trade} options={options} quick={options.slice(0, QUICK)} selected={chosen} onChange={setPicks} max={MAX_PICKS} t={t.find} />
        ) : (
          <div className="pf-wrap" style={{ gap: 8 }}>
            {options.map((o) => (
              <button key={o.slug} type="button" className="pf-chip" aria-pressed={chosen.includes(o.slug)} onClick={() => toggle(o.slug)}>{o.label}</button>
            ))}
          </div>
        )}
        <h3 className="pf-h md" style={{ marginTop: 8 }}>{r.q2}</h3>
        <PickSearch label={r.q2} placeholder={t.find.region} options={regions} quick={regions.slice(0, QUICK)} selected={region ? [region] : []} onChange={(next) => setRegion(next[0] ?? "")} max={1} t={t.find} />
        <button
          type="button"
          className="pf-btn"
          style={{ minHeight: 52, fontSize: 16 }}
          disabled={!canGo}
          onClick={() => role && canGo && finish({ role, picks: chosen, region: region || ALL_REGION })}
        >
          {t.cta[kind]}
        </button>
      </div>
    </div>
  );
}

/** "Search all of Canada": keeps the role and trades, widens the region to the whole country. */
export function WidenButton({ prefs, label }: { prefs: PlatformPrefs; label: string }) {
  const router = useRouter();
  return (
    <button type="button" className="pf-btn sm" onClick={() => { savePrefs({ ...prefs, region: ALL_REGION }); router.refresh(); }}>
      {label}
    </button>
  );
}
