/**
 * A public tender portal's name (lib/tenders/sources `portal`) in the page's
 * language, as it reads inside a sentence. The programmatic pages' own phrases
 * come first, then the shared portal names, then the buyer websites below,
 * which neither list has. A brand name ("OregonBuys") stays as it is.
 */
import type { Locale } from "@/i18n/config";
import { portalName } from "@/lib/gc/packages";
import { esPortal } from "@/lib/seo/phrases.es";
import { frPortal } from "@/lib/seo/phrases.fr";

const BUYER_SITES: Record<string, { fr: string; es: string }> = {
  "the Ontario Northland website": { fr: "le site d'Ontario Northland", es: "el sitio de Ontario Northland" },
  "the District of Saanich website": { fr: "le site du District de Saanich", es: "el sitio del Distrito de Saanich" },
  "the FVRD website": { fr: "le site du district régional de Fraser Valley", es: "el sitio del Distrito Regional de Fraser Valley" },
  "the City of Portage la Prairie website": { fr: "le site de la Ville de Portage la Prairie", es: "el sitio de la Ciudad de Portage la Prairie" },
  "the Township of Guelph/Eramosa website": { fr: "le site du canton de Guelph/Eramosa", es: "el sitio del municipio de Guelph/Eramosa" },
  "the UNC System opportunities board": { fr: "le tableau d'occasions du UNC System", es: "el tablero de oportunidades del UNC System" },
  "WEBS, Washington's bid portal": { fr: "WEBS, le portail d'appels d'offres de l'État de Washington", es: "WEBS, el portal de licitaciones del estado de Washington" },
  "the OMWBE bid board": { fr: "le tableau d'appels d'offres de l'OMWBE", es: "el tablero de licitaciones de la OMWBE" },
  "the Delaware MyMarketplace bid site": { fr: "le site d'appels d'offres Delaware MyMarketplace", es: "el sitio de licitaciones Delaware MyMarketplace" },
};

export function portalLabel(portal: string, lang: Locale): string {
  if (lang === "en") return portal;
  const phrase = lang === "fr" ? frPortal(portal) : esPortal(portal);
  if (phrase !== portal) return phrase;
  const shared = portalName(portal, lang);
  return shared !== portal ? shared : BUYER_SITES[portal]?.[lang] ?? portal;
}
