/**
 * PMRFP staff desks and the conversations they start (pure part).
 *
 * The topics are ones that property managers, condo owners, landlords and
 * trades already discuss in public groups. The posts are our own words: no
 * member is quoted and no story is made up.
 *
 * Rules, tested in test/d1-api/house-threads.test.ts:
 *  - every desk has PMRFP in its name, says it is staff in its bio, and is
 *    stored with is_staff = 1, so it always shows the staff badge;
 *  - desks start threads only: no replies to each other, votes or ratings;
 *  - the database stamps the real posting time (never backdated).
 * The DB side lives in house-threads-server.ts.
 */
import { createHash } from "node:crypto";
import type { ForumCategorySlug } from "./categories";
import { TRADES_DESK_THREADS } from "./house-threads-trades";
import { normalizeBody, normalizeTitle, slugify, wordCount } from "./text";

export const HOUSE_KEY_PREFIX = "house:";

export const HOUSE_DESKS = {
  pm: { handle: "pmrfp_pm_desk", name: "PMRFP Property Manager Desk", bio: "PMRFP staff account. We start conversations about running buildings: vendors, work orders, turnovers and owners." },
  condo: { handle: "pmrfp_condo_desk", name: "PMRFP Condo Desk", bio: "PMRFP staff account. We start conversations for condo boards, owners and condo managers." },
  landlord: { handle: "pmrfp_landlord_desk", name: "PMRFP Landlord Desk", bio: "PMRFP staff account. We start conversations for small landlords. General discussion, not legal advice." },
  trades: { handle: "pmrfp_trades_desk", name: "PMRFP Trades Desk", bio: "PMRFP staff account. We start conversations about running a trade business: pricing, crews, clients and getting paid." },
  bids: { handle: "pmrfp_bids_desk", name: "PMRFP Bids Desk", bio: "PMRFP staff account. We start conversations about quotes, tenders and scopes of work." },
  winter: { handle: "pmrfp_winter_desk", name: "PMRFP Winter Desk", bio: "PMRFP staff account. We start conversations about snow, ice, heat and winter emergencies." },
  quebec: { handle: "pmrfp_quebec", name: "PMRFP Québec", bio: "Compte du personnel de PMRFP. Nous lançons des discussions pour les gestionnaires et entrepreneurs du Québec." },
} as const;

export type HouseDesk = keyof typeof HOUSE_DESKS;

export interface HouseThread {
  /** Permanent: the key stops a thread being posted twice. */
  key: string;
  desk: HouseDesk;
  room: ForumCategorySlug;
  title: string;
  body: string;
}

const t = (key: string, desk: HouseDesk, room: ForumCategorySlug, title: string, body: string): HouseThread => ({ key, desk, room, title, body });

export const HOUSE_THREADS: readonly HouseThread[] = [
  // Property managers
  t("pm-1", "pm", "property-managers", "How old is your oldest open work order right now?", "Be honest. Every portfolio has one that everybody is a little embarrassed about.\n\nWhat is it, how long has it been open, and what is it actually waiting on: a part, a vendor, an owner's approval, or nobody remembering it?"),
  t("pm-2", "pm", "property-managers", "Vendor says \"I'll get back to you\" and disappears. What's your next move?", "Some managers call twice and move on. Others wait because the vendor is good when they finally show up.\n\nHow long do you give a vendor before you call the next one? And has anything actually fixed it, like a response time written into the agreement?"),
  t("pm-3", "pm", "property-managers", "What counts as a real after-hours emergency in your buildings?", "No heat in January, yes. A dripping tap at 11 p.m., probably not. The arguments are all in the middle.\n\nWhere do you draw the line, who makes the call at 2 a.m., and do tenants have that list in writing?"),
  t("pm-4", "pm", "property-managers", "What's the hardest part of turning a unit over in three days?", "Cleaner cancels, paint isn't dry, the old tenant left a couch, and the new one has a truck booked.\n\nWhich step breaks your schedule most often? If you have an order that works (junk, repairs, paint, floors, clean), post it."),
  t("pm-5", "pm", "property-managers", "Three quotes, three different scopes. How do you compare them?", "One includes disposal, one excludes permits, and one is a single number in a text message.\n\nDo you send everyone the same form, go back and ask questions, or just go with the vendor you trust? What do you show the owner?"),
  t("pm-6", "pm", "property-managers", "What do you do when a good vendor's insurance certificate has expired?", "The job is urgent, the vendor is reliable, and the certificate in your file ran out last month.\n\nDo you hold the work, or let them start and chase the paper? How do you keep track of the dates today: software, a spreadsheet, or memory?"),
  t("pm-7", "pm", "property-managers", "How many doors is too many for one manager?", "The number people give depends on the building, the tenants and how much help there is in the office.\n\nHow many do you look after, what type, and at what point did things start slipping?"),
  t("pm-8", "pm", "property-managers", "Which property management software would you never go back to, and why?", "Name what you use, what you left, and the one thing that made you switch.\n\nWe're most interested in the maintenance side: does your vendor actually use it, or do you still end up texting them? If you work for a software company, please say so in your reply."),
  t("pm-9", "pm", "property-managers", "In-house maintenance or outside vendors: where's the break-even?", "In-house is quicker for the small stuff. Outside vendors mean no payroll when it's quiet.\n\nWhat do you keep in-house, what do you always send out, and what made you change your mind?"),
  t("pm-10", "pm", "property-managers", "What do you wish owners understood about maintenance costs?", "The owner wants the building looked after. The owner also wants to know why a plumber costs that much on a Sunday.\n\nWhat explanation has worked for you? Do you set a spending limit you can approve without calling them?"),

  // Condo boards and owners
  t("co-1", "condo", "condo-boards", "How much should owners be able to see before a board signs a big contract?", "Some boards share every quote. Others only announce the winner. Both have reasons.\n\nIf you're an owner, what would you want to see? If you're on a board, what do you share and what do you hold back?"),
  t("co-2", "condo", "condo-boards", "Has your board ever regretted taking the lowest bid?", "The low bid is easy to defend on the night you sign. It's harder to defend two years later if the work has to be redone.\n\nWhat was the job, and what would you check next time?"),
  t("co-3", "condo", "condo-boards", "Special assessment or higher monthly fees: which would you choose?", "The money has to come from somewhere. One hurts once, the other hurts a little every month.\n\nWhat did your building do, how was it explained to owners, and would you do it the same way again?"),
  t("co-4", "condo", "condo-boards", "What makes you trust your condo manager? What makes you stop?", "Quick answers, clear numbers, admitting a mistake. Or the opposite.\n\nWithout naming anyone: what is the one thing a manager does that earns trust with your board or your owners?"),
  t("co-5", "condo", "condo-boards", "Nobody wants to join the board. How did you get people to step up?", "The same three people have done it for years, and they're tired.\n\nWhat worked in your building: smaller committees, shorter meetings, asking people directly?"),
  t("co-6", "condo", "condo-boards", "A board member's friend bids on the job. What should happen next?", "It might be the best price. It can also look terrible, even if everyone acts fairly.\n\nWhat does your board do? Declare it, leave the room for the vote, or rule the bid out?"),
  t("co-7", "condo", "condo-boards", "How do you keep a big building project from turning owners against the board?", "Months of noise, scaffolding and dust, then a bill.\n\nWhat kept people calm in your building: weekly emails, a meeting before the start, one person to call? What made it worse?"),
  t("co-8", "condo", "condo-boards", "When did you last re-tender your cleaning, landscaping or elevator contract?", "Contracts that renew themselves are easy to forget. Switching is also a lot of work.\n\nHow often does your board go back to market, and did it save money or just change the name on the truck?"),

  // Small landlords
  t("la-1", "landlord", "ontario", "Ontario landlords: what do you keep in your file from day one?", "When a dispute comes up, the dates and photos matter more than anyone's memory.\n\nWhat do you keep for every tenancy, and what do you wish you had kept the last time something went wrong? General discussion, not legal advice. Leave out names and addresses."),
  t("la-2", "landlord", "ontario", "Rent is five days late. What's your first message?", "Some landlords send a friendly reminder. Others go straight to the formal notice.\n\nWhat do you do first, and has it changed over the years? Please don't post anything that identifies a tenant. This is a discussion, not legal advice."),
  t("la-3", "landlord", "property-managers", "Your best tenant wants a big upgrade. Do you say yes?", "They pay on time and look after the place. Now they'd like a new kitchen floor or a dishwasher.\n\nHow do you decide? What have you done to keep a good tenant that turned out to be worth it?"),
  t("la-4", "landlord", "property-managers", "What repair do you always do yourself, and which one did you regret trying?", "Most small landlords have a list of jobs they handle and one story about a job they shouldn't have touched.\n\nWhat's on your list, and where do you stop and call a licensed trade?"),
  t("la-5", "landlord", "prairies", "Prairie landlords: how do you find a handyman who shows up?", "Small jobs are the hardest to place. Too small for a contractor, too many to do yourself.\n\nHow did you find yours in Manitoba or Saskatchewan, and what keeps them coming back? Fair pay on small jobs, steady work, something else?"),
  t("la-6", "landlord", "property-managers", "Move-out cleaning: what's fair to expect?", "One person's \"clean\" is another person's four hours of work.\n\nDo you give tenants a checklist? Do you book your own cleaner every time no matter what? Tell us what stopped the arguments."),
  t("la-7", "landlord", "property-managers", "When did you decide to hire a property manager, or fire one?", "The fee feels like a lot until the third late-night call in a week.\n\nWhat pushed you either way, and what would you ask a manager before signing now?"),

  // Trades
  t("tr-1", "trades", "pricing-estimating", "Do you charge for estimates? Tell us how it went.", "Free estimates bring in more calls. They also bring in people collecting prices for fun.\n\nIf you charge, how much, and do you credit it back? If you don't, how do you spot a time-waster before you drive out there?"),
  t("tr-2", "trades", "getting-paid", "How much deposit do you ask for, and what do clients say?", "Too low and you're paying for their materials. Too high and they get nervous.\n\nWhat's your number, does it change with job size, and how do you explain it? Rules differ by province, so say where you work."),
  t("tr-3", "trades", "getting-paid", "What finally got your slowest payer to pay?", "A phone call, stopping work, a lien, or a very polite email to the right person in accounts payable.\n\nNo company names please, but what worked? And would you take another job from them?"),
  t("tr-4", "trades", "running-the-business", "Your worker wants cash. How do you handle that conversation?", "It comes up in trade groups all the time, usually from small shops hiring help for a few days.\n\nHow do you explain payroll, injury coverage and why it matters without losing a good worker? For the tax rules themselves, ask your accountant."),
  t("tr-5", "trades", "running-the-business", "What's the first hire that actually made your life easier?", "A helper, an estimator, a bookkeeper, or someone to answer the phone.\n\nWho was it, when did you do it, and would you do it in the same order again?"),
  t("tr-6", "trades", "general-contractors", "GCs: what makes you call a sub back for the next job?", "Price gets a sub in once. Something else gets them the second call.\n\nWhat is it for you? And subs, what makes you want to work for a GC again, or never again?"),
  t("tr-7", "trades", "finding-work", "Paid leads: worth it, or a waste of money?", "Some shops built their business on them. Others paid for the same lead as five competitors.\n\nWhat did you pay, how many turned into jobs, and what do you use now?"),
  t("tr-8", "trades", "break-room", "What's the strangest thing you've found behind a wall?", "Newspapers, bottles, wiring that should not have worked, wiring that did not work.\n\nWhat was it, and did you leave it there?"),
  t("tr-9", "trades", "tools-gear", "Which tool did you buy cheap and regret, and which one was worth every dollar?", "One of each. Tell us the trade you're in and how long the good one has lasted."),
  t("tr-10", "trades", "cleaning-janitorial", "Cleaners: how do you price a building you've only seen once?", "Square footage gets you close. Washrooms, garbage and how people treat the place do the rest.\n\nWhat do you look at on the walk-through, and what has burned you after signing?"),
  t("tr-11", "trades", "pricing-estimating", "A client wants 15% off. What do you say?", "Drop the price, drop part of the work, or walk away.\n\nWhat's your actual line? Word for word if you have one that works."),

  // Bids and quotes
  t("bi-1", "bids", "finding-work", "What makes you delete a quote request without replying?", "No photos, no address, \"need it ASAP\", or \"just a rough price\".\n\nTrades: what are your red flags? Property managers read this forum too, so this is a chance to tell them."),
  t("bi-2", "bids", "finding-work", "What should every quote request include? Let's build the list together.", "Our start: photos, the address or area, access hours, who approves the work, and the date you need the price.\n\nWhat's missing? Tell us your trade so we can see what changes from one to the next."),
  t("bi-3", "bids", "finding-work", "Do you ever bid public tenders? What stopped you if you don't?", "Paperwork, bonding, insurance limits, or feeling like the winner was already picked.\n\nIf you do bid them, what was your first win and how many did you lose before it?"),
  t("bi-4", "bids", "pricing-estimating", "Have you ever won a job and wished you hadn't?", "You got the call, celebrated, and then found what you missed in the drawings.\n\nWhat was it, and what do you check now before you send a price?"),
  t("bi-5", "bids", "property-managers", "How many quotes do you really get for a small repair?", "The policy might say three. The leak says now.\n\nAt what dollar amount do you start asking for more than one price, and who set that number?"),
  t("bi-6", "bids", "general-contractors", "Do you tell the losing bidders why they lost?", "Most bidders never hear back. Some buyers worry a reason will start an argument.\n\nBuyers, what do you send? Bidders, what would you want to know?"),
  t("bi-7", "bids", "alberta", "Alberta condo boards: how do you find enough bidders outside Calgary and Edmonton?", "Three comparable quotes are a lot harder when the nearest contractor is an hour away.\n\nDo you pay for travel, bundle jobs together, or plan further ahead? What has worked?"),

  // Winter
  t("wi-1", "winter", "landscaping-snow", "Per push, per event or flat for the season: which snow contract wins?", "Flat is easy to budget. Per push feels fair in a light winter and awful in a heavy one.\n\nSay which side you're on, contractor or property, and what you signed this year."),
  t("wi-2", "winter", "landscaping-snow", "Who decides when to salt?", "The contractor, the property manager, or whoever slips first.\n\nIs there a trigger in your agreement, like a temperature or an amount of snow? How do you prove a visit happened: photos, GPS, a log?"),
  t("wi-3", "winter", "ontario", "Ontario landlords: who shovels at your place, you or the tenant?", "This one starts arguments every winter, especially in duplexes and basement units with a shared walkway.\n\nWhat's your setup, and does it hold up when it snows at 3 a.m.? Discussion only. For your legal duties, check with a professional."),
  t("wi-4", "winter", "hvac-mechanical", "No heat calls: what turns out to be the problem most often?", "HVAC techs, what do you find first on a cold night? Property managers, what do you check before you call?\n\nLet's make a short list that saves someone an after-hours visit. Never open or work on gas equipment yourself."),
  t("wi-5", "winter", "plumbing", "Which spot in your building freezes first every year?", "Garage lines, the stairwell radiator, the hose bib nobody drained.\n\nWhere is it, and what finally fixed it: insulation, heat trace, or moving the pipe?"),

  // Québec
  t("qc-1", "quebec", "quebec", "Déneigement au Québec : à quel moment signez-vous votre contrat ?", "Certains signent en été pour garder leur entrepreneur. D'autres attendent les prix de l'automne.\n\nQuand signez-vous, et qu'est-ce que vous exigez par écrit : délai après la fin de la neige, épandage, photos de passage ?"),
  t("qc-2", "quebec", "quebec", "Trois soumissions, trois portées différentes : comment les comparez-vous ?", "L'une inclut la disposition des débris, l'autre exclut le permis, et la troisième tient en une ligne.\n\nGestionnaires et syndicats : envoyez-vous le même formulaire à tous ? Entrepreneurs : qu'est-ce qui manque le plus souvent dans les demandes ?"),
  t("qc-3", "quebec", "quebec", "Entrepreneurs : facturez-vous vos soumissions ?", "Une soumission gratuite attire plus d'appels, mais aussi des gens qui veulent seulement comparer des prix.\n\nSi vous facturez la visite, comment l'expliquez-vous au client ? Sinon, comment repérez-vous ceux qui ne sont pas sérieux ?"),
  t("qc-4", "quebec", "quebec", "Quel dépôt demandez-vous avant de commencer les travaux ?", "Trop bas, vous financez les matériaux du client. Trop haut, il s'inquiète.\n\nQuel est votre pourcentage, et change-t-il selon la taille du chantier ?"),
  t("qc-5", "quebec", "quebec", "Syndicats de copropriété : avez-vous déjà regretté le plus bas prix ?", "Le plus bas prix est facile à défendre le soir du vote. C'est plus difficile deux ans plus tard, s'il faut recommencer.\n\nC'était pour quels travaux, et que vérifieriez-vous la prochaine fois ?"),
  t("qc-6", "quebec", "quebec", "Gestionnaires : combien de portes par personne, c'est trop ?", "Tout dépend des immeubles, des locataires et de l'aide au bureau.\n\nCombien en gérez-vous, et à quel moment les choses ont-elles commencé à vous échapper ?"),
  t("qc-7", "quebec", "quebec", "Comment trouvez-vous de la main-d'œuvre en ce moment ?", "Bouche à oreille, écoles, annonces, anciens collègues.\n\nQu'est-ce qui fonctionne dans votre métier et votre région ? Et qu'est-ce qui fait rester les bons employés ?"),
  t("qc-8", "quebec", "quebec", "Le 1er juillet approche toujours trop vite : comment préparez-vous les déménagements ?", "Ménage, peinture, réparations et ascenseur réservé, tout en même temps.\n\nQuand commencez-vous à réserver vos fournisseurs, et quelle étape cause le plus de retards ?"),
  t("qc-9", "quebec", "quebec", "Dégât d'eau : qui appelez-vous en premier ?", "Le plombier, l'assureur, l'entreprise de nettoyage après sinistre ou le voisin du dessous.\n\nQuel est votre ordre, et qu'avez-vous appris la dernière fois ?"),
  t("qc-10", "quebec", "quebec", "Qu'est-ce que vous avez trouvé de plus étrange derrière un mur ?", "Des journaux, des bouteilles, du filage qui n'aurait jamais dû fonctionner.\n\nQu'est-ce que c'était, et l'avez-vous laissé là ?"),
  t("qc-11", "quebec", "quebec", "Comment réagissez-vous quand le client dit : « L'autre est moins cher » ?", "Baisser le prix, expliquer la différence ou lui souhaiter bonne chance.\n\nQuelle est votre réponse, mot pour mot si elle fonctionne bien ?"),
  t("qc-12", "quebec", "quebec", "Facture en retard : à quel moment arrêtez-vous les travaux ?", "Trop tôt, vous perdez le client. Trop tard, vous devenez sa banque.\n\nOù est votre limite, et comment l'annoncez-vous ? Ne nommez personne, s'il vous plaît."),
  t("qc-13", "quebec", "quebec", "Déneigement de toiture : comment décidez-vous qu'il est temps ?", "Certains attendent un signe dans l'immeuble, d'autres appellent dès la grosse tempête.\n\nQui prend la décision chez vous, et avez-vous déjà une entente avec un entrepreneur ? En cas de doute sur la structure, consultez un professionnel."),
  t("qc-14", "quebec", "quebec", "Barrages de glace : quelle solution a vraiment fonctionné ?", "Câbles chauffants, isolation, ventilation, déneigement.\n\nQu'avez-vous essayé, et le problème est-il revenu l'hiver suivant ?"),
  t("qc-15", "quebec", "quebec", "Appels d'offres publics : pourquoi soumissionnez-vous, ou pourquoi pas ?", "Paperasse, cautionnement, délais, ou l'impression que tout est décidé d'avance.\n\nSi vous le faites, combien en avez-vous perdu avant d'en gagner un ?"),
  t("qc-16", "quebec", "quebec", "Entrepreneurs généraux : qu'est-ce qui vous fait rappeler un sous-traitant ?", "Le prix lui donne une première chance. Autre chose lui donne la deuxième.\n\nQu'est-ce que c'est pour vous ? Et vous, les sous-traitants, avec qui voulez-vous retravailler ?"),
  t("qc-17", "quebec", "quebec", "Urgence à 2 h du matin : qu'est-ce qui en est vraiment une ?", "Pas de chauffage en janvier, oui. Un robinet qui goutte, probablement pas.\n\nOù tracez-vous la ligne, et vos locataires ont-ils cette liste par écrit ?"),
  t("qc-18", "quebec", "quebec", "Travaux dans un immeuble occupé : comment gardez-vous la paix ?", "Bruit, poussière, stationnement, ascenseur bloqué.\n\nQu'est-ce qui a aidé chez vous : des avis chaque semaine, des heures fixes, une seule personne à appeler ?"),
  t("qc-19", "quebec", "quebec", "Quel outil acheté au rabais avez-vous regretté ?", "Et lequel valait chaque dollar ? Dites-nous votre métier et depuis combien de temps le bon tient le coup."),
  t("qc-20", "quebec", "quebec", "Qu'est-ce que vous auriez aimé savoir à votre première année en affaires ?", "Une seule chose : l'argent, les clients, l'embauche ou le sommeil.\n\nQuel conseil vous a manqué ?"),
  ...Object.entries(TRADES_DESK_THREADS).flatMap(([room, rows]) =>
    rows.map(([n, title, body]) => t(`tr-${n}`, "trades", room as ForumCategorySlug, title, body)),
  ),
];

export interface HouseDraft extends HouseThread {
  sourceKey: string;
  shortId: string;
  slug: string;
  bodyWords: number;
}

/** How many go up per press, so members' own threads are not buried. */
export const HOUSE_BATCH = 20;

/** Everything not posted yet, one per room in turn, so each batch covers many rooms. */
export function planHouseThreads(posted: ReadonlySet<string>): HouseDraft[] {
  const turn = new Map<string, number>();
  return HOUSE_THREADS
    .map((th) => {
      const round = turn.get(th.room) ?? 0;
      turn.set(th.room, round + 1);
      return { th, round };
    })
    .sort((a, b) => a.round - b.round)
    .filter(({ th }) => !posted.has(HOUSE_KEY_PREFIX + th.key))
    .map(({ th }) => {
      const title = normalizeTitle(th.title);
      const body = normalizeBody(th.body);
      const sourceKey = HOUSE_KEY_PREFIX + th.key;
      return {
        ...th,
        title,
        body,
        sourceKey,
        shortId: `h${createHash("md5").update(sourceKey).digest("hex").slice(0, 9)}`,
        slug: slugify(title).slice(0, 80) || "thread",
        bodyWords: wordCount(body) + wordCount(title),
      };
    });
}
