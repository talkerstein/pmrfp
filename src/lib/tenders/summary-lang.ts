import type { Locale } from "@/i18n/config";
import { inProvince } from "@/lib/buyers/province";
import { isUsState } from "@/lib/geo";

/**
 * The SEAO importer stores one English sentence per Quebec tender
 * (lib/tenders/seao.ts): "Public tender from <buyer> (<city>), posted on SEAO.
 * Documents are in French." Stored text stays English because other code reads
 * the buyer out of it (buyerFromSummary); this only changes what a reader sees.
 * Quebec tenders are most of the Canadian board, and their French pages showed
 * this sentence in English (Dec 6, 2026).
 */
const SEAO_SUMMARY = /^Public tender from (.+?)(?: \(([^()]+)\))?, posted on SEAO\. Documents are in French\.$/;

export type ShownSummary = {
  text: string;
  /** True when `text` is our own template in the page's language, not the buyer's notice text. */
  ours: boolean;
};

/** A tender summary as the reader should see it in `lang`. Anything that isn't our SEAO sentence is returned as stored. */
export function shownTenderSummary(summary: string, lang: Locale): ShownSummary {
  const m = SEAO_SUMMARY.exec(summary.trim());
  if (!m) return { text: summary, ours: false };
  const who = m[2] ? `${m[1]} (${m[2]})` : m[1];
  if (lang === "fr") return { text: `Appel d'offres public publié sur SEAO. Acheteur : ${who}. Les documents sont en français.`, ours: true };
  if (lang === "es") return { text: `Licitación pública publicada en SEAO. Comprador: ${who}. Los documentos están en francés.`, ours: true };
  return { text: summary, ours: true };
}

/**
 * French "in <place>" when the place is a Canadian province on its own:
 * "au Québec", "en Ontario". The generic " à {place}" gave "à Québec", which
 * reads as Quebec City, on every Quebec tender without a city. Null when the
 * generic template is right (cities, U.S. states, other languages).
 */
export function frenchProvinceWhere(lang: Locale, placeProvince: string | null): string | null {
  if (lang !== "fr" || !placeProvince || isUsState(placeProvince)) return null;
  return ` ${inProvince(placeProvince, "fr", placeProvince)}`;
}
