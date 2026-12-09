import type { Locale } from "@/i18n/config";
import type { Persona } from "./types";

/**
 * Fixed interface text for the insight surfaces (dashboard card, bid
 * positioning card, monthly market pages, weekly brief). The insight
 * sentences themselves come from ./copy.ts.
 */
const UI = {
  en: {
    card: {
      title: "Insights for you",
      sub: {
        recurring: "Renewals, incumbents and prices in your service trades.",
        specialty: "Who won, at what price, in your trades.",
        subtrade: "Projects, permits and the contractors who hire subs near you.",
      } satisfies Record<Persona, string>,
      freeNote: "Free accounts get one insight a week. Trade Pro shows them all.",
      more: (n: number) => `${n} more ${n === 1 ? "insight" : "insights"} with Trade Pro or Award Intelligence`,
      empty: "Not enough data in your trades and area yet to say anything useful. We'd rather say nothing than guess.",
      method: "Computed from the public tenders, award notices, permits and projects on PMRFP. Facts and counts only, no advice.",
      locked: { pro: "Trade Pro", intel: "Award Intelligence" },
      market: "Monthly market page",
    },
    pos: {
      title: "Bid positioning",
      sub: "What similar public jobs sold for and who this buyer usually awards to. Facts from award notices, not advice.",
      band: (trade: string, province: string) => `Similar ${trade} jobs in ${province} (24 months)`,
      bandRange: "Middle half",
      bandMedian: "Median",
      bandFrom: (n: number) => `from ${n} awarded contracts`,
      bandLocked: (n: number) => `${n} similar contracts on record. Trade Pro shows the price band.`,
      bandThin: (n: number, min: number) => `${n} similar ${n === 1 ? "contract" : "contracts"} with a value on record; a range needs ${min}.`,
      buyer: "This buyer's record",
      buyerAwards: (name: string, n: number, t: number) => `${name}: ${n} ${n === 1 ? "award" : "awards"} on record, ${t} in this trade.`,
      incumbents: "Usually awarded to",
      incumbentsLocked: "Award Intelligence shows who usually wins this buyer's work.",
      noIncumbents: "No company has won this buyer's work in this trade more than once on record.",
      wins: (n: number) => `${n} wins`,
      bids: "Typical number of bids",
      bidsUnknown: "Not in the public records PMRFP reads yet.",
      unlockPro: "Unlock with Trade Pro",
      unlockIntel: "Award Intelligence",
      full: "Full benchmark",
      profile: "Buyer profile",
    },
    market: {
      crumb: "Market insights",
      h1: (trade: string, place: string) => `${trade} in ${place}: monthly market`,
      lead: (trade: string, place: string, month: string) => `Public tenders, awards and prices for ${trade} in ${place}, ${month}. Built from official notices; counts only, no advice.`,
      metaTitle: (trade: string, place: string, month: string) => `${trade} market in ${place}, ${month} | PMRFP`,
      // A zero is left out: "0 new tenders and 0 awards" in a search snippet reads as a dead market.
      metaDesc: (trade: string, place: string, t: number | null, a: number) => {
        const counts = [t ? `${t} new ${t === 1 ? "tender" : "tenders"}` : "", a ? `${a} ${a === 1 ? "award" : "awards"}` : ""].filter(Boolean).join(" and ");
        return counts
          ? `${counts} for ${trade} in ${place} last month, with seasonality, price band and renewals from official notices.`
          : `Public tenders and awards for ${trade} in ${place}: seasonality, price band and renewals from official notices.`;
      },
      stats: { tenders: "New tenders", awards: "Awards", prev: (n: number) => `${n} the month before`, ly: (n: number) => `${n} same month last year`, noLy: "Last year: not enough history yet", noHistory: "Not enough history yet: PMRFP started reading these sources recently", excluded: (n: number) => `${n} recently added ${n === 1 ? "source is" : "sources are"} left out` },
      sec: { summary: "This month in brief", pro: "For Trade Pro members", intel: "Award Intelligence", method: "How this is built", gaps: "What we can't say yet", others: "Other markets" },
      thin: "Not much on record for this market yet, so this page isn't in search results. It fills in as notices arrive.",
      method: "Tender counts only include sources PMRFP was already reading before the earlier month began, so a newly added source never looks like a jump. Award history differs by source (Quebec's SEAO keeps 180 days, most others 365), so seasonality and price movement only use sources that cover the whole period. Values are as disclosed by the buyer.",
      indexTitle: "Market insights by trade and province",
      indexLead: "Monthly pages for each trade and province with enough public tenders and awards on record. One country at a time.",
      records: (n: number) => `${n} records`,
      none: "No market has enough records yet.",
      share: "Share this page",
    },
    email: {
      subject: (area: string) => `Your week in ${area}: insights from PMRFP`,
      title: "Your weekly brief",
      intro: (trades: string, area: string) => `What changed last week for ${trades} in ${area}, from the public record. Facts and counts only.`,
      leads: "New leads this week",
      cta: "Open your dashboard",
      footer: (trial: boolean) => `You're receiving this weekly brief because your PMRFP Trade Pro ${trial ? "trial" : "membership"} includes it`,
      prefs: "Change your trades or service areas",
      unsub: "Turn off opportunity emails",
    },
  },
  fr: {
    card: {
      title: "Analyses pour vous",
      sub: {
        recurring: "Renouvellements, titulaires et prix dans vos services.",
        specialty: "Qui a gagné, à quel prix, dans vos métiers.",
        subtrade: "Projets, permis et entrepreneurs qui embauchent des sous-traitants près de chez vous.",
      } satisfies Record<Persona, string>,
      freeNote: "Les comptes gratuits reçoivent une analyse par semaine. Trade Pro les affiche toutes.",
      more: (n: number) => `${n} ${n === 1 ? "autre analyse" : "autres analyses"} avec Trade Pro ou Award Intelligence`,
      empty: "Pas encore assez de données dans vos métiers et votre région pour dire quelque chose d'utile. Mieux vaut ne rien dire que deviner.",
      method: "Calculé à partir des appels d'offres publics, avis d'octroi, permis et projets sur PMRFP. Des faits et des chiffres, pas de conseils.",
      locked: { pro: "Trade Pro", intel: "Award Intelligence" },
      market: "Page de marché mensuelle",
    },
    pos: {
      title: "Positionnement",
      sub: "Le prix de contrats publics semblables et à qui cet acheteur octroie habituellement. Des faits tirés des avis d'octroi, pas des conseils.",
      band: (trade: string, province: string) => `Contrats semblables – ${trade}, ${province} (24 mois)`,
      bandRange: "Moitié centrale",
      bandMedian: "Médiane",
      bandFrom: (n: number) => `d'après ${n} contrats octroyés`,
      bandLocked: (n: number) => `${n} contrats semblables au dossier. Trade Pro affiche la fourchette de prix.`,
      bandThin: (n: number, min: number) => `${n} ${n === 1 ? "contrat semblable" : "contrats semblables"} avec une valeur au dossier; il en faut ${min} pour une fourchette.`,
      buyer: "Historique de l'acheteur",
      buyerAwards: (name: string, n: number, t: number) => `${name} : ${n} ${n === 1 ? "octroi" : "octrois"} au dossier, ${t} dans ce métier.`,
      incumbents: "Octroie habituellement à",
      incumbentsLocked: "Award Intelligence indique qui remporte habituellement les contrats de cet acheteur.",
      noIncumbents: "Aucune entreprise n'a remporté plus d'une fois les contrats de cet acheteur dans ce métier.",
      wins: (n: number) => `${n} contrats`,
      bids: "Nombre habituel de soumissions",
      bidsUnknown: "Pas encore dans les données publiques que lit PMRFP.",
      unlockPro: "Débloquer avec Trade Pro",
      unlockIntel: "Award Intelligence",
      full: "Repère complet",
      profile: "Profil de l'acheteur",
    },
    market: {
      crumb: "Analyses de marché",
      h1: (trade: string, place: string) => `${trade} – ${place} : le marché du mois`,
      lead: (trade: string, place: string, month: string) => `Appels d'offres publics, octrois et prix – ${trade}, ${place}, ${month}. Tiré des avis officiels; des chiffres, pas de conseils.`,
      metaTitle: (trade: string, place: string, month: string) => `Marché ${trade} – ${place}, ${month} | PMRFP`,
      metaDesc: (trade: string, place: string, t: number | null, a: number) => {
        const counts = [t ? `${t} ${t === 1 ? "nouvel appel d'offres" : "nouveaux appels d'offres"}` : "", a ? `${a} ${a === 1 ? "octroi" : "octrois"}` : ""].filter(Boolean).join(" et ");
        return counts
          ? `${counts} – ${trade}, ${place} le mois dernier : saisonnalité, fourchette de prix et renouvellements tirés des avis officiels.`
          : `Appels d'offres publics et octrois – ${trade}, ${place} : saisonnalité, fourchette de prix et renouvellements tirés des avis officiels.`;
      },
      stats: { tenders: "Nouveaux appels d'offres", awards: "Octrois", prev: (n: number) => `${n} le mois précédent`, ly: (n: number) => `${n} le même mois l'an dernier`, noLy: "L'an dernier : pas encore assez d'historique", noHistory: "Pas encore assez d'historique : PMRFP lit ces sources depuis peu", excluded: (n: number) => `${n} ${n === 1 ? "source ajoutée récemment n'est pas comptée" : "sources ajoutées récemment ne sont pas comptées"}` },
      sec: { summary: "Le mois en bref", pro: "Pour les membres Trade Pro", intel: "Award Intelligence", method: "Méthode", gaps: "Ce qu'on ne peut pas encore dire", others: "Autres marchés" },
      thin: "Encore peu de données pour ce marché : la page n'apparaît pas dans les résultats de recherche. Elle se remplit à mesure que les avis arrivent.",
      method: "Les comptes d'appels d'offres n'incluent que les sources que PMRFP lisait déjà avant le début du mois précédent, pour qu'une nouvelle source ne ressemble jamais à une hausse. L'historique des octrois varie selon la source (le SEAO conserve 180 jours, la plupart des autres 365) : la saisonnalité et l'évolution des prix n'utilisent que les sources qui couvrent toute la période. Les valeurs sont celles divulguées par l'acheteur.",
      indexTitle: "Analyses de marché par métier et province",
      indexLead: "Une page mensuelle pour chaque métier et province qui compte assez d'appels d'offres et d'octrois publics. Un pays à la fois.",
      records: (n: number) => `${n} enregistrements`,
      none: "Aucun marché n'a encore assez de données.",
      share: "Partager cette page",
    },
    email: {
      subject: (area: string) => `Votre semaine – ${area} : les analyses PMRFP`,
      title: "Votre bulletin de la semaine",
      intro: (trades: string, area: string) => `Ce qui a changé la semaine dernière – ${trades}, ${area} – selon les données publiques. Des faits et des chiffres seulement.`,
      leads: "Nouvelles pistes cette semaine",
      cta: "Ouvrir votre tableau de bord",
      footer: (trial: boolean) => `Vous recevez ce bulletin parce que votre ${trial ? "essai" : "abonnement"} Trade Pro de PMRFP l'inclut`,
      prefs: "Modifier vos métiers ou régions",
      unsub: "Désactiver les courriels d'occasions",
    },
  },
  es: {
    card: {
      title: "Análisis para usted",
      sub: {
        recurring: "Renovaciones, titulares y precios en sus servicios.",
        specialty: "Quién ganó y a qué precio en sus oficios.",
        subtrade: "Proyectos, permisos y contratistas que contratan subcontratistas cerca de usted.",
      } satisfies Record<Persona, string>,
      freeNote: "Las cuentas gratuitas reciben un análisis por semana. Trade Pro los muestra todos.",
      more: (n: number) => `${n} ${n === 1 ? "análisis más" : "análisis más"} con Trade Pro o Award Intelligence`,
      empty: "Todavía no hay suficientes datos en sus oficios y su zona para decir algo útil. Preferimos no decir nada antes que adivinar.",
      method: "Calculado a partir de licitaciones públicas, avisos de adjudicación, permisos y proyectos en PMRFP. Solo hechos y cifras, sin consejos.",
      locked: { pro: "Trade Pro", intel: "Award Intelligence" },
      market: "Página mensual del mercado",
    },
    pos: {
      title: "Posicionamiento",
      sub: "Por cuánto se adjudicaron trabajos públicos similares y a quién suele adjudicar este comprador. Hechos de los avisos de adjudicación, no consejos.",
      band: (trade: string, province: string) => `Trabajos similares de ${trade} en ${province} (24 meses)`,
      bandRange: "Mitad central",
      bandMedian: "Mediana",
      bandFrom: (n: number) => `según ${n} contratos adjudicados`,
      bandLocked: (n: number) => `${n} contratos similares registrados. Trade Pro muestra el rango de precios.`,
      bandThin: (n: number, min: number) => `${n} ${n === 1 ? "contrato similar" : "contratos similares"} con valor registrado; un rango necesita ${min}.`,
      buyer: "Historial del comprador",
      buyerAwards: (name: string, n: number, t: number) => `${name}: ${n} ${n === 1 ? "adjudicación" : "adjudicaciones"} registradas, ${t} en este oficio.`,
      incumbents: "Suele adjudicar a",
      incumbentsLocked: "Award Intelligence muestra quién suele ganar los contratos de este comprador.",
      noIncumbents: "Ninguna empresa ha ganado más de una vez los contratos de este comprador en este oficio.",
      wins: (n: number) => `${n} contratos`,
      bids: "Número habitual de ofertas",
      bidsUnknown: "Aún no está en los registros públicos que lee PMRFP.",
      unlockPro: "Desbloquear con Trade Pro",
      unlockIntel: "Award Intelligence",
      full: "Referencia completa",
      profile: "Perfil del comprador",
    },
    market: {
      crumb: "Análisis de mercado",
      h1: (trade: string, place: string) => `${trade} en ${place}: el mercado del mes`,
      lead: (trade: string, place: string, month: string) => `Licitaciones públicas, adjudicaciones y precios de ${trade} en ${place}, ${month}. Basado en avisos oficiales; solo cifras, sin consejos.`,
      metaTitle: (trade: string, place: string, month: string) => `Mercado de ${trade} en ${place}, ${month} | PMRFP`,
      metaDesc: (trade: string, place: string, t: number | null, a: number) => {
        const counts = [t ? `${t} ${t === 1 ? "licitación nueva" : "licitaciones nuevas"}` : "", a ? `${a} ${a === 1 ? "adjudicación" : "adjudicaciones"}` : ""].filter(Boolean).join(" y ");
        return counts
          ? `${counts} de ${trade} en ${place} el mes pasado, con estacionalidad, rango de precios y renovaciones de avisos oficiales.`
          : `Licitaciones públicas y adjudicaciones de ${trade} en ${place}: estacionalidad, rango de precios y renovaciones de avisos oficiales.`;
      },
      stats: { tenders: "Licitaciones nuevas", awards: "Adjudicaciones", prev: (n: number) => `${n} el mes anterior`, ly: (n: number) => `${n} el mismo mes del año pasado`, noLy: "Año pasado: todavía no hay suficiente historial", noHistory: "Todavía no hay suficiente historial: PMRFP lee estas fuentes desde hace poco", excluded: (n: number) => `${n} ${n === 1 ? "fuente añadida hace poco no se cuenta" : "fuentes añadidas hace poco no se cuentan"}` },
      sec: { summary: "El mes en resumen", pro: "Para miembros Trade Pro", intel: "Award Intelligence", method: "Cómo se calcula", gaps: "Lo que aún no podemos decir", others: "Otros mercados" },
      thin: "Todavía hay pocos datos para este mercado, así que la página no aparece en los buscadores. Se completa a medida que llegan avisos.",
      method: "Los recuentos de licitaciones solo incluyen fuentes que PMRFP ya leía antes del inicio del mes anterior, para que una fuente nueva nunca parezca un aumento. El historial de adjudicaciones varía según la fuente (SEAO de Quebec guarda 180 días, la mayoría de las demás 365), así que la estacionalidad y la evolución de precios solo usan fuentes que cubren todo el período. Los valores son los divulgados por el comprador.",
      indexTitle: "Análisis de mercado por oficio y provincia",
      indexLead: "Una página mensual por oficio y provincia con suficientes licitaciones y adjudicaciones públicas registradas. Un país a la vez.",
      records: (n: number) => `${n} registros`,
      none: "Ningún mercado tiene suficientes datos todavía.",
      share: "Compartir esta página",
    },
    email: {
      subject: (area: string) => `Su semana en ${area}: análisis de PMRFP`,
      title: "Su resumen semanal",
      intro: (trades: string, area: string) => `Qué cambió la semana pasada para ${trades} en ${area}, según los registros públicos. Solo hechos y cifras.`,
      leads: "Nuevas oportunidades esta semana",
      cta: "Abrir su panel",
      footer: (trial: boolean) => `Recibe este resumen semanal porque su ${trial ? "prueba" : "membresía"} Trade Pro de PMRFP lo incluye`,
      prefs: "Cambiar sus oficios o zonas",
      unsub: "Desactivar los correos de oportunidades",
    },
  },
};

export type InsightsUi = (typeof UI)["en"];
export const insightsUi = (lang: Locale): InsightsUi => UI[lang] as InsightsUi;
