/** Founding 500 buy button and billing badge (client components). Placeholders: {price}. */
const en = {
  buy: "Become a Founding member · {price}",
  busy: "Opening checkout…",
  failed: "Couldn't start checkout. Please try again.",
  company: "We can't start this plan for your company right now, so nothing was charged. Write to info@pmrfp.com and we'll sort it out.",
  signUp: "Create a free trade account to continue",
  priceUs: "${n} USD",
  oneTime: "{price} one time",
  regularCa: "${n} CAD/year, every year",
  regularUs: "Instead of paying every year",
  priceCa: "${n} CAD",
};

const fr: typeof en = {
  buy: "Devenir membre fondateur · {price}",
  busy: "Ouverture du paiement…",
  failed: "Impossible d'ouvrir le paiement. Veuillez réessayer.",
  company: "Nous ne pouvons pas activer ce forfait pour votre entreprise pour le moment. Rien n'a été facturé. Écrivez à info@pmrfp.com et nous réglerons la situation.",
  signUp: "Créez un compte de métier gratuit pour continuer",
  priceUs: "{n} $ USD",
  oneTime: "{price}, paiement unique",
  regularCa: "{n} $ CAD/an, chaque année",
  regularUs: "Au lieu de payer chaque année",
  priceCa: "{n} $ CAD",
};

const es: typeof en = {
  buy: "Hazte miembro fundador · {price}",
  busy: "Abriendo el pago…",
  failed: "No se pudo iniciar el pago. Inténtalo de nuevo.",
  company: "No podemos activar este plan para tu empresa en este momento. No se cobró nada. Escribe a info@pmrfp.com y lo resolvemos.",
  signUp: "Crea una cuenta gratuita de oficio para continuar",
  priceUs: "${n} USD",
  oneTime: "{price} pago único",
  regularCa: "${n} CAD/año, cada año",
  regularUs: "En lugar de pagar cada año",
  priceCa: "${n} CAD",
};

export default { en, fr, es };
