/**
 * The PMRFP plugin for Claude and ChatGPT, on our own pages: the page where a
 * member says yes or no (/connect/assistant), the card in Settings, the line
 * on My bids and the part of the privacy policy. Server namespace.
 *
 * Rules these strings keep:
 *  - say plainly what the app gets to read, prices and notes included, and
 *    where that goes, before anyone presses Allow;
 *  - never promise that it submits, sends or posts anything. It can't.
 *
 * Placeholders: {app} (Claude, ChatGPT), {company}, {email}, {host}, {date}.
 */
const en = {
  allow: {
    meta: "Connect to PMRFP",
    title: "Connect {app} to {company}?",
    as: "You're signed in as {email}.",
    can: "{app} will be able to",
    canDo: [
      "read your company's name, trades and areas, your saved jobs, and your Bid Rooms with your prices and notes",
      "save a job, move it to another stage, set your price, tick your checklist and add to your notes",
    ],
    cannot: "It can't submit a bid, send an email or post a job.",
    goesTo: "What it reads goes to {app}, under the settings of your account there. You can disconnect it at any time in PMRFP, under Settings.",
    /** It names what is right, their own app, because a member who came from claude.ai or from our own button came by a website too. */
    careful: "If anything but your own {app} brought you here, like a link in an email, a chat or a website, press No. Allow would let whoever made that link read your prices and notes.",
    local: "This connects a program on this computer.",
    /** The box to tick before Allow. */
    mine: "I pressed Connect in my own {app} just now.",
    answerTo: "Your answer goes to {host}.",
    yes: "Allow",
    no: "No",
    later: "PMRFP couldn't check your account just now, so nothing was connected. Try again in a minute.",
  },
  nothing: { title: "Nothing to connect", body: "Go back to Claude or ChatGPT and press Connect again. A request is good for ten minutes, and a newer one takes its place." },
  refused: { title: "PMRFP can't connect this app right now", body: "That's on our side, so pressing Connect again won't help. Nothing was connected." },
  wrongLogin: {
    title: "This login can't be connected",
    body: "It takes a trade or supplier login that belongs to one company. You're signed in as {email}.",
  },
  otherLogin: "Use another login",
  closed: { title: "Not available yet", body: "The PMRFP plugin isn't open to {company} yet. Nothing was connected." },
  /** For a company without Trade Pro, on the Allow page and in Settings. */
  free: "Without Trade Pro it can read your bids, find jobs that fit you and save a job. Past prices, and changes to your stage, price, checklist or notes, are part of Trade Pro.",
  settings: {
    title: "Claude and ChatGPT",
    body: "Ask your own assistant what you're bidding on, what closes this week or what similar work sold for, and have it save a job, set your price or add a note.",
    connected: "Connected on {date}.",
    used: "Last used on {date}.",
    unused: "Not used yet.",
    disconnect: "Disconnect",
    disconnectNamed: "Disconnect {app}, connected on {date}",
    failed: "We couldn't confirm that. If it's still listed here, press Disconnect again.",
    unknown: "We couldn't check what's connected right now. Try again in a minute.",
    add: "Add to Claude",
    newTab: "opens in a new tab",
    /** The button's name is ChatGPT's own, in every language. */
    chatgpt: "For ChatGPT, on a computer: open Plugins, press +, choose \u201cAdd custom MCP server\u201d and paste this address:",
    chatgptPlans: "Not every ChatGPT plan has that button.",
    stays: "Signing out of PMRFP doesn't disconnect it. Disconnect does, and so does a new password.",
  },
  myBids: {
    offer: "You can ask Claude or ChatGPT about these bids.",
    offerLink: "Connect it in Settings",
    fresh: "{app} was connected to your bids on {date}.",
    notYou: "Wasn't that you?",
    freshLink: "Disconnect it in Settings",
  },
  privacy: {
    title: "If You Connect Claude or ChatGPT",
    body: [
      "You can connect your own Claude or ChatGPT account to PMRFP. When you ask it about your bids, we send it what it needs to answer: your company's name, its trades and areas, whether it has Trade Pro, your saved jobs, your Bid Rooms (stage, whether you're bidding, price, checklist and notes), and what is public about those jobs. It can also change your saved jobs and your Bid Rooms when you ask it to.",
      "Anthropic (Claude) or OpenAI (ChatGPT) then holds what it received under its own privacy policy and your settings there, which may be outside Canada.",
      "We keep which app is connected, when you connected it, the last day it was used and in which weeks. We don't keep what you asked it. You can disconnect it at any time under Settings, and from then on it can't reach your account.",
    ],
  },
};

const fr: typeof en = {
  allow: {
    meta: "Connexion à PMRFP",
    title: "Connecter {app} à {company}?",
    as: "Vous êtes connecté avec le compte {email}.",
    can: "{app} pourra",
    canDo: [
      "lire le nom, les métiers et les secteurs de votre entreprise, vos appels d'offres enregistrés et vos espaces soumission, avec vos prix et vos notes",
      "enregistrer un appel d'offres, changer son étape, inscrire votre prix, cocher votre liste et ajouter à vos notes",
    ],
    cannot: "Il ne peut ni déposer une soumission, ni envoyer un courriel, ni publier une demande.",
    goesTo: "Ce qu'il lit est transmis à {app}, selon les réglages de votre compte là-bas. Vous pouvez le déconnecter en tout temps dans PMRFP, sous Paramètres.",
    careful: "Si autre chose que votre propre {app} vous a mené ici, comme un lien dans un courriel, un clavardage ou un site web, appuyez sur Non. Autoriser permettrait à la personne qui a créé ce lien de lire vos prix et vos notes.",
    local: "Ceci connecte un programme sur cet ordinateur.",
    mine: "Je viens d'appuyer sur «\u00a0Connecter\u00a0» dans mon propre {app}.",
    answerTo: "Votre réponse est envoyée à {host}.",
    yes: "Autoriser",
    no: "Non",
    later: "PMRFP n'a pas pu vérifier votre compte à l'instant, donc rien n'a été connecté. Réessayez dans une minute.",
  },
  nothing: { title: "Rien à connecter", body: "Retournez dans Claude ou ChatGPT et appuyez de nouveau sur «\u00a0Connecter\u00a0». Une demande est valide pendant dix minutes, et une plus récente prend sa place." },
  refused: { title: "PMRFP ne peut pas connecter cette application pour le moment", body: "Le problème est de notre côté\u00a0: appuyer de nouveau sur «\u00a0Connecter\u00a0» n'y changera rien. Rien n'a été connecté." },
  wrongLogin: {
    title: "Ce compte ne peut pas être connecté",
    body: "Il faut un compte d'entrepreneur ou de fournisseur rattaché à une seule entreprise. Vous êtes connecté avec le compte {email}.",
  },
  otherLogin: "Utiliser un autre compte",
  closed: { title: "Pas encore disponible", body: "Le module PMRFP n'est pas encore offert à {company}. Rien n'a été connecté." },
  free: "Sans Trade Pro, il peut lire vos soumissions, trouver des appels d'offres qui vous conviennent et en enregistrer. Les prix passés, ainsi que les changements à l'étape, au prix, à la liste ou aux notes, font partie de Trade Pro.",
  settings: {
    title: "Claude et ChatGPT",
    body: "Demandez à votre propre assistant sur quoi vous soumissionnez, ce qui ferme cette semaine ou ce que des travaux semblables ont coûté. Il peut aussi enregistrer un appel d'offres, inscrire votre prix ou ajouter une note.",
    connected: "Connecté le {date}.",
    used: "Utilisé pour la dernière fois le {date}.",
    unused: "Pas encore utilisé.",
    disconnect: "Déconnecter",
    disconnectNamed: "Déconnecter {app}, connecté le {date}",
    failed: "Nous n'avons pas pu le confirmer. S'il figure encore ici, appuyez de nouveau sur Déconnecter.",
    unknown: "Nous n'avons pas pu vérifier ce qui est connecté. Réessayez dans une minute.",
    add: "Ajouter à Claude",
    newTab: "s'ouvre dans un nouvel onglet",
    chatgpt: "Pour ChatGPT, sur un ordinateur\u00a0: ouvrez Plugins, appuyez sur +, choisissez «\u00a0Add custom MCP server\u00a0» et collez cette adresse\u00a0:",
    chatgptPlans: "Ce bouton n'existe pas dans tous les forfaits ChatGPT.",
    stays: "Fermer votre session PMRFP ne le déconnecte pas. Déconnecter le fait, tout comme un nouveau mot de passe.",
  },
  myBids: {
    offer: "Vous pouvez interroger Claude ou ChatGPT sur ces soumissions.",
    offerLink: "Le connecter dans Paramètres",
    fresh: "{app} a été connecté à vos soumissions le {date}.",
    notYou: "Ce n'était pas vous?",
    freshLink: "Le déconnecter dans Paramètres",
  },
  privacy: {
    title: "Si vous connectez Claude ou ChatGPT",
    body: [
      "Vous pouvez connecter votre propre compte Claude ou ChatGPT à PMRFP. Quand vous l'interrogez sur vos soumissions, nous lui transmettons ce qu'il lui faut pour répondre\u00a0: le nom de votre entreprise, ses métiers et ses secteurs, si elle a Trade Pro, vos appels d'offres enregistrés, vos espaces soumission (étape, décision de soumissionner ou non, prix, liste et notes) et ce qui est public à leur sujet. Il peut aussi modifier vos appels d'offres enregistrés et vos espaces soumission quand vous le lui demandez.",
      "Anthropic (Claude) ou OpenAI (ChatGPT) conserve ensuite ce qui a été reçu selon sa propre politique de confidentialité et vos réglages là-bas, possiblement à l'extérieur du Canada.",
      "Nous conservons quelle application est connectée, la date de la connexion, le dernier jour où elle a été utilisée et pendant quelles semaines. Nous ne conservons pas ce que vous lui avez demandé. Vous pouvez la déconnecter en tout temps sous Paramètres; dès ce moment, elle n'a plus accès à votre compte.",
    ],
  },
};

const es: typeof en = {
  allow: {
    meta: "Conectar con PMRFP",
    title: "¿Conectar {app} con {company}?",
    as: "Ha iniciado sesión como {email}.",
    can: "{app} podrá",
    canDo: [
      "leer el nombre, los oficios y las zonas de su empresa, sus trabajos guardados y sus espacios de oferta, con sus precios y notas",
      "guardar un trabajo, cambiar su etapa, poner su precio, marcar su lista y agregar a sus notas",
    ],
    cannot: "No puede presentar una oferta, enviar un correo ni publicar un trabajo.",
    goesTo: "Lo que lee llega a {app}, según los ajustes de su cuenta allí. Puede desconectarlo en cualquier momento en PMRFP, en Configuración.",
    careful: "Si lo trajo aquí algo que no sea su propio {app}, como un enlace en un correo, un chat o un sitio web, pulse No. Permitir dejaría que quien creó ese enlace lea sus precios y notas.",
    local: "Esto conecta un programa de esta computadora.",
    mine: "Acabo de pulsar «Conectar» en mi propio {app}.",
    answerTo: "Su respuesta se envía a {host}.",
    yes: "Permitir",
    no: "No",
    later: "PMRFP no pudo comprobar su cuenta ahora mismo, así que no se conectó nada. Inténtelo de nuevo en un minuto.",
  },
  nothing: { title: "Nada que conectar", body: "Vuelva a Claude o ChatGPT y pulse «Conectar» de nuevo. Una solicitud vale diez minutos, y una más nueva ocupa su lugar." },
  refused: { title: "PMRFP no puede conectar esta aplicación por ahora", body: "El problema es nuestro, así que pulsar «Conectar» de nuevo no servirá. No se conectó nada." },
  wrongLogin: {
    title: "Esta cuenta no se puede conectar",
    body: "Hace falta una cuenta de contratista o proveedor que pertenezca a una sola empresa. Ha iniciado sesión como {email}.",
  },
  otherLogin: "Usar otra cuenta",
  closed: { title: "Todavía no disponible", body: "El complemento de PMRFP todavía no está abierto para {company}. No se conectó nada." },
  free: "Sin Trade Pro puede leer sus ofertas, buscar trabajos que le convengan y guardar un trabajo. Los precios anteriores, y los cambios de etapa, precio, lista o notas, son parte de Trade Pro.",
  settings: {
    title: "Claude y ChatGPT",
    body: "Pregunte a su propio asistente en qué está ofertando, qué cierra esta semana o cuánto costaron trabajos similares. También puede guardar un trabajo, poner su precio o agregar una nota.",
    connected: "Conectado el {date}.",
    used: "Usado por última vez el {date}.",
    unused: "Todavía sin usar.",
    disconnect: "Desconectar",
    disconnectNamed: "Desconectar {app}, conectado el {date}",
    failed: "No pudimos confirmarlo. Si todavía aparece aquí, pulse Desconectar de nuevo.",
    unknown: "No pudimos comprobar qué está conectado. Inténtelo de nuevo en un minuto.",
    add: "Agregar a Claude",
    newTab: "se abre en una pestaña nueva",
    chatgpt: "Para ChatGPT, en una computadora: abra Plugins, pulse +, elija «Add custom MCP server» y pegue esta dirección:",
    chatgptPlans: "No todos los planes de ChatGPT tienen ese botón.",
    stays: "Cerrar sesión en PMRFP no lo desconecta. Desconectar sí, y también una contraseña nueva.",
  },
  myBids: {
    offer: "Puede preguntar a Claude o ChatGPT por estas ofertas.",
    offerLink: "Conectarlo en Configuración",
    fresh: "{app} se conectó con sus ofertas el {date}.",
    notYou: "¿No fue usted?",
    freshLink: "Desconectarlo en Configuración",
  },
  privacy: {
    title: "Si conecta Claude o ChatGPT",
    body: [
      "Puede conectar su propia cuenta de Claude o ChatGPT con PMRFP. Cuando le pregunta por sus ofertas, le enviamos lo que necesita para responder: el nombre de su empresa, sus oficios y zonas, si tiene Trade Pro, sus trabajos guardados, sus espacios de oferta (etapa, si va a ofertar, precio, lista y notas) y lo que es público sobre esos trabajos. También puede cambiar sus trabajos guardados y sus espacios de oferta cuando usted se lo pide.",
      "Anthropic (Claude) u OpenAI (ChatGPT) conserva después lo recibido según su propia política de privacidad y los ajustes de su cuenta allí, posiblemente fuera de Canadá.",
      "Guardamos qué aplicación está conectada, cuándo la conectó, el último día que se usó y en qué semanas. No guardamos lo que le preguntó. Puede desconectarla en cualquier momento en Configuración; desde entonces ya no tiene acceso a su cuenta.",
    ],
  },
};

const assistant = { en, fr, es };
export default assistant;
