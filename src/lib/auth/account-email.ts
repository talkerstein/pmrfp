import { LOCALE_TAG, type Locale } from "@/i18n/config";
import { EMAIL_FONT, escHtml } from "@/lib/email/parts";
import { authEmailNote, type AccountEmailKind } from "@/lib/auth/account-email-label";

/**
 * The sign-up, sign-in and password emails the live server sends
 * (lib/auth/actions, sendNativeAccountLink). Same look as the Supabase account
 * emails it replaced (supabase/templates/build.py) and the rest of our mail
 * (lib/email/send, layout): logo, white card, one button, the link to copy if
 * the button fails, a grey note, and a plain-text part.
 *
 * The account link is the first href in the HTML (the logo is not a link):
 * fewer links in an account email, and test/unit/signup-link-expiry reads it.
 *
 * What the copy promises is what the server does: a sign-in link works once,
 * for 5 minutes, only in the browser that asked for it (a cookie proves it,
 * lib/d1/customer-staging-session); a reset link works once, for 15 minutes
 * (workers/d1-api/customer-password-reset); the sign-up line comes from
 * authEmailNote (SIGNUP_LINK_MINUTES).
 */

const LOGO = "https://pmrfp.com/brand/email-logo.png";
const NAVY = "#282B59";
const INK = "#1B1E45";
const TEXT = "#475569";
const MUTED = "#94A3B8";
/** Small grey text people need to read (the copy-the-link line): 4.8:1 on white, unlike MUTED. */
const SUBTLE = "#64748B";

type KindCopy = {
  subject: string;
  /** The inbox preview line. */
  preheader: string;
  title: string;
  /** "{email}" is the account's address (reset only). */
  body: string;
  button: string;
  note: string;
};

type LangCopy = { kinds: Record<AccountEmailKind, KindCopy>; fallback: string; tagline: string };

const COPY: Record<Locale, LangCopy> = {
  en: {
    fallback: "Button not working? Copy this link into your browser:",
    tagline: "Commercial property RFPs and public tenders in Canada and the U.S.",
    kinds: {
      signup: {
        subject: "Confirm your PMRFP account",
        preheader: "One tap to confirm your email and finish signing up.",
        title: "Confirm your email",
        body: "Thanks for joining PMRFP. Tap the button to confirm this is your email and finish signing up.",
        button: "Confirm my email",
        note: "Didn't create a PMRFP account? You can ignore this email.",
      },
      signin: {
        subject: "Your PMRFP sign-in link",
        preheader: "One tap to sign in. No password needed.",
        title: "Sign in to PMRFP",
        body: "Tap the button to sign in. No password needed. Open it in the same browser where you asked for the link.",
        button: "Sign in to PMRFP",
        note: "The link works once and expires after a few minutes. Didn't ask to sign in? You can ignore this email; your account is safe.",
      },
      reset: {
        subject: "Reset your PMRFP password",
        preheader: "Choose a new password for your PMRFP account.",
        title: "Reset your password",
        body: "We got a request to reset the password for {email}. Tap the button to choose a new one.",
        button: "Choose a new password",
        note: "Didn't ask for this? Ignore this email and your password stays the same. The link expires soon.",
      },
    },
  },
  fr: {
    fallback: "Le bouton ne fonctionne pas? Copiez ce lien dans votre navigateur.",
    tagline: "Appels d'offres immobiliers commerciaux et marchés publics au Canada et aux États-Unis.",
    kinds: {
      signup: {
        subject: "Confirmez votre compte PMRFP",
        preheader: "Un clic pour confirmer votre courriel et terminer votre inscription.",
        title: "Confirmez votre courriel",
        body: "Merci de vous joindre à PMRFP. Touchez le bouton pour confirmer que ce courriel est bien le vôtre et terminer votre inscription.",
        button: "Confirmer mon courriel",
        note: "Vous n'avez pas créé de compte PMRFP? Vous pouvez ignorer ce courriel.",
      },
      signin: {
        subject: "Votre lien de connexion PMRFP",
        preheader: "Un clic pour vous connecter, sans mot de passe.",
        title: "Connectez-vous à PMRFP",
        body: "Touchez le bouton pour vous connecter, sans mot de passe. Ouvrez-le dans le même navigateur que celui où vous avez demandé le lien.",
        button: "Se connecter à PMRFP",
        note: "Le lien ne fonctionne qu'une fois et expire après quelques minutes. Vous n'avez pas demandé à vous connecter? Vous pouvez ignorer ce courriel; votre compte est en sécurité.",
      },
      reset: {
        subject: "Réinitialisez votre mot de passe PMRFP",
        preheader: "Choisissez un nouveau mot de passe pour votre compte PMRFP.",
        title: "Réinitialisez votre mot de passe",
        body: "Nous avons reçu une demande de réinitialisation du mot de passe pour {email}. Touchez le bouton pour en choisir un nouveau.",
        button: "Choisir un nouveau mot de passe",
        note: "Vous n'avez rien demandé? Ignorez ce courriel et votre mot de passe restera le même. Le lien expire bientôt.",
      },
    },
  },
  es: {
    fallback: "¿El botón no funciona? Copie este enlace en su navegador.",
    tagline: "Solicitudes de propuestas y licitaciones públicas para propiedades comerciales en Canadá y Estados Unidos.",
    kinds: {
      signup: {
        subject: "Confirme su cuenta de PMRFP",
        preheader: "Un toque para confirmar su correo y terminar su registro.",
        title: "Confirme su correo",
        body: "Gracias por unirse a PMRFP. Toque el botón para confirmar que este es su correo y terminar su registro.",
        button: "Confirmar mi correo",
        note: "¿No creó una cuenta en PMRFP? Puede ignorar este correo.",
      },
      signin: {
        subject: "Su enlace para iniciar sesión en PMRFP",
        preheader: "Un toque para iniciar sesión, sin contraseña.",
        title: "Inicie sesión en PMRFP",
        body: "Toque el botón para iniciar sesión, sin contraseña. Ábralo en el mismo navegador donde pidió el enlace.",
        button: "Iniciar sesión en PMRFP",
        note: "El enlace funciona una sola vez y vence en unos minutos. ¿No pidió iniciar sesión? Puede ignorar este correo; su cuenta está segura.",
      },
      reset: {
        subject: "Restablezca su contraseña de PMRFP",
        preheader: "Elija una nueva contraseña para su cuenta de PMRFP.",
        title: "Restablezca su contraseña",
        body: "Recibimos una solicitud para restablecer la contraseña de {email}. Toque el botón para elegir una nueva.",
        button: "Elegir una nueva contraseña",
        note: "¿No lo pidió? Ignore este correo y su contraseña seguirá igual. El enlace vence pronto.",
      },
    },
  },
};

export type AccountEmail = { subject: string; html: string; text: string };

/** Body text for the HTML part, with the account's address in bold. */
function bodyHtml(body: string, email: string): string {
  return body.split("{email}").map(escHtml).join(`<strong style="color:${INK};">${escHtml(email)}</strong>`);
}

function button(href: string, label: string): string {
  return `<table role="presentation" class="btn-table" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 20px 0;">
          <tr><td align="center" bgcolor="${NAVY}" style="border-radius:10px;background:${NAVY};">
            <a class="btn-a" href="${href}" style="display:inline-block;padding:15px 30px;font-family:${EMAIL_FONT};font-size:16px;line-height:20px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">${label}</a>
          </td></tr>
        </table>`;
}

/**
 * Subject, HTML and plain text of one account email. `url` is the full account
 * link (token in its hash); `email` is the address it goes to.
 */
export function accountEmail(kind: AccountEmailKind, p: { url: string; lang: Locale; email: string }): AccountEmail {
  const locale: Locale = COPY[p.lang] ? p.lang : "en";
  const lang = COPY[locale];
  const c = lang.kinds[kind];
  const href = escHtml(p.url);
  const expiry = authEmailNote(kind, locale);
  const subject = c.subject;

  const html = `<!doctype html>
<html lang="${LOCALE_TAG[locale]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${escHtml(subject)}</title>
<style>
  body { margin:0; padding:0; }
  a { color:${NAVY}; }
  @media only screen and (max-width:620px) {
    .card { width:100% !important; border-radius:0 !important; border-left:0 !important; border-right:0 !important; }
    .pad { padding-left:24px !important; padding-right:24px !important; }
    .h1 { font-size:22px !important; line-height:30px !important; }
    .btn-table { width:100% !important; }
    .btn-a { display:block !important; text-align:center !important; }
    .outer { padding:0 !important; }
  }
</style></head>
<body style="margin:0;padding:0;background:#F4F5F9;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#F4F5F9;">${escHtml(c.preheader)}&#8203;&#8199;&#65279;&#847;&#8203;&#8199;&#65279;&#847;&#8203;&#8199;&#65279;&#847;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F4F5F9;">
  <tr><td class="outer" align="center" style="padding:32px 12px;">
    <table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E6E8F0;border-radius:16px;">
      <tr><td class="pad" style="padding:32px 40px 0 40px;">
        <img src="${LOGO}" width="146" height="28" alt="PMRFP" style="display:block;border:0;outline:none;height:28px;width:146px;">
      </td></tr>
      <tr><td class="pad" style="padding:28px 40px 0 40px;font-family:${EMAIL_FONT};">
        <h1 class="h1" style="margin:0 0 12px 0;font-size:24px;line-height:32px;font-weight:700;color:${INK};">${escHtml(c.title)}</h1>
        <p style="margin:0 0 16px 0;font-size:16px;line-height:26px;color:${TEXT};">${bodyHtml(c.body, p.email)}</p>
        ${button(href, escHtml(c.button))}
        ${expiry ? `<p style="margin:0 0 12px 0;font-size:14px;line-height:22px;color:${TEXT};">${escHtml(expiry)}</p>` : ""}
        <p style="margin:0;font-size:13px;line-height:20px;color:${SUBTLE};">${escHtml(lang.fallback)}<br>
        <a href="${href}" style="color:${NAVY};word-break:break-all;">${href}</a></p>
      </td></tr>
      <tr><td class="pad" style="padding:24px 40px 36px 40px;font-family:${EMAIL_FONT};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F6F7FB;border-radius:10px;">
          <tr><td style="padding:14px 16px;font-size:13px;line-height:20px;color:${TEXT};">${escHtml(c.note)}</td></tr>
        </table>
      </td></tr>
    </table>
    <table role="presentation" class="card" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;">
      <tr><td class="pad" align="center" style="padding:20px 40px 8px 40px;font-family:${EMAIL_FONT};font-size:12px;line-height:18px;color:${MUTED};">
        PMRFP · ${escHtml(lang.tagline)}<br>
        <a href="https://pmrfp.com" style="color:${MUTED};text-decoration:underline;">pmrfp.com</a> · <a href="mailto:info@pmrfp.com" style="color:${MUTED};text-decoration:underline;">info@pmrfp.com</a>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`;

  const text = [
    c.title,
    c.body.split("{email}").join(p.email),
    `${c.button}: ${p.url}`,
    ...(expiry ? [expiry] : []),
    c.note,
    `PMRFP, ${lang.tagline}\nhttps://pmrfp.com`,
  ].join("\n\n");

  return { subject, html, text };
}
