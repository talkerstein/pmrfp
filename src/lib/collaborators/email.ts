/**
 * The email a tagged business gets: who tagged them, on which project, as
 * what, and one link to confirm or decline. Plain words, the site's card
 * layout, a text part, and the CASL footer (who sends it, the mailing
 * address, a one-click unsubscribe that puts the address on the
 * do-not-contact list). No « » · … – — or emoji, by house rule.
 *
 * notifyCollaborator never sends past DAILY_EMAIL_CAP (claimNotification
 * reserves the slot first, so a failed send still counts): info@pmrfp.com
 * sends 100 a day, shared with sign-in and sign-up links.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { D1Binding } from "@/lib/d1/contracts";
import { DIGEST_ADDRESS, DIGEST_SENDER } from "@/lib/digest/config";
import { EMAIL_FONT, emailButton, escHtml } from "@/lib/email/parts";
import { HostingerDeliveryError, sendHostingerMail, type SmtpMessage } from "@/lib/email/smtp";
import { isInternalEmail } from "@/lib/lifecycle/rescue";
import { localizePath, type Locale } from "@/i18n/config";
import { TOKEN_DAYS } from "./rules";
import { claimNotification, recipientFor, suppressBounce, type Recipient } from "./store";

export type EmailLang = "en" | "fr" | "es";

interface Copy {
  subject: (owner: string) => string;
  hi: string;
  existing: (by: string, target: string, project: string, role: string) => string;
  existingWhy: string;
  invite: (by: string, target: string, project: string, role: string) => string;
  inviteWhy: string;
  button: string;
  linkNote: string;
  notYou: string;
  thanks: string;
  footerWhy: (owner: string) => string;
  unsub: string;
  unsubManual: string;
}

const EN: Copy = {
  subject: (o) => `${o} tagged you on a project on PMRFP`,
  hi: "Hi,",
  existing: (by, t, p, r) => `${by} added ${t} as a collaborator on the project "${p}" on PMRFP, with the role: ${r}.`,
  existingWhy: "Please confirm you worked on it. Once you do, the project shows on both companies' PMRFP profiles with your role. Nothing is shown in public until you confirm.",
  invite: (by, t, p, r) => `${by} added ${t} as a collaborator on the project "${p}" on PMRFP, with the role: ${r}.`,
  inviteWhy: "PMRFP is a free platform where contractors, suppliers and property managers find projects and each other. To confirm, create a free company profile. The project then shows on both companies' profiles with your role. Nothing is shown in public until you confirm.",
  button: "Confirm or decline",
  linkNote: `The link works for ${TOKEN_DAYS} days.`,
  notYou: "If you did not work on this project, press Decline on that page, or ignore this email.",
  thanks: "The PMRFP Team",
  footerWhy: (o) => `You're getting this because ${o} tagged your company on a project on PMRFP.`,
  unsub: "Unsubscribe from PMRFP emails",
  unsubManual: 'To stop these emails, reply with "unsubscribe".',
};

const FR: Copy = {
  subject: (o) => `${o} vous a identifié sur un projet sur PMRFP`,
  hi: "Bonjour,",
  existing: (by, t, p, r) => `${by} a ajouté ${t} comme collaborateur au projet "${p}" sur PMRFP, avec le rôle : ${r}.`,
  existingWhy: "Merci de confirmer que vous avez travaillé sur ce projet. Une fois confirmé, le projet s'affiche sur les profils PMRFP des deux entreprises, avec votre rôle. Rien n'est public avant votre confirmation.",
  invite: (by, t, p, r) => `${by} a ajouté ${t} comme collaborateur au projet "${p}" sur PMRFP, avec le rôle : ${r}.`,
  inviteWhy: "PMRFP est une plateforme gratuite où les entrepreneurs, fournisseurs et gestionnaires immobiliers trouvent des projets et se trouvent entre eux. Pour confirmer, créez un profil d'entreprise gratuit. Le projet s'affiche alors sur les profils des deux entreprises, avec votre rôle. Rien n'est public avant votre confirmation.",
  button: "Confirmer ou refuser",
  linkNote: `Le lien est valide ${TOKEN_DAYS} jours.`,
  notYou: "Si vous n'avez pas travaillé sur ce projet, appuyez sur Refuser sur cette page, ou ignorez ce courriel.",
  thanks: "L'équipe PMRFP",
  footerWhy: (o) => `Vous recevez ce courriel parce que ${o} a identifié votre entreprise sur un projet sur PMRFP.`,
  unsub: "Ne plus recevoir de courriels de PMRFP",
  unsubManual: 'Pour ne plus recevoir ces courriels, répondez "unsubscribe".',
};

const ES: Copy = {
  subject: (o) => `${o} lo etiquetó en un proyecto en PMRFP`,
  hi: "Hola:",
  existing: (by, t, p, r) => `${by} agregó a ${t} como colaborador en el proyecto "${p}" en PMRFP, con el rol: ${r}.`,
  existingWhy: "Confirme que trabajó en este proyecto. Al confirmarlo, el proyecto aparece en los perfiles de PMRFP de ambas empresas, con su rol. Nada se muestra en público hasta que usted confirme.",
  invite: (by, t, p, r) => `${by} agregó a ${t} como colaborador en el proyecto "${p}" en PMRFP, con el rol: ${r}.`,
  inviteWhy: "PMRFP es una plataforma gratuita donde contratistas, proveedores y administradores de propiedades encuentran proyectos y se encuentran entre sí. Para confirmar, cree un perfil de empresa gratuito. El proyecto aparece entonces en los perfiles de ambas empresas, con su rol. Nada se muestra en público hasta que usted confirme.",
  button: "Confirmar o rechazar",
  linkNote: `El enlace es válido por ${TOKEN_DAYS} días.`,
  notYou: "Si no trabajó en este proyecto, pulse Rechazar en esa página o ignore este correo.",
  thanks: "El equipo de PMRFP",
  footerWhy: (o) => `Recibe este correo porque ${o} etiquetó a su empresa en un proyecto en PMRFP.`,
  unsub: "Dejar de recibir correos de PMRFP",
  unsubManual: 'Para dejar de recibir estos correos, responda "unsubscribe".',
};

const COPY: Record<EmailLang, Copy> = { en: EN, fr: FR, es: ES };

export function emailCopy(lang: EmailLang): Copy {
  return COPY[lang] ?? EN;
}

/* ------------------------------------------------------------------ unsubscribe link */

function secret(): string | null {
  return process.env.UNSUBSCRIBE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

function sign(id: string, key: string): string {
  return createHmac("sha256", key).update(`collab-unsub:${id}`).digest("base64url");
}

export function collabUnsubscribeUrl(base: string, id: string): string | null {
  const key = secret();
  return key ? `${base}/api/email/collaborator-unsubscribe?c=${encodeURIComponent(id)}&t=${sign(id, key)}` : null;
}

export function verifyCollabUnsubscribe(id: string | null, token: string | null): boolean {
  const key = secret();
  if (!key || !id || !token) return false;
  const expected = Buffer.from(sign(id, key));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/* ------------------------------------------------------------------ the email */

export interface CollaboratorEmail {
  subject: string;
  html: string;
  text: string;
}

export function collaboratorEmail(
  r: Pick<Recipient, "kind" | "projectTitle" | "ownerName" | "inviterName" | "role" | "targetName">,
  link: string,
  unsubscribeUrl: string | null,
  lang: EmailLang = "en",
): CollaboratorEmail {
  const c = emailCopy(lang);
  const by = r.inviterName ? `${r.inviterName} (${r.ownerName})` : r.ownerName;
  const target = r.targetName?.trim() || (lang === "fr" ? "votre entreprise" : lang === "es" ? "su empresa" : "your company");
  const lead = r.kind === "existing" ? c.existing(by, target, r.projectTitle, r.role) : c.invite(by, target, r.projectTitle, r.role);
  const why = r.kind === "existing" ? c.existingWhy : c.inviteWhy;
  const footerWhy = c.footerWhy(r.ownerName);
  const sender = `${DIGEST_SENDER}, ${DIGEST_ADDRESS}. info@pmrfp.com`;
  const subject = c.subject(r.ownerName).slice(0, 180);

  const text = [
    c.hi, "", lead, "", why, "", `${c.button}: ${link}`, c.linkNote, "", c.notYou, "", c.thanks, "", "--",
    footerWhy, unsubscribeUrl ? `${c.unsub}: ${unsubscribeUrl}` : c.unsubManual, sender,
  ].join("\n");

  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:26px;color:#475569">${s}</p>`;
  const footer = [
    escHtml(footerWhy),
    unsubscribeUrl ? `<a href="${escHtml(unsubscribeUrl)}" style="color:#64748B">${escHtml(c.unsub)}</a>` : escHtml(c.unsubManual),
    `${escHtml(DIGEST_SENDER)}, ${escHtml(DIGEST_ADDRESS)}. <a href="mailto:info@pmrfp.com" style="color:#64748B">info@pmrfp.com</a>`,
  ].join("<br>");
  const htmlLang = lang === "fr" ? "fr-CA" : lang === "es" ? "es-US" : "en-CA";
  const html = `<!doctype html>
<html lang="${htmlLang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#F4F5F9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F4F5F9;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E6E8F0;border-radius:16px;"><tr><td style="padding:28px 28px 8px;font-family:${EMAIL_FONT};">
<img src="https://pmrfp.com/brand/email-logo.png" width="146" height="28" alt="PMRFP" style="display:block;border:0;margin:0 0 20px">
${p(escHtml(c.hi))}
${p(escHtml(lead))}
${p(escHtml(why))}
<p style="margin:8px 0 12px">${emailButton(escHtml(link), escHtml(c.button))}</p>
${p(`<span style="font-size:14px;line-height:22px">${escHtml(c.linkNote)} ${escHtml(c.notYou)}</span>`)}
${p(escHtml(c.thanks))}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #E6E8F0;font-family:${EMAIL_FONT};font-size:12px;line-height:18px;color:#94A3B8">${footer}</td></tr>
</table></td></tr></table>
</body></html>`;
  return { subject, html, text };
}

/* ------------------------------------------------------------------ sending */

export type NotifyResult = "sent" | "failed" | "cap" | "too_soon" | "no_recipient" | "not_pending" | "unavailable";

export interface NotifyOptions {
  base: string;
  lang?: EmailLang;
  /** Defaults to the Hostinger SMTP sender. Tests pass a fake. */
  send?: (message: SmtpMessage) => Promise<unknown>;
  random?: (n: number) => Buffer;
}

/** Email one pending tag, inside the daily cap. Never throws. */
export async function notifyCollaborator(db: D1Binding, id: string, opts: NotifyOptions): Promise<NotifyResult> {
  try {
    const r = await recipientFor(db, id);
    if (!r || isInternalEmail(r.email)) return "no_recipient";
    const claim = await claimNotification(db, id, opts.random);
    if (!claim.ok) return claim.reason;
    const lang = opts.lang ?? "en";
    const base = opts.base.replace(/\/$/, "");
    const link = `${base}${localizePath(`/collaborations/${claim.token}`, lang as Locale)}`;
    const unsub = collabUnsubscribeUrl(base, id);
    const email = collaboratorEmail(r, link, unsub, lang);
    const send = opts.send ?? ((m: SmtpMessage) => sendHostingerMail(m));
    try {
      await send({
        to: r.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        senderName: "PMRFP",
        replyTo: "info@pmrfp.com",
        ...(unsub ? { headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
      });
      return "sent";
    } catch (e) {
      if (e instanceof HostingerDeliveryError && e.invalidRecipient) await suppressBounce(db, r.email);
      return "failed";
    }
  } catch {
    return "unavailable";
  }
}
