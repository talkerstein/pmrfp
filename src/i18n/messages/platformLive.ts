/**
 * The live feed (/platform/feed): real open tenders, real contract awards and
 * real building permits for the visitor's country, from public sources. No
 * sample data and no made-up counts: every number on the page comes from the
 * data. Placeholders: {country} {ago} {date} {winner} {contractor} {work}
 * {city} {n}.
 */
const en = {
  metaTitle: "Live feed",
  live: "Live",
  note: "Real tenders, contract wins and building permits in {country}, from public sources. Tenders update daily, permits weekly.",
  show: { label: "Show", all: "All", tenders: "New tenders", closing: "Closing soon", winners: "Contract wins", permits: "Building permits" },
  trades: "Open tenders by trade",
  closingRing: "This week",
  tender: {
    newTag: "New tender",
    tag: "Open tender",
    posted: "Posted {ago}",
    noDate: "No closing date",
    closesToday: "Closes today",
    closesTomorrow: "Closes tomorrow",
    left: { one: "{n} day left", other: "{n} days left" },
    open: "Open tender",
  },
  award: {
    tag: "Contract won",
    line: "{winner} won this contract",
    wonNoValue: "Won this contract. Value not disclosed.",
    awarded: "Awarded {date}",
    seeNotice: "See the contract",
    seeWins: "All their wins",
  },
  permit: {
    tag: "Building permit",
    line: "{contractor} pulled a permit",
    work: "{work} in {city}",
    city: "In {city}",
    issued: "Issued {ago}",
    seeCity: "{city} permits",
  },
  ago: { today: "today", yesterday: "yesterday", days: "{n} days ago" },
  rail: { closing: "Closing soon", now: "Right now in {country}", seeClosing: "Everything closing soon", none: "No tender closes this week." },
  empty: "Nothing here yet. Check back after the next update.",
  end: { t: "You're caught up.", d: "New tenders, wins and permits land here as the sources publish them.", board: "See every open tender", join: "Create a free account" },
  sources: "Sources",
};

const fr: typeof en = {
  metaTitle: "Fil en direct",
  live: "En direct",
  note: "{country} : vrais appels d'offres, contrats octroyés et permis de bâtir, de sources publiques. Appels d'offres mis à jour chaque jour, permis chaque semaine.",
  show: { label: "Afficher", all: "Tout", tenders: "Nouveaux appels d'offres", closing: "Ferment bientôt", winners: "Contrats octroyés", permits: "Permis de bâtir" },
  trades: "Appels d'offres ouverts par métier",
  closingRing: "Cette semaine",
  tender: {
    newTag: "Nouvel appel d'offres",
    tag: "Appel d'offres ouvert",
    posted: "Publié {ago}",
    noDate: "Sans date de clôture",
    closesToday: "Ferme aujourd'hui",
    closesTomorrow: "Ferme demain",
    left: { one: "{n} jour restant", other: "{n} jours restants" },
    open: "Voir l'appel d'offres",
  },
  award: {
    tag: "Contrat octroyé",
    line: "{winner} a remporté ce contrat",
    wonNoValue: "A remporté ce contrat. Valeur non divulguée.",
    awarded: "Octroyé le {date}",
    seeNotice: "Voir le contrat",
    seeWins: "Tous ses contrats",
  },
  permit: {
    tag: "Permis de bâtir",
    line: "{contractor} a obtenu un permis",
    work: "{work} à {city}",
    city: "À {city}",
    issued: "Délivré {ago}",
    seeCity: "Permis à {city}",
  },
  ago: { today: "aujourd'hui", yesterday: "hier", days: "il y a {n} jours" },
  rail: { closing: "Ferment bientôt", now: "En ce moment : {country}", seeClosing: "Tout ce qui ferme bientôt", none: "Aucun appel d'offres ne ferme cette semaine." },
  empty: "Rien ici pour l'instant. Revenez après la prochaine mise à jour.",
  end: { t: "Vous êtes à jour.", d: "Les nouveaux appels d'offres, contrats et permis arrivent ici dès que les sources les publient.", board: "Voir tous les appels d'offres ouverts", join: "Créer un compte gratuit" },
  sources: "Sources",
};

const es: typeof en = {
  metaTitle: "Actividad en vivo",
  live: "En vivo",
  note: "Licitaciones, contratos adjudicados y permisos de construcción reales en {country}, de fuentes públicas. Las licitaciones se actualizan cada día y los permisos cada semana.",
  show: { label: "Mostrar", all: "Todo", tenders: "Licitaciones nuevas", closing: "Cierran pronto", winners: "Contratos ganados", permits: "Permisos de construcción" },
  trades: "Licitaciones abiertas por oficio",
  closingRing: "Esta semana",
  tender: {
    newTag: "Licitación nueva",
    tag: "Licitación abierta",
    posted: "Publicada {ago}",
    noDate: "Sin fecha de cierre",
    closesToday: "Cierra hoy",
    closesTomorrow: "Cierra mañana",
    left: { one: "Queda {n} día", other: "Quedan {n} días" },
    open: "Ver licitación",
  },
  award: {
    tag: "Contrato ganado",
    line: "{winner} ganó este contrato",
    wonNoValue: "Ganó este contrato. Valor no divulgado.",
    awarded: "Adjudicado el {date}",
    seeNotice: "Ver el contrato",
    seeWins: "Todos sus contratos",
  },
  permit: {
    tag: "Permiso de construcción",
    line: "{contractor} obtuvo un permiso",
    work: "{work} en {city}",
    city: "En {city}",
    issued: "Emitido {ago}",
    seeCity: "Permisos en {city}",
  },
  ago: { today: "hoy", yesterday: "ayer", days: "hace {n} días" },
  rail: { closing: "Cierran pronto", now: "Ahora mismo en {country}", seeClosing: "Todo lo que cierra pronto", none: "Ninguna licitación cierra esta semana." },
  empty: "Todavía no hay nada aquí. Vuelva después de la próxima actualización.",
  end: { t: "Está al día.", d: "Las licitaciones, contratos y permisos nuevos llegan aquí cuando las fuentes los publican.", board: "Ver todas las licitaciones abiertas", join: "Crear una cuenta gratis" },
  sources: "Fuentes",
};

const platformLive = { en, fr, es };
export default platformLive;
