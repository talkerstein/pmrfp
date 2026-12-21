"use client";

import { useRouter } from "next/navigation";
import { setMarket, useVisitorMarket } from "@/components/geo/use-visitor-market";
import { useLanguageLinks } from "@/components/language-switcher";
import { useT } from "@/i18n/provider";

/** Canada or the United States: the same switch as the top bar, so the two are never mixed. */
export function FooterMarket({ label, canada, us }: { label: string; canada: string; us: string }) {
  const router = useRouter();
  const market = useVisitorMarket();
  const go = (m: "CA" | "US") => {
    if (m === (market ?? "CA")) return;
    setMarket(m);
    router.refresh();
  };
  return (
    <div role="group" aria-label={label} className="gfoot-set">
      <span className="k">{label}</span>
      {([["CA", canada], ["US", us]] as const).map(([m, name]) => (
        <button key={m} type="button" aria-pressed={(market ?? "CA") === m} onClick={() => go(m)}>{name}</button>
      ))}
    </div>
  );
}

/** English, Français, Español: real links to this page in each language. */
export function FooterLang() {
  const t = useT("common");
  const { links, onPick } = useLanguageLinks();
  if (links.length < 2) return null;
  return (
    <nav aria-label={t.lang.label} className="gfoot-set">
      <span className="k">{t.lang.label}</span>
      {links.map((l) => (
        <a key={l.lang} href={l.href} lang={l.tag} hrefLang={l.lang} aria-current={l.current ? "true" : undefined} title={l.title} onClick={(e) => onPick(e, l)} onAuxClick={(e) => onPick(e, l)}>{l.name}</a>
      ))}
    </nav>
  );
}
