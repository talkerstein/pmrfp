/**
 * French copy for the /vs/[competitor] pages. Same shape as COMPETITORS
 * (lib/seo/competitors); slugs, flags and source URLs stay in the English data.
 * Translated faithfully: no claim is added, dropped or strengthened, and every
 * figure matches the English (reformatted as 1 200 $, not changed).
 * `nameOf` is the name after "de" ("de MERX", "d'Angi", "du statu quo").
 */
import type { Locale } from "@/i18n/config";
import { COMPETITORS, type Competitor } from "./competitors";
import { COMPETITORS_ES } from "./competitors.es";

export type CompetitorCopy =Omit<Competitor, "slug" | "name" | "publicTenderProof" | "priceSource"> & {
  name?: string;
  nameOf: string;
  priceSource?: { checked: string; note?: string };
};

const PRICE = "249 $ CAD/an (prix fixe)";

const FR: Record<string, CompetitorCopy> = {
  merx: {
    nameOf: "de MERX",
    seoTitle: "Tarifs MERX (2026) et une solution moins chère pour les entrepreneurs du bâtiment",
    seoDescription:
      "MERX Premium coûte de 50 $ à 167 $ par mois, facturé annuellement (de 600 $ à 2 004 $ par année). Ce que couvre chaque forfait, et une option à 249 $/an si vous soumissionnez seulement sur des travaux de bâtiment et d'immobilier.",
    priceTable: [
      { plan: "Basic", covers: "Appels d'offres des organismes membres participants", price: "Gratuit", perYear: "0 $" },
      { plan: "Premium Local", covers: "Une province (territoires compris)", price: "50 $/mois, facturé annuellement", perYear: "600 $" },
      { plan: "Premium Regional", covers: "Une région", price: "100 $/mois, facturé annuellement", perYear: "1 200 $" },
      { plan: "Premium National", covers: "Tout le Canada", price: "167 $/mois, facturé annuellement", perYear: "2 004 $" },
    ],
    priceSource: {
      checked: "24 septembre 2026",
      note: "En CAD, avant taxes. MERX indique que la facturation annuelle permet d'économiser 50 % par rapport à la facturation mensuelle. Les pistes de construction privée font l'objet d'un abonnement distinct (par exemple, l'Ontario à 113,17 $/mois, facturé annuellement).",
    },
    tagline: "Le plus grand agrégateur d'appels d'offres publics au Canada.",
    whatItIs:
      "MERX regroupe dans un seul fil les appels d'offres fédéraux, provinciaux, municipaux et du secteur MASH (plus certains projets de construction privée), vendus par province, par région ou pour tout le Canada. La plateforme permet le dépôt électronique des soumissions pour les acheteurs qui y publient.",
    whoFor: "Les fournisseurs qui soumissionnent sur des appels d'offres publics dans tous les secteurs, dans plusieurs provinces.",
    pricing:
      "Basic est gratuit; Premium coûte 50 $ (une province), 100 $ (une région) ou 167 $ (tout le Canada) par mois, facturé annuellement",
    strengths: [
      "La plus grande base de données d'appels d'offres au Canada, tous secteurs confondus",
      "Toutes les provinces et tous les territoires, en français et en anglais",
      "Dépôt électronique des soumissions pour les acheteurs qui publient sur MERX",
    ],
    weaknesses: [
      "Vous payez pour tous les secteurs alors que vous soumissionnez seulement sur des travaux de bâtiment et d'immobilier",
      "Une couverture plus large coûte plus cher : les forfaits régional et national sont offerts à l'année seulement",
      "Sa page de tarifs publique ne mentionne ni appels d'offres privés de gestionnaires immobiliers ni répertoire d'entreprises",
    ],
    angle:
      "MERX vend l'ensemble du fil d'appels d'offres canadiens. Si vous soumissionnez seulement sur des travaux de bâtiment et d'immobilier, PMRFP réunit les appels d'offres qui comptent (des sources publiques officielles comme la Ville de Toronto, le SEAO du Québec et le Yukon) en un seul endroit, où les gestionnaires immobiliers peuvent aussi publier gratuitement des appels d'offres privés, avec des alertes quotidiennes, pour 249 $ par année.",
    rows: [
      { feature: "Prix", pmrfp: `${PRICE}, ou 29 $/mois`, them: "Basic gratuit; Premium de 50 $ à 167 $/mois facturé annuellement (de 600 $ à 2 004 $/an)" },
      { feature: "Appels d'offres publics", pmrfp: "Ville de Toronto, SEAO (Québec), Yukon", them: "Fédéraux, provinciaux, municipaux, MASH : tous les secteurs" },
      { feature: "Appels d'offres privés de gestionnaires immobiliers", pmrfp: "Oui, les gestionnaires publient gratuitement", them: "Non mentionné sur sa page de tarifs publique" },
      { feature: "Filtré pour les métiers du bâtiment et de l'immobilier", pmrfp: "Oui", them: "Vous filtrez par catégorie" },
      { feature: "Qui a remporté les contrats passés, et pour combien", pmrfp: "Oui, gratuitement", them: "Avis d'attribution, lorsque l'acheteur les publie" },
      { feature: "Profil d'entreprise dans un répertoire public", pmrfp: "Oui", them: "Non mentionné sur sa page de tarifs publique" },
      { feature: "Dépôt des soumissions sur la plateforme", pmrfp: "Non : vous soumissionnez sur le portail de l'émetteur", them: "Oui, pour les appels d'offres hébergés sur MERX" },
    ],
    faqs: [
      { q: "Combien coûte MERX?", a: "Selon la page de tarifs de MERX (vérifiée le 24 septembre 2026), Basic est gratuit et Premium est vendu selon la couverture, facturé annuellement : Local (une province) 50 $ par mois, Regional 100 $ par mois, National 167 $ par mois. Cela représente 600 $, 1 200 $ ou 2 004 $ par année, en CAD avant taxes. MERX indique que la facturation annuelle permet d'économiser 50 % par rapport au paiement mensuel. PMRFP Trade Pro coûte 249 $ CAD par année, ou 29 $ par mois." },
      { q: "Combien coûte MERX pour l'Ontario?", a: "L'Ontario seul correspond au forfait Premium Local : 50 $ par mois facturé annuellement, soit 600 $ par année avant taxes (vérifié le 24 septembre 2026). Les pistes de construction privée de MERX font l'objet d'un abonnement distinct; le forfait Ontario coûte 113,17 $ par mois, facturé annuellement." },
      { q: "MERX est-il gratuit?", a: "Le compte Basic gratuit de MERX donne accès aux appels d'offres des organismes membres participants. Le téléchargement illimité de documents et le dépôt électronique des soumissions font partie de Premium (sa page de tarifs, vérifiée le 6 décembre 2026)." },
      { q: "Existe-t-il une solution moins chère que MERX?", a: "Si vous soumissionnez seulement sur des travaux de bâtiment, d'entretien et d'immobilier, oui. PMRFP recueille les appels d'offres publics de sources publiques officielles comme la Ville de Toronto, le SEAO du Québec et le Yukon, permet aux gestionnaires immobiliers de publier gratuitement des appels d'offres privés et vous envoie un courriel le jour même où une occasion correspondante est publiée, pour 249 $ CAD par année. Si vous soumissionnez dans tous les secteurs et toutes les provinces, la couverture plus large de MERX vaut son prix." },
      { q: "PMRFP offre-t-il des appels d'offres gouvernementaux?", a: "Oui. Chaque matin, PMRFP importe les appels d'offres ouverts en bâtiment et en immobilier de sources publiques officielles, comme la Ville de Toronto, le SEAO du Québec et le gouvernement du Yukon, en vertu de leurs licences de données ouvertes. Vous déposez toujours votre soumission sur le portail de l'émetteur." },
      { q: "Puis-je utiliser les deux?", a: "Beaucoup d'entrepreneurs le font. MERX pour la couverture la plus large du secteur public, PMRFP pour les appels d'offres privés que les gestionnaires immobiliers peuvent publier gratuitement, les appels d'offres en bâtiment filtrés, les adjudicataires des contrats passés et un profil dans le répertoire qui vous fait trouver." },
    ],
  },
  vendorpm: {
    nameOf: "de VendorPM",
    tagline: "Gestion des fournisseurs conçue à Toronto pour les gestionnaires immobiliers.",
    whatItIs:
      "VendorPM est une plateforme de gestion du cycle de vie et de la conformité des fournisseurs, utilisée par des gestionnaires immobiliers dans des dizaines de milliers d'immeubles pour trouver, intégrer et suivre leurs fournisseurs.",
    whoFor: "Les firmes de gestion immobilière de taille moyenne à grande qui gèrent la conformité de leurs fournisseurs à grande échelle.",
    pricing: "Entreprise / sur mesure (les fournisseurs paient des niveaux d'adhésion)",
    strengths: [
      "Conçu au Canada et axé sur l'immobilier commercial",
      "Solide suivi de la conformité et des assurances",
      "Vaste réseau d'immeubles",
    ],
    weaknesses: [
      "Orienté vers les processus des grandes firmes de gestion et la conformité des fournisseurs, pas vers la découverte d'appels d'offres ouverts",
      "Les tarifs d'adhésion des fournisseurs sont plus élevés et moins transparents",
      "Un répertoire public moins repérable dans les moteurs de recherche pour décrocher de nouveaux contrats",
    ],
    angle:
      "VendorPM est un excellent outil de conformité pour les grandes firmes de gestion. PMRFP est une porte d'entrée moins coûteuse, axée sur la découverte (un répertoire public et un tableau d'appels d'offres ouverts), conçue pour que les entrepreneurs soient trouvés et décrochent de nouveaux contrats commerciaux, pas seulement pour gérer la paperasse des immeubles qu'ils servent déjà.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Sur mesure / plus élevé" },
      { feature: "Fonction principale", pmrfp: "Découverte + appels d'offres ouverts", them: "Conformité / cycle de vie des fournisseurs" },
      { feature: "Répertoire public, optimisé pour les moteurs de recherche", pmrfp: "Oui", them: "Limité" },
      { feature: "Tableau d'appels d'offres ouverts", pmrfp: "Oui", them: "Sur invitation" },
      { feature: "Axé sur l'immobilier commercial", pmrfp: "Oui", them: "Oui" },
    ],
    faqs: [
      { q: "En quoi PMRFP diffère-t-il de VendorPM?", a: "VendorPM est avant tout un outil de conformité et de gestion des fournisseurs pour les grands gestionnaires immobiliers. PMRFP est axé sur la découverte : un répertoire public où les entrepreneurs s'inscrivent gratuitement et se font trouver, et un tableau d'appels d'offres ouverts. Trade Pro, avec les appels d'offres complets, coûte 249 $/an, prix fixe." },
      { q: "Je suis déjà sur VendorPM. Pourquoi ajouter PMRFP?", a: "Ils ne font pas le même travail. VendorPM vous garde conforme dans les immeubles qui font déjà appel à vous; PMRFP vous fait découvrir par ceux qui ne le font pas encore, grâce à un répertoire public et à un tableau d'appels d'offres ouverts. Beaucoup d'entrepreneurs utilisent les deux : VendorPM pour les comptes existants, PMRFP pour en gagner de nouveaux." },
    ],
  },
  "bidnet-direct": {
    nameOf: "de BidNet Direct",
    tagline: "Agrégateur nord-américain d'appels d'offres du secteur public.",
    whatItIs:
      "BidNet Direct regroupe les appels d'offres gouvernementaux américains et canadiens, avec un module d'appels d'offres publics canadiens et un système d'alertes.",
    whoFor: "Les fournisseurs qui visent des contrats gouvernementaux municipaux et provinciaux.",
    pricing: "Forfaits américains : 599 $ US (1 État), 1 199 $ US (3 États) ou 1 999 $ US (tous les États) par année; aucun forfait canadien public (vérifié le 6 décembre 2026)",
    strengths: ["Couvre des milliers d'organismes publics", "Bon système d'alertes", "Gratuit pour les acheteurs"],
    weaknesses: [
      "Centré sur les États-Unis, avec un volet canadien qui a l'air d'un ajout",
      "Le marketing auprès des acheteurs est un ajout payant (Advertising Profile, 249 $ US/an)",
      "Aucun volet immobilier commercial privé",
    ],
    angle:
      "BidNet est un outil d'appels d'offres gouvernementaux d'abord américain. PMRFP est canadien : les appels d'offres en bâtiment et en immobilier de sources publiques officielles, comme Toronto, le Québec et le Yukon, et un endroit où les gestionnaires immobiliers, qui ne publient jamais sur les portails gouvernementaux, peuvent publier gratuitement des appels d'offres privés.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "599 à 1 999 $ US/an pour les États américains; aucun forfait canadien public" },
      { feature: "Créneau", pmrfp: "Travaux canadiens de bâtiment et d'immobilier : appels d'offres publics, plus les appels d'offres privés que les gestionnaires peuvent publier", them: "Appels d'offres gouvernementaux" },
      { feature: "Répertoire de fournisseurs", pmrfp: "Oui, profil gratuit", them: "Advertising Profile payant, 249 $ US/an" },
      { feature: "Canadien d'origine", pmrfp: "Oui", them: "D'abord américain" },
    ],
    faqs: [
      { q: "PMRFP offre-t-il des appels d'offres gouvernementaux?", a: "Oui, pour les travaux de bâtiment et d'immobilier : chaque matin, PMRFP importe les appels d'offres ouverts de sources publiques officielles, comme la Ville de Toronto, le SEAO du Québec et le Yukon, là où les gestionnaires immobiliers peuvent aussi publier gratuitement des appels d'offres privés. BidNet couvre beaucoup plus d'organismes américains." },
    ],
  },
  biddingo: {
    nameOf: "de Biddingo",
    tagline: "Plateforme canadienne d'appels d'offres du secteur MASH.",
    whatItIs:
      "Biddingo est une plateforme conçue au Canada pour l'approvisionnement des municipalités, des conseils scolaires et des hôpitaux, avec une solide couverture en Ontario.",
    whoFor: "Les fournisseurs qui soumissionnent sur des appels d'offres publics canadiens ou du secteur MASH.",
    pricing: "Abonnement annuel de 250 $/an, ou 30 $ par appel d'offres plus les frais de documents (la page ne nomme pas la devise; vérifié le 6 décembre 2026)",
    strengths: ["Véritable plateforme canadienne", "Solide couverture du secteur MASH en Ontario", "Essai de 30 jours (annonces et alertes seulement)"],
    weaknesses: [
      "Axé sur le gouvernement et le secteur MASH, pas sur l'immobilier commercial",
      "Les acheteurs peuvent ajouter des frais de documents en sus de l'abonnement",
      "Peu d'occasions du secteur privé",
    ],
    angle:
      "Biddingo sert le secteur public. PMRFP sert le marché de l'immobilier commercial privé : les gestionnaires immobiliers peuvent y publier gratuitement des appels d'offres privés, et votre entreprise obtient un profil gratuit dans le répertoire.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "250 $/an, ou 30 $ par appel d'offres plus les frais de documents" },
      { feature: "Créneau", pmrfp: "Immobilier commercial privé", them: "MASH / secteur public" },
      { feature: "Répertoire de fournisseurs", pmrfp: "Oui, profil gratuit", them: "Services de répertoire mentionnés sur sa page de tarifs" },
      { feature: "Canadien d'origine", pmrfp: "Oui", them: "Oui" },
    ],
    faqs: [
      { q: "Comment PMRFP se compare-t-il à Biddingo sur le prix?", a: "Les deux coûtent à peu près la même chose. La page de tarifs de Biddingo (vérifiée le 6 décembre 2026) indique un abonnement annuel de 250 $ par année, sans nommer la devise, ou 30 $ par appel d'offres plus les frais de documents. PMRFP Trade Pro coûte 249 $ CAD par année. La différence tient au créneau : PMRFP permet aussi aux gestionnaires immobiliers de publier gratuitement des appels d'offres privés, et offre l'historique public des contrats octroyés (gratuit) et un profil gratuit dans le répertoire, alors que Biddingo est conçu autour des appels d'offres du secteur public." },
    ],
  },
  constructconnect: {
    nameOf: "de ConstructConnect",
    tagline: "Données sur les projets de construction et liste d'appels d'offres du Daily Commercial News.",
    whatItIs:
      "ConstructConnect possède le Daily Commercial News (DCN). En octobre 2026, sa liste canadienne d'appels d'offres comptait 1 924 appels d'offres et huit filtres, dont le type de travaux (neuf, transformation, service/entretien/fourniture) et le type de bâtiment. Il offre aussi une liste de projets prévus, un répertoire de la construction et un Top 10 quotidien gratuit. Les appels d'offres du secteur public se consultent gratuitement; il indique que ceux du secteur privé sont réservés aux abonnés payants, et les documents, soumissionnaires et preneurs de documents sont derrière un formulaire de vente.",
    whoFor: "Les entrepreneurs, métiers et fournisseurs qui suivent les projets de construction de la planification à la soumission, en construction neuve, transformation et services.",
    pricing:
      "Canada : aucun prix public (formulaire de vente). Forfaits américains publics : Starter 129 US$/mois par marché, Professional à partir de 199 US$/mois par marché par poste, Premium à partir de 10 000 US$/an",
    priceTable: [
      { plan: "Starter (É.-U.)", covers: "Un marché", price: "129 US$/mois, ou 117 US$/mois facturé annuellement", perYear: "1 548 US$ (12 mois, facturé mensuellement); 1 404 US$ facturé annuellement" },
      { plan: "Professional (É.-U.)", covers: "Un marché, par poste", price: "à partir de 199 US$/mois", perYear: "à partir de 2 388 US$ (12 mois)" },
      { plan: "Premium (É.-U.)", covers: "Grandes équipes", price: "à partir de 10 000 US$/an", perYear: "à partir de 10 000 US$" },
    ],
    priceSource: {
      checked: "6 décembre 2026",
      note: "Ce sont les forfaits américains de ConstructConnect. Son service canadien d'appels d'offres (Daily Commercial News) n'affiche aucun prix public, seulement un formulaire de vente. Les prix américains ont été relus le 6 décembre 2026; la liste d'appels d'offres, les projets prévus, le Top 10 et le répertoire de canada.constructconnect.com/dcn ont été consultés pour la dernière fois le 22 octobre 2026.",
    },
    strengths: [
      "Une grande liste canadienne d'appels d'offres (1 924 en octobre 2026) avec huit filtres, dont le type de travaux et le type de bâtiment",
      "Adresse, téléphone et site Web du donneur d'ouvrage sur les pages d'appels d'offres",
      "Une liste de projets prévus avec étape, mois de début et valeur",
      "Un Top 10 quotidien gratuit, un répertoire de la construction et la couverture du Daily Commercial News",
    ],
    weaknesses: [
      "Aucun prix public pour le service canadien d'appels d'offres : documents, soumissionnaires et preneurs de documents sont derrière un formulaire de vente",
      "Indique que les appels d'offres du secteur privé sont réservés aux abonnés payants",
      "Ses pages publiques n'affichent ni historique des contrats octroyés ni repères de prix par métier",
      "Pas de page par acheteur public (un appel d'offres affiche une ligne de donneur d'ouvrage); PMRFP compte 597 pages d'acheteurs publics en Ontario en octobre 2026",
      "Interface en anglais sur chaque page consultée en octobre 2026; PMRFP fonctionne en français, en anglais et en espagnol",
    ],
    angle:
      "ConstructConnect est un service d'information sur la construction à large couverture : une grande liste d'appels d'offres, un pipeline de projets en planification et un répertoire. PMRFP est plus ciblé : appels d'offres de bâtiment et d'immobilier d'acheteurs publics, publication gratuite d'appels d'offres de gestionnaires immobiliers, historique des contrats octroyés et fourchettes de prix pour votre métier, avec des prix publics. Les deux couvrent le neuf, les transformations et l'entretien. En date d'octobre 2026.",
    rows: [
      { feature: "Prix", pmrfp: "Trade Pro 29 $ CAD/mois ou 249 $ CAD/an; appels d'offres publics gratuits à consulter", them: "Canada : aucun prix public (formulaire de vente). É.-U. : à partir de 129 US$/mois par marché" },
      { feature: "Appels d'offres du secteur public", pmrfp: "Consultation gratuite", them: "Consultation gratuite" },
      { feature: "Travaux du secteur privé", pmrfp: "Les appels d'offres de gestionnaires immobiliers se consultent et se publient gratuitement. Aucun n'est ouvert en ce moment (oct. 2026)", them: "Abonnés payants seulement (selon ses termes)" },
      { feature: "Filtres de la liste", pmrfp: "Métier, lieu, type d'acheteur, période de clôture; valeur lorsqu'elle est indiquée", them: "Huit, dont type de travaux, type de bâtiment et fourchette de valeur" },
      { feature: "Contact du donneur d'ouvrage", pmrfp: "Site Web, page d'appels d'offres, courriel des approvisionnements et téléphone de l'acheteur lorsque nous les avons (gratuit); la personne nommée dans l'avis est dans Trade Pro", them: "Adresse, téléphone et site Web du donneur d'ouvrage sur la page" },
      { feature: "Documents, preneurs, soumissionnaires", pmrfp: "Non hébergés : nous renvoyons à la page officielle de l'acheteur", them: "Payant, en lecture seule" },
      { feature: "Historique des contrats et fourchettes de prix", pmrfp: "Avis d'octroi avec adjudicataire et montant lorsqu'ils sont publiés; fourchettes par métier et province", them: "Absent de ses pages publiques" },
      { feature: "Répertoire d'entreprises", pmrfp: "Oui", them: "Oui (Construction Directory)" },
      { feature: "Liste de projets prévus", pmrfp: "Pas encore", them: "Oui" },
      { feature: "Langues", pmrfp: "Français, anglais, espagnol", them: "Anglais (chaque page consultée)" },
    ],
    faqs: [
      { q: "ConstructConnect ne sert-il qu'à la construction neuve?", a: "Non. En octobre 2026, sa liste canadienne d'appels d'offres comprend un filtre « Service, Maintenance & Supply » et de nombreuses annonces portent la mention « SMS: ». Il couvre la construction neuve, les transformations et les services." },
      { q: "ConstructConnect a-t-il un répertoire d'entreprises?", a: "Oui. Le site du Daily Commercial News a un Construction Directory (consulté en octobre 2026)." },
      { q: "PMRFP offre-t-il gratuitement des travaux du secteur privé?", a: "Les appels d'offres de gestionnaires immobiliers se consultent gratuitement et les gestionnaires les publient gratuitement. Aucun n'est ouvert en ce moment (octobre 2026); ce qui est disponible aujourd'hui, ce sont les appels d'offres publics. C'est une différence de prix, pas une affirmation sur le volume." },
      { q: "Que devrait choisir un petit entrepreneur?", a: "Consultez les listes gratuites des deux et voyez laquelle montre les travaux sur lesquels vous soumissionnez. Le prix canadien de ConstructConnect s'obtient par formulaire de vente; celui de PMRFP est public." },
    ],
  },
  dodge: {
    nameOf: "de Dodge Construction Network",
    tagline: "Information sur la construction américaine, pour les grandes entreprises.",
    whatItIs:
      "Dodge suit plus de 700 000 projets par année pour les grands entrepreneurs généraux, fournisseurs et sous-traitants à la recherche de pistes en préconstruction.",
    whoFor: "Les grandes firmes aux budgets d'entreprise qui visent des pistes de construction neuve.",
    pricing: "Sur devis seulement; aucun prix public (vérifié le 6 décembre 2026)",
    strengths: ["Immense base de données de projets", "Information approfondie", "Solide couverture américaine"],
    weaknesses: [
      "Vendu sur devis seulement; aucun prix public, donc impossible de comparer avant un appel de vente",
      "Centré sur les États-Unis; la couverture canadienne est secondaire",
      "Conçu pour les grandes firmes; aucun répertoire de fournisseurs décrit sur ses pages publiques",
    ],
    angle:
      "Dodge vend sur devis seulement. PMRFP est conçu pour le marché canadien de l'immobilier commercial et affiche son prix : 249 $ CAD par année.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Sur devis seulement" },
      { feature: "Canadien d'origine", pmrfp: "Oui", them: "D'abord américain" },
      { feature: "Accessible aux petits entrepreneurs", pmrfp: "Oui", them: "Prix sur devis après un appel de vente" },
      { feature: "Répertoire de fournisseurs", pmrfp: "Oui", them: "Non décrit sur ses pages publiques" },
    ],
    faqs: [
      { q: "PMRFP est-il une solution de rechange à Dodge?", a: "Pour les entrepreneurs canadiens axés sur les travaux immobiliers commerciaux, PMRFP offre une visibilité dans le répertoire et des appels d'offres pertinents, sans le prix d'entreprise de Dodge." },
    ],
  },
  trustedpros: {
    nameOf: "de TrustedPros",
    tagline: "Avis et demandes d'entrepreneurs résidentiels au Canada.",
    whatItIs:
      "TrustedPros est une plateforme canadienne d'avis et de demandes pour entrepreneurs, axée sur les propriétaires de maisons.",
    whoFor: "Les propriétaires de maisons qui cherchent un entrepreneur.",
    pricing: "Abonnement + demandes (tarifs peu transparents)",
    strengths: ["Né au Canada", "Établi depuis 2004", "Profils et avis"],
    weaknesses: ["Résidentiel seulement, pas de commercial", "Qualité des demandes remise en question", "Tarifs opaques"],
    angle:
      "TrustedPros est fait pour les rénovations résidentielles. PMRFP est fait pour l'immobilier commercial : un autre acheteur, des contrats plus gros et une exigence de crédibilité plus élevée.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Opaque, basé sur les demandes" },
      { feature: "Marché", pmrfp: "Immobilier commercial", them: "Résidentiel" },
      { feature: "Accès aux appels d'offres", pmrfp: "Oui", them: "Non" },
      { feature: "Acheteur", pmrfp: "Gestionnaires immobiliers / propriétaires d'immeubles", them: "Propriétaires de maisons" },
    ],
    faqs: [
      { q: "PMRFP m'enverra-t-il des demandes résidentielles?", a: "Non. PMRFP porte uniquement sur l'immobilier commercial : des gestionnaires immobiliers, des constructeurs et des propriétaires d'immeubles, pas des propriétaires de maisons." },
    ],
  },
  homestars: {
    nameOf: "de HomeStars",
    tagline: "La plus grande plateforme d'avis sur les entrepreneurs résidentiels au Canada.",
    whatItIs:
      "HomeStars (qui fait partie d'Angi/IAC) est la plus grande plateforme canadienne d'avis et de recommandations d'entrepreneurs résidentiels.",
    whoFor: "Les propriétaires de maisons; les entrepreneurs paient par demande ou par abonnement.",
    pricing: "Paiement par demande (≈15 à 85 $+ CAD par demande) + niveaux d'abonnement",
    strengths: ["La plus grande plateforme canadienne entre consommateurs et entrepreneurs", "Avis solides", "Couverture nationale"],
    weaknesses: [
      "Strictement résidentiel : aucun volet immobilier commercial",
      "Le paiement par demande fait grimper les coûts dans les métiers concurrentiels",
      "Aucune fonction d'appel d'offres",
    ],
    angle:
      "HomeStars est fait pour les rénovations de cuisine. PMRFP est fait pour les contrats commerciaux d'entretien et d'aménagement, qui valent souvent de 5 à 10 fois plus par contrat, avec des frais fixes au lieu de frais par demande.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Par demande, variable" },
      { feature: "Marché", pmrfp: "Immobilier commercial", them: "Résidentiel" },
      { feature: "Modèle de coût", pmrfp: "Fixe, annuel", them: "Paiement par demande" },
      { feature: "Accès aux appels d'offres", pmrfp: "Oui", them: "Non" },
    ],
    faqs: [
      { q: "PMRFP, c'est comme HomeStars pour le commercial?", a: "L'idée est semblable (se faire découvrir), mais PMRFP sert les acheteurs de l'immobilier commercial et ajoute un tableau d'appels d'offres. L'inscription est gratuite, et Trade Pro coûte 249 $/an, prix fixe, au lieu de frais par demande." },
    ],
  },
  angi: {
    nameOf: "d'Angi",
    tagline: "Place de marché américaine de services résidentiels.",
    whatItIs:
      "Angi (anciennement Angie's List) est une place de marché américaine de services résidentiels, présente au Canada surtout par l'entremise de HomeStars.",
    whoFor: "Les propriétaires de maisons.",
    pricing: "Par demande (≈15 à 100 $+ CAD), souvent des demandes partagées",
    strengths: ["Grande marque nord-américaine", "Large éventail de métiers"],
    weaknesses: [
      "Centré sur les États-Unis et le résidentiel",
      "Demandes partagées : la même demande va à plusieurs entrepreneurs",
      "Modèle de paiement par demande mal vu par bien des entrepreneurs",
    ],
    angle:
      "Angi vous envoie la même demande partagée qui est allée à quatre autres entrepreneurs. PMRFP permet aux gestionnaires immobiliers de publier des appels d'offres commerciaux auxquels vous répondez directement : vous êtes jugé sur le mérite et l'adéquation, pas sur la rapidité à rappeler.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Par demande, variable" },
      { feature: "Demandes", pmrfp: "Manifestation d'intérêt sur les appels d'offres que publient les gestionnaires", them: "Demandes partagées" },
      { feature: "Marché", pmrfp: "Immobilier commercial", them: "Résidentiel" },
      { feature: "Canadien d'origine", pmrfp: "Oui", them: "D'abord américain" },
    ],
    faqs: [
      { q: "Les occasions sur PMRFP sont-elles exclusives?", a: "Les appels d'offres sont ouverts aux membres qualifiés, mais vous répondez directement avec votre propre proposition. Ce n'est pas une demande partagée envoyée à des dizaines d'entrepreneurs." },
    ],
  },
  planhub: {
    nameOf: "de PlanHub",
    tagline: "Plateforme américaine de soumissions en construction commerciale.",
    whatItIs:
      "PlanHub est une plateforme infonuagique américaine de soumissions qui met en relation entrepreneurs généraux et sous-traitants sur des projets de construction commerciale.",
    whoFor: "Les entrepreneurs généraux et les sous-traitants américains en construction commerciale.",
    pricing: "Sous-traitants : profil gratuit, ou Premier à partir de 1 999 $/an pour un rayon de 50 milles (2 349 $ pour 100 milles, 3 299 $ pour 200); prix Enterprise non indiqué (la page ne nomme pas la devise; vérifié le 6 décembre 2026)",
    strengths: ["Vaste base de données de projets commerciaux américains", "Accès de base gratuit pour les sous-traitants", "Interface moderne"],
    weaknesses: [
      "Surtout le marché américain",
      "Axé sur la construction neuve, pas sur l'entretien d'immeubles",
      "Sa page de tarifs ne mentionne pas le Canada",
    ],
    angle:
      "PlanHub est un outil américain pour les soumissions en construction aux États-Unis. PMRFP est conçu au Canada pour les exploitants d'immeubles commerciaux canadiens et les travaux récurrents qu'ils octroient.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Profil gratuit; Premier à partir de 1 999 $/an (rayon de 50 milles)" },
      { feature: "Couverture canadienne", pmrfp: "Canada d'abord", them: "D'abord américain" },
      { feature: "Type d'occasion", pmrfp: "Appels d'offres d'immeubles existants", them: "Soumissions de construction neuve" },
      { feature: "Répertoire de fournisseurs", pmrfp: "Oui", them: "Profil gratuit qui reçoit les invitations des entrepreneurs généraux" },
    ],
    faqs: [
      { q: "PlanHub fonctionne-t-il au Canada?", a: "Sa couverture est centrée sur les États-Unis. Pour les travaux immobiliers commerciaux au Canada, PMRFP est conçu sur mesure." },
    ],
  },
  buildingconnected: {
    nameOf: "de BuildingConnected",
    tagline: "Le réseau de soumissions en préconstruction d'Autodesk.",
    whatItIs:
      "BuildingConnected (propriété d'Autodesk) est un réseau de préconstruction où les entrepreneurs généraux gèrent leurs invitations à soumissionner et où les sous-traitants reçoivent des invitations. Son produit Bid Board Pro pour les sous-traitants comprend aussi une Plan Room d'ouvrages publiés par les entrepreneurs généraux.",
    whoFor: "Les entrepreneurs généraux de taille moyenne à grande et les sous-traitants qu'ils invitent, surtout en construction commerciale américaine.",
    pricing: "Sur devis seulement; aucun prix public (vérifié en octobre 2026)",
    strengths: ["Plus d'un million de professionnels", "Intégration Autodesk", "Norme de l'industrie en construction commerciale américaine"],
    weaknesses: [
      "Axé sur les invitations des entrepreneurs généraux et une Plan Room d'ouvrages qu'ils publient, pas sur les appels d'offres de gestionnaires immobiliers",
      "Centré sur les États-Unis; le Canada est secondaire",
      "Vendu sur devis seulement; aucun prix public",
    ],
    angle:
      "BuildingConnected relie les sous-traitants aux ouvrages par les invitations des entrepreneurs généraux et une Plan Room d'ouvrages qu'ils publient. PMRFP vous permet d'inscrire votre entreprise dans un répertoire public et de répondre lorsque des gestionnaires immobiliers publient des appels d'offres privés.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "Sur devis seulement" },
      { feature: "Modèle d'occasions", pmrfp: "Proactif : vous répondez aux appels d'offres que publient les gestionnaires", them: "Invitations des entrepreneurs généraux, plus une Plan Room d'ouvrages qu'ils publient" },
      { feature: "Couverture canadienne", pmrfp: "Canada d'abord", them: "D'abord américain" },
      { feature: "Répertoire de fournisseurs", pmrfp: "Oui", them: "Profils du Builders Network" },
    ],
    faqs: [
      { q: "Dois-je être invité pour utiliser PMRFP?", a: "Non. Vous inscrivez votre entreprise et pouvez manifester votre intérêt pour tout appel d'offres qui vous convient dès qu'un gestionnaire immobilier en publie un, sans invitation." },
    ],
  },
  "status-quo": {
    name: "le statu quo",
    nameOf: "du statu quo",
    tagline: "Recommandations, listes de fournisseurs privilégiés et courriels.",
    whatItIs:
      "La façon dont la plupart des gestionnaires immobiliers commerciaux et des entrepreneurs se trouvent aujourd'hui : bouche-à-oreille, listes internes de fournisseurs, appels à froid et courriels.",
    whoFor: "Tous ceux qui n'ont pas encore trouvé de meilleur système.",
    pricing: "Gratuit en argent, coûteux en temps et en occasions manquées",
    strengths: ["Grande confiance envers les recommandations connues", "Aucun abonnement", "Fonctionne pour les joueurs établis"],
    weaknesses: [
      "Si vous n'êtes pas déjà sur une liste, vous êtes invisible",
      "Limité géographiquement et opaque",
      "Aucun repère de prix concurrentiel ni processus documenté",
    ],
    angle:
      "Si vous n'êtes pas déjà sur la liste de fournisseurs privilégiés de quelqu'un, vous n'existez pas. PMRFP crée une porte d'entrée pour les entrepreneurs qui ne sont pas encore branchés, et offre aux gestionnaires immobiliers une solution consultable plutôt que leur carnet d'adresses.",
    rows: [
      { feature: "Prix annuel", pmrfp: PRICE, them: "0 $ (coût en temps élevé)" },
      { feature: "Visibilité pour les nouveaux fournisseurs", pmrfp: "Oui", them: "Non" },
      { feature: "Processus d'appel d'offres concurrentiel", pmrfp: "Oui", them: "Rare" },
      { feature: "Portée pancanadienne", pmrfp: "Oui", them: "Local seulement" },
    ],
    faqs: [
      { q: "Pourquoi payer si les recommandations fonctionnent?", a: "Les recommandations fonctionnent, jusqu'à ce qu'elles se tarissent. PMRFP est le deuxième canal qui garde votre carnet de commandes plein quand le bouche-à-oreille se tait, et qui ouvre des portes en dehors de votre réseau actuel." },
    ],
  },
};

/** Copy per language; Spanish lives in ./competitors.es. */
const COPY: Partial<Record<Locale, Record<string, CompetitorCopy>>> = { fr: FR, es: COMPETITORS_ES };

function localize(c: Competitor, lang: Locale): Competitor {
  const copy = COPY[lang]?.[c.slug];
  if (!copy) return c;
  return {
    ...c,
    tagline: copy.tagline,
    whatItIs: copy.whatItIs,
    whoFor: copy.whoFor,
    pricing: copy.pricing,
    strengths: copy.strengths,
    weaknesses: copy.weaknesses,
    angle: copy.angle,
    rows: copy.rows,
    faqs: copy.faqs,
    name: copy.name ?? c.name,
    // No English fallback: without its own, a translated page uses its language's default title.
    seoTitle: copy.seoTitle,
    seoDescription: copy.seoDescription,
    priceTable: copy.priceTable ?? c.priceTable,
    priceSource: c.priceSource && copy.priceSource ? { ...c.priceSource, ...copy.priceSource } : c.priceSource,
  };
}

/** All competitors in the page language. */
export function competitorsFor(lang: Locale): Competitor[] {
  return COMPETITORS.map((c) => localize(c, lang));
}

/** One competitor in the page language, or null for an unknown slug. */
export function getCompetitorFor(slug: string, lang: Locale): Competitor | null {
  const c = COMPETITORS.find((x) => x.slug === slug);
  return c ? localize(c, lang) : null;
}

/** The name after "de" in French / Spanish ("de MERX", "du statu quo", "del statu quo"); the plain name in English. */
export function competitorNameOf(c: Competitor, lang: Locale): string {
  if (lang === "en") return c.name;
  return COPY[lang]?.[c.slug]?.nameOf ?? `de ${c.name}`;
}
