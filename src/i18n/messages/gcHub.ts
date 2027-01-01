/**
 * The GC Hub (/gc-hub) and the GC parts of contract-winner profiles
 * (/contract-winners/[slug]). Every number on these pages is counted from
 * real award notices or real package posts.
 * Placeholders: {n} {days} {name} {date} {price} {from} {to} {source} {title}.
 */
const en = {
  meta: {
    title: "GC Hub: sub-trade packages and who just won public work | PMRFP",
    description:
      "General contractors post sub-trade packages free. Subcontractors see which companies just won public property contracts in their trade and province, from official award notices.",
  },
  crumb: "GC Hub",
  title: "GC Hub",
  lead: "Where general contractors find subs, and subs find the contractors who just won the work. Built from official public award notices and real package posts.",
  stats: {
    wins: "public contracts awarded in the last {days} days",
    companies: "companies won them",
    packages: "open sub-trade packages",
  },
  sec: {
    packages: "Open sub-trade packages",
    wins: "Contractors who just won public work",
    gc: "For general contractors",
    subs: "For subcontractors",
    sources: "Sources",
  },
  packages: {
    intro:
      "Packages posted by general contractors on PMRFP, one trade each. Matching local trades are emailed the same day each one is published.",
    /** "…Board" strings: shown instead while same-day job emails are off (lib/pm-jobs/alerts). */
    introBoard:
      "Packages posted by general contractors on PMRFP, one trade each. Trades can find them on the board. Trade Pro members they match get them in their next morning email.",
    none: "No open packages right now. When a contractor posts one, it shows up here the day it goes live.",
    quotesDue: "Quotes due {date}",
    project: "Project: {name}",
    all: "All packages on the board",
  },
  wins: {
    intro:
      "Every award notice from the last {days} days that names a company, newest first. A contractor that just won a building or maintenance contract may need subcontractors for it. Reach out early.",
    trade: "Trade",
    allTrades: "All trades",
    province: "Province",
    allProvinces: "All provinces",
    apply: "Filter",
    clear: "Clear filters",
    count: { one: "{n} award", other: "{n} awards" },
    range: "Showing {from}–{to} of {n}",
    newer: "← Newer",
    older: "Older →",
    none: "No awards match these filters in the last {days} days.",
    colContractor: "Contractor",
    colContract: "Contract",
    colValue: "Value",
    colDate: "Awarded",
    colSource: "Source",
    notDisclosed: "Not disclosed",
    official: "Official notice ↗",
    portal: "Official portal ↗",
  },
  subs: {
    title: "Get public awards and new work in your inbox",
    body: "Trade Pro members get one email a day with new RFPs and tenders in their trade and region, including sub-trade packages, plus public contracts just awarded nearby.",
    cta: "Start Trade Pro — ${price}/mo",
    winners: "All contract winners",
  },
  gc: {
    title: "Won public work? Post your sub-trade packages free.",
    steps: [
      "Open your contract in the list above to post packages linked to it, or start from scratch. Linking the public award is optional.",
      "Post one package per trade: scope, site and quotes-due date.",
      "After a quick review it goes on the board, and matching local trades are emailed the same day it's published.",
    ],
    /** Replaces the last step while same-day job emails are off. */
    lastStepBoard: "After a quick review it goes on the board, where trades can find it. Trade Pro members it matches get it in their next morning email.",
    free: "Free for contractors. No fees, no contract, no per-lead charges.",
    cta: "Post a sub-trade package — free",
    more: "How it works for general contractors",
  },
  sources: {
    body: "Award data comes from official open-data award notices. These contracts were awarded directly by the public buyer, not through PMRFP. Listing a company here is not an endorsement and implies no affiliation with PMRFP.",
    portalNote: "Toronto and Nova Scotia don't publish a page per award, so those rows link the official portal where the award was published.",
  },
  links: { hub: "GC Hub: who just won, by trade" },
  profile: {
    metaTitleOne: "{name} — public contract won{value}",
    metaDescriptionOne: "{name} won a public contract{worth} from {issuers}{trades}. See the award, its value, date and official notice.",
    eyebrow: "Public contract winner",
    awards: "Contracts won",
    colContract: "Contract",
    colValue: "Value",
    colDate: "Awarded",
    colNotice: "Official notice",
    notice: "Notice ↗",
    portal: "Portal ↗",
    packages: "Sub-trade packages for these contracts",
    packagesIntro: "Posted on PMRFP for contracts listed above.",
    gcTitle: "Is this your company?",
    gcBody:
      "Post a sub-trade package for any of these contracts, free. It shows the public contract it belongs to, so trades know the job is real, and matching local trades are emailed the same day it's published.",
    gcBodyBoard:
      "Post a sub-trade package for any of these contracts, free. It shows the public contract it belongs to, so trades know the job is real. Trades can find it on the board, and Trade Pro members it matches get it in their next morning email.",
    gcCta: "Post a sub-trade package — free",
    gcPick: "Or start from one contract:",
    gcFor: "Post packages for this contract",
    listCta: "List your company in the directory, free",
    open: "Open work in the same trades",
    hub: "See every contractor who just won public work",
  },
};

const fr: typeof en = {
  meta: {
    title: "Espace entrepreneurs : lots de sous-traitance et contrats publics récents | PMRFP",
    description:
      "Les entrepreneurs généraux publient gratuitement leurs lots de sous-traitance. Les sous-traitants voient quelles entreprises viennent de remporter des contrats publics immobiliers dans leur métier et leur province, d'après les avis d'adjudication officiels.",
  },
  crumb: "Espace entrepreneurs",
  title: "Espace entrepreneurs généraux",
  lead: "Là où les entrepreneurs généraux trouvent des sous-traitants, et où les sous-traitants trouvent les entrepreneurs qui viennent de décrocher le contrat. Construit à partir d'avis d'adjudication publics officiels et de lots réellement publiés.",
  stats: {
    wins: "contrats publics adjugés ces {days} derniers jours",
    companies: "entreprises les ont remportés",
    packages: "lots de sous-traitance ouverts",
  },
  sec: {
    packages: "Lots de sous-traitance ouverts",
    wins: "Entrepreneurs qui viennent de remporter des contrats publics",
    gc: "Pour les entrepreneurs généraux",
    subs: "Pour les sous-traitants",
    sources: "Sources",
  },
  packages: {
    intro:
      "Lots publiés par des entrepreneurs généraux sur PMRFP, un corps de métier par lot. Les entrepreneurs locaux correspondants reçoivent un courriel le jour même de la publication de chaque lot.",
    introBoard:
      "Lots publiés par des entrepreneurs généraux sur PMRFP, un corps de métier par lot. Les entrepreneurs peuvent les trouver sur la plateforme. Les membres Trade Pro à qui ils correspondent les reçoivent dans leur prochain courriel du matin.",
    none: "Aucun lot ouvert pour le moment. Dès qu'un entrepreneur en publie un, il apparaît ici le jour de sa mise en ligne.",
    quotesDue: "Prix demandés pour le {date}",
    project: "Projet : {name}",
    all: "Tous les lots du tableau",
  },
  wins: {
    intro:
      "Chaque avis d'adjudication des {days} derniers jours qui nomme une entreprise, du plus récent au plus ancien. Un entrepreneur qui vient de décrocher un contrat de construction ou d'entretien aura peut-être besoin de sous-traitants. Contactez-le tôt.",
    trade: "Métier",
    allTrades: "Tous les métiers",
    province: "Province",
    allProvinces: "Toutes les provinces",
    apply: "Filtrer",
    clear: "Effacer les filtres",
    count: { one: "{n} adjudication", other: "{n} adjudications" },
    range: "{from} à {to} sur {n}",
    newer: "← Plus récents",
    older: "Plus anciens →",
    none: "Aucune adjudication ne correspond à ces filtres pour les {days} derniers jours.",
    colContractor: "Entrepreneur",
    colContract: "Contrat",
    colValue: "Valeur",
    colDate: "Adjugé le",
    colSource: "Source",
    notDisclosed: "Non divulguée",
    official: "Avis officiel ↗",
    portal: "Portail officiel ↗",
  },
  subs: {
    title: "Recevez les adjudications publiques et les nouveaux contrats par courriel",
    body: "Les membres Trade Pro reçoivent un courriel par jour avec les nouveaux appels d'offres de leur métier et de leur région, y compris les lots de sous-traitance, ainsi que les contrats publics adjugés tout près.",
    cta: "Démarrer Trade Pro — {price} $/mois",
    winners: "Tous les adjudicataires",
  },
  gc: {
    title: "Vous avez décroché un contrat public? Publiez vos lots de sous-traitance gratuitement.",
    steps: [
      "Ouvrez votre contrat dans la liste ci-dessus pour publier des lots qui y sont liés, ou partez de zéro. Lier l'adjudication publique est facultatif.",
      "Publiez un lot par corps de métier : portée, chantier et date limite des prix.",
      "Après une brève vérification, il est mis en ligne, et les entrepreneurs locaux correspondants reçoivent un courriel le jour même de sa publication.",
    ],
    lastStepBoard: "Après une brève vérification, il est mis en ligne sur la plateforme, où les entrepreneurs peuvent le trouver. Les membres Trade Pro à qui il correspond le reçoivent dans leur prochain courriel du matin.",
    free: "Gratuit pour les entrepreneurs. Aucuns frais, aucun contrat, aucun paiement par demande.",
    cta: "Publier un lot de sous-traitance — gratuit",
    more: "Comment ça marche pour les entrepreneurs généraux",
  },
  sources: {
    body: "Les données d'adjudication proviennent d'avis d'adjudication officiels publiés en données ouvertes. Ces contrats ont été octroyés directement par l'acheteur public, et non par l'entremise de PMRFP. La présence d'une entreprise ici ne constitue pas une recommandation et n'implique aucune affiliation avec PMRFP.",
    portalNote: "Toronto et la Nouvelle-Écosse ne publient pas de page par adjudication; ces lignes renvoient donc au portail officiel où l'adjudication a été publiée.",
  },
  links: { hub: "Espace entrepreneurs : qui vient de gagner, par métier" },
  profile: {
    metaTitleOne: "{name} — contrat public remporté{value}",
    metaDescriptionOne: "{name} a remporté un contrat public{worth} octroyé par {issuers}{trades}. Voyez l'adjudication, sa valeur, sa date et l'avis officiel.",
    eyebrow: "Adjudicataire de contrats publics",
    awards: "Contrats remportés",
    colContract: "Contrat",
    colValue: "Valeur",
    colDate: "Adjugé le",
    colNotice: "Avis officiel",
    notice: "Avis ↗",
    portal: "Portail ↗",
    packages: "Lots de sous-traitance pour ces contrats",
    packagesIntro: "Publiés sur PMRFP pour des contrats de la liste ci-dessus.",
    gcTitle: "C'est votre entreprise?",
    gcBody:
      "Publiez gratuitement un lot de sous-traitance pour n'importe lequel de ces contrats. Il affiche le contrat public auquel il se rattache, pour que les sous-traitants sachent que le chantier est réel, et les entrepreneurs locaux correspondants reçoivent un courriel le jour même de sa publication.",
    gcBodyBoard:
      "Publiez gratuitement un lot de sous-traitance pour n'importe lequel de ces contrats. Il affiche le contrat public auquel il se rattache, pour que les sous-traitants sachent que le chantier est réel. Les entrepreneurs peuvent le trouver sur la plateforme, et les membres Trade Pro à qui il correspond le reçoivent dans leur prochain courriel du matin.",
    gcCta: "Publier un lot de sous-traitance — gratuit",
    gcPick: "Ou partez d'un contrat :",
    gcFor: "Publier des lots pour ce contrat",
    listCta: "Inscrire votre entreprise au répertoire, gratuitement",
    open: "Contrats ouverts dans les mêmes métiers",
    hub: "Voir tous les entrepreneurs qui viennent de remporter un contrat public",
  },
};

const es: typeof en = {
  meta: {
    title: "Centro para contratistas: paquetes de subcontratación y quién acaba de ganar obra pública | PMRFP",
    description:
      "Los contratistas generales publican gratis sus paquetes de subcontratación. Los subcontratistas ven qué empresas acaban de ganar contratos públicos de inmuebles en su oficio y provincia, según los avisos oficiales de adjudicación.",
  },
  crumb: "Centro para contratistas",
  title: "Centro para contratistas generales",
  lead: "Donde los contratistas generales encuentran subcontratistas, y los subcontratistas encuentran a los contratistas que acaban de ganar la obra. Hecho con avisos oficiales de adjudicación pública y paquetes publicados de verdad.",
  stats: {
    wins: "contratos públicos adjudicados en los últimos {days} días",
    companies: "empresas los ganaron",
    packages: "paquetes de subcontratación abiertos",
  },
  sec: {
    packages: "Paquetes de subcontratación abiertos",
    wins: "Contratistas que acaban de ganar obra pública",
    gc: "Para contratistas generales",
    subs: "Para subcontratistas",
    sources: "Fuentes",
  },
  packages: {
    intro:
      "Paquetes publicados en PMRFP por contratistas generales, un oficio por paquete. Los contratistas locales que coinciden reciben un correo el mismo día en que se publica cada uno.",
    introBoard:
      "Paquetes publicados en PMRFP por contratistas generales, un oficio por paquete. Los contratistas pueden encontrarlos en el tablero. Los miembros de Trade Pro a quienes les corresponden los reciben en su próximo correo de la mañana.",
    none: "No hay paquetes abiertos en este momento. Cuando un contratista publique uno, aparecerá aquí el día en que se publique.",
    quotesDue: "Cotizaciones hasta el {date}",
    project: "Proyecto: {name}",
    all: "Todos los paquetes del tablero",
  },
  wins: {
    intro:
      "Cada aviso de adjudicación de los últimos {days} días que nombra a una empresa, del más reciente al más antiguo. Un contratista que acaba de ganar un contrato de construcción o mantenimiento puede necesitar subcontratistas. Contáctelo pronto.",
    trade: "Oficio",
    allTrades: "Todos los oficios",
    province: "Provincia",
    allProvinces: "Todas las provincias",
    apply: "Filtrar",
    clear: "Quitar filtros",
    count: { one: "{n} adjudicación", other: "{n} adjudicaciones" },
    range: "{from}–{to} de {n}",
    newer: "← Más recientes",
    older: "Más antiguas →",
    none: "Ninguna adjudicación coincide con estos filtros en los últimos {days} días.",
    colContractor: "Contratista",
    colContract: "Contrato",
    colValue: "Valor",
    colDate: "Adjudicado",
    colSource: "Fuente",
    notDisclosed: "No divulgado",
    official: "Aviso oficial ↗",
    portal: "Portal oficial ↗",
  },
  subs: {
    title: "Reciba adjudicaciones públicas y obra nueva en su correo",
    body: "Los miembros de Trade Pro reciben un correo al día con las nuevas solicitudes y licitaciones de su oficio y su región, incluidos los paquetes de subcontratación, además de los contratos públicos recién adjudicados cerca.",
    cta: "Empezar con Trade Pro — ${price} al mes",
    winners: "Todos los adjudicatarios",
  },
  gc: {
    title: "¿Ganó obra pública? Publique gratis sus paquetes de subcontratación.",
    steps: [
      "Abra su contrato en la lista de arriba para publicar paquetes vinculados a él, o empiece desde cero. Vincular la adjudicación pública es opcional.",
      "Publique un paquete por oficio: alcance, obra y fecha límite de cotizaciones.",
      "Tras una revisión rápida se publica en el tablero, y los contratistas locales que coinciden reciben un correo el mismo día en que se publica.",
    ],
    lastStepBoard: "Tras una revisión rápida se publica en el tablero, donde los contratistas pueden encontrarlo. Los miembros de Trade Pro a quienes les corresponde lo reciben en su próximo correo de la mañana.",
    free: "Gratis para contratistas. Sin tarifas, sin contrato, sin cobros por contacto.",
    cta: "Publicar un paquete de subcontratación — gratis",
    more: "Cómo funciona para contratistas generales",
  },
  sources: {
    body: "Los datos de adjudicación provienen de avisos oficiales de adjudicación publicados como datos abiertos. Estos contratos fueron adjudicados directamente por el comprador público, no a través de PMRFP. Que una empresa figure aquí no constituye un respaldo ni implica ninguna afiliación con PMRFP.",
    portalNote: "Toronto y Nueva Escocia no publican una página por adjudicación, así que esas filas enlazan al portal oficial donde se publicó la adjudicación.",
  },
  links: { hub: "Centro para contratistas: quién acaba de ganar, por oficio" },
  profile: {
    metaTitleOne: "{name} — contrato público ganado{value}",
    metaDescriptionOne: "{name} ganó un contrato público{worth} de {issuers}{trades}. Vea la adjudicación, su valor, fecha y aviso oficial.",
    eyebrow: "Adjudicatario de contratos públicos",
    awards: "Contratos ganados",
    colContract: "Contrato",
    colValue: "Valor",
    colDate: "Adjudicado",
    colNotice: "Aviso oficial",
    notice: "Aviso ↗",
    portal: "Portal ↗",
    packages: "Paquetes de subcontratación para estos contratos",
    packagesIntro: "Publicados en PMRFP para contratos de la lista de arriba.",
    gcTitle: "¿Es su empresa?",
    gcBody:
      "Publique gratis un paquete de subcontratación para cualquiera de estos contratos. Muestra el contrato público al que pertenece, para que los oficios sepan que la obra es real, y los contratistas locales que coinciden reciben un correo el mismo día en que se publica.",
    gcBodyBoard:
      "Publique gratis un paquete de subcontratación para cualquiera de estos contratos. Muestra el contrato público al que pertenece, para que los oficios sepan que la obra es real. Los contratistas pueden encontrarlo en el tablero, y los miembros de Trade Pro a quienes les corresponde lo reciben en su próximo correo de la mañana.",
    gcCta: "Publicar un paquete de subcontratación — gratis",
    gcPick: "O empiece desde un contrato:",
    gcFor: "Publicar paquetes para este contrato",
    listCta: "Incluir su empresa en el directorio, gratis",
    open: "Obra abierta en los mismos oficios",
    hub: "Ver todos los contratistas que acaban de ganar obra pública",
  },
};

export default { en, fr, es };
