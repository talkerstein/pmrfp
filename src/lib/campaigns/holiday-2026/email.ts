/**
 * The holiday email itself: HTML (indigo and mint, mobile-first, CASL footer)
 * and the plain-text part. Pure; the copy is Rishon's brief word for word,
 * except the property-manager and "other" tasks, which adapt it (marked).
 */
import { DIGEST_ADDRESS, DIGEST_SENDER } from "@/lib/digest/config";
import { escHtml } from "@/lib/email/parts";
import { emailUtmUrl } from "@/lib/email/utm";
import { CAMPAIGN, PREHEADER, SUBJECT, type Plan, type TaskKey } from "./rules";

const INDIGO = "#282B59";
const INDIGO_DEEP = "#1E2147";
const INK = "#1B1E45";
const TEXT = "#475569";
const MUTED = "#94A3B8";
const MINT = "#91F2CF";
const MINT_INK = "#0C7A5A";
const PAGE = "#F4F5F9";
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";
const HEAD_FONT = "Poppins,-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif";

interface TaskCopy {
  title: string;
  /** Paragraphs. */
  body: string[];
  cta: string;
  icon: string;
}

/** The brief's five sections, verbatim. */
const TASKS: Record<TaskKey, TaskCopy> = {
  profile: {
    title: "Complete your profile",
    body: ["Give potential clients and partners a reason to reach out. Add your services, service areas, company information and contact details so people know exactly what you do."],
    cta: "Complete My Profile",
    icon: "profile",
  },
  photos: {
    title: "Show off your work",
    body: [
      "You've worked hard on your projects. Let the world see them.",
      "Upload photos of completed jobs, before-and-afters and projects you're particularly proud of. Give prospective clients a better idea of what you can deliver.",
    ],
    cta: "Add Project Photos",
    icon: "photos",
  },
  badge: {
    title: "Claim your PMRFP badge",
    body: ["Add your PMRFP member badge to your website to showcase your membership, build credibility and help people discover your business online."],
    cta: "Get My Badge",
    icon: "badge",
  },
  refer: {
    title: "Invite someone you trust",
    body: [
      "Know a great contractor, supplier, property manager or industry professional?",
      "Invite them to join PMRFP. The more people we bring together, the more opportunities we can create for everyone.",
    ],
    cta: "Refer a Friend",
    icon: "refer",
  },
  collaborators: {
    title: "Add your collaborators",
    body: [
      "Great projects rarely happen alone.",
      "Tag the contractors, trades, suppliers and professionals you've worked with on your projects. Give them credit and help build your professional network.",
    ],
    cta: "Add Collaborators",
    icon: "collaborators",
  },
  // Adapted (not in the brief): property managers post work instead of photos and badges.
  post: {
    title: "Post your next project",
    body: ["Have work coming up in the new year? Post it on PMRFP and let qualified trades and suppliers come to you."],
    cta: "Post a Project",
    icon: "post",
  },
};

/** Adapted profile copy for accounts without a business listing (property managers and others). */
const SETUP: TaskCopy = {
  title: "Finish setting up your account",
  body: ["Tell us a little about you and your company so PMRFP can show you the right projects and the right people."],
  cta: "Finish My Setup",
  icon: "profile",
};

const COUNT_WORD = ["", "one thing", "two things", "three things", "four things", "five things"];

export function taskCopy(plan: Plan, key: TaskKey): TaskCopy {
  return key === "profile" && plan.variant !== "business" ? SETUP : TASKS[key];
}

export function greeting(plan: Plan): string {
  return plan.greetingName ? `Happy Holidays, ${plan.greetingName}!` : "Happy Holidays!";
}

export function countLine(n: number): string {
  if (n === 1) return "Here's one thing you can do today.";
  return `Here are ${COUNT_WORD[n] ?? `${n} things`} you can do today.`;
}

export function progressLine(plan: Plan): string | null {
  return plan.percent === null ? null : `You're ${plan.percent}% ready for 2027.`;
}

export interface EmailLinks {
  /** Site origin, e.g. https://pmrfp.com */
  base: string;
  /** Tracked link for a task button (send), or null for a preview (direct link with UTMs). */
  task: (key: TaskKey, path: string) => string;
  unsubscribe: string | null;
  /** 1x1 open image, or null (previews, tests). */
  openPixel: string | null;
}

/** Direct links with campaign UTMs: what previews use, and where tracked links end up. */
export function directLink(base: string, path: string, key: TaskKey | "home"): string {
  return `${emailUtmUrl(`${base.replace(/\/$/, "")}${path}`, CAMPAIGN)}&utm_content=${key}`;
}

export function previewLinks(base: string): EmailLinks {
  return { base, task: (key, path) => directLink(base, path, key), unsubscribe: null, openPixel: null };
}

const CLOSING = [
  "We're building PMRFP to make it easier to find work, find the right people and build lasting business relationships.",
  "We're glad you're part of it.",
  "From all of us at PMRFP, we wish you and your families a wonderful holiday season and a prosperous new year.",
];
const INTRO = [
  "As we wrap up 2026, we want to thank you for being part of the growing PMRFP community.",
  "While things slow down for the holidays, now is a great time to set yourself up for more opportunities in the new year.",
];
const FOOTER_WHY = "You're getting this because you have a PMRFP account.";
const UNSUB_LABEL = "Unsubscribe from PMRFP tips and offers";

const p = (text: string, style = "") =>
  `<p style="margin:0 0 14px;font-family:${FONT};font-size:16px;line-height:26px;color:${TEXT};${style}">${escHtml(text)}</p>`;

function garland(): string {
  const dots = Array.from({ length: 13 }, (_, i) =>
    `<td width="8" height="8" style="padding:0 6px"><div style="width:8px;height:8px;border-radius:4px;background:${i % 3 === 1 ? "#FFFFFF" : MINT};opacity:${i % 2 ? "0.55" : "0.9"};font-size:0;line-height:0">&nbsp;</div></td>`).join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>${dots}</tr></table>`;
}

function button(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${INDIGO}" style="border-radius:10px">
<a href="${escHtml(href)}" style="display:inline-block;padding:12px 22px;border-radius:10px;background:${INDIGO};color:#FFFFFF;font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;text-decoration:none">${escHtml(label)}</a>
</td></tr></table>`;
}

function taskBlock(n: number, copy: TaskCopy, href: string, base: string, last: boolean): string {
  const num = String(n).padStart(2, "0");
  const border = last ? "" : `border-bottom:1px solid #E6E8F0;`;
  return `<tr><td class="px" style="padding:22px 36px;${border}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="icon" width="72" valign="top" style="padding-right:16px;width:72px">
<img src="${base}/email/holiday-2026/${copy.icon}.png" width="56" height="56" alt="" style="display:block;width:56px;height:56px;border:0">
</td>
<td valign="top">
<p style="margin:0 0 2px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:1.5px;color:${MINT_INK}">${num}</p>
<h2 style="margin:0 0 8px;font-family:${HEAD_FONT};font-size:19px;line-height:26px;font-weight:700;color:${INK}">${escHtml(copy.title)}</h2>
${copy.body.map((b) => p(b, "font-size:15px;line-height:24px;margin-bottom:10px")).join("")}
<div style="padding-top:4px">${button(href, copy.cta)}</div>
</td></tr></table>
</td></tr>`;
}

export interface RenderedEmail {
  subject: string;
  preheader: string;
  html: string;
  text: string;
}

export function renderHolidayEmail(plan: Plan, links: EmailLinks): RenderedEmail {
  const base = links.base.replace(/\/$/, "");
  const progress = progressLine(plan);
  const home = directLink(base, "/", "home");
  const tasks = plan.tasks.map((t, i) => taskBlock(i + 1, taskCopy(plan, t.key), links.task(t.key, t.path), base, i === plan.tasks.length - 1)).join("");
  const unsub = links.unsubscribe
    ? `<a href="${escHtml(links.unsubscribe)}" style="color:${MUTED};text-decoration:underline">${UNSUB_LABEL}</a>`
    : `To stop these emails, reply with "unsubscribe".`;

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light">
<title>${escHtml(SUBJECT)}</title>
<style>
@media (max-width:620px){
  .container{width:100%!important}
  .px{padding-left:20px!important;padding-right:20px!important}
  .hero{padding:32px 20px 30px!important}
  .h1{font-size:26px!important;line-height:32px!important}
  .icon{width:56px!important;padding-right:12px!important}
  .icon img{width:44px!important;height:44px!important}
}
</style>
</head>
<body style="margin:0;padding:0;background:${PAGE}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${PAGE};font-size:1px;line-height:1px">${escHtml(PREHEADER)}${"&#8199;&#65279;&#847; ".repeat(20)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAGE}" style="background:${PAGE}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#FFFFFF;border:1px solid #E6E8F0;border-radius:16px;overflow:hidden">
<tr><td class="px" style="padding:22px 36px 18px">
<a href="${escHtml(home)}"><img src="${base}/brand/email-logo.png" width="146" height="28" alt="PMRFP" style="display:block;border:0;width:146px;height:28px"></a>
</td></tr>
<tr><td class="hero" bgcolor="${INDIGO}" style="background:${INDIGO};background-image:linear-gradient(160deg,${INDIGO} 0%,${INDIGO_DEEP} 100%);padding:36px 36px 34px;text-align:center">
${garland()}
<p style="margin:18px 0 8px;font-family:${FONT};font-size:12px;line-height:16px;font-weight:700;letter-spacing:2.5px;color:${MINT}">SEASON'S GREETINGS</p>
<h1 class="h1" style="margin:0 0 14px;font-family:${HEAD_FONT};font-size:30px;line-height:38px;font-weight:700;color:#FFFFFF">${escHtml(greeting(plan))}</h1>
${INTRO.map((t) => `<p style="margin:0 auto 10px;max-width:460px;font-family:${FONT};font-size:16px;line-height:25px;color:#D9DBF2">${escHtml(t)}</p>`).join("")}
${progress ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin-top:16px"><tr><td style="background:${MINT};border-radius:999px;padding:8px 16px;font-family:${FONT};font-size:14px;line-height:18px;font-weight:700;color:${INDIGO}">${escHtml(progress)}</td></tr></table>` : ""}
<div style="margin-top:20px">${garland()}</div>
</td></tr>
<tr><td class="px" style="padding:26px 36px 4px">
<p style="margin:0;font-family:${HEAD_FONT};font-size:18px;line-height:26px;font-weight:700;color:${INK}">${escHtml(countLine(plan.tasks.length))}</p>
</td></tr>
${tasks}
<tr><td class="px" style="padding:26px 36px 8px;background:#F6F7FB;border-top:1px solid #E6E8F0">
${CLOSING.map((t) => p(t)).join("")}
<p style="margin:6px 0 4px;font-family:${HEAD_FONT};font-size:18px;line-height:26px;font-weight:700;color:${INDIGO}">Happy Holidays &amp; Happy Bidding!</p>
<p style="margin:0 0 2px;font-family:${FONT};font-size:16px;line-height:24px;color:${INK}">The PMRFP Team</p>
<p style="margin:0 0 22px;font-family:${FONT};font-size:15px;line-height:22px"><a href="${escHtml(home)}" style="color:${MINT_INK};font-weight:600;text-decoration:none">pmrfp.com</a></p>
</td></tr>
</table>
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px"><tr><td class="px" style="padding:18px 36px 8px;text-align:center;font-family:${FONT};font-size:12px;line-height:19px;color:${MUTED}">
${escHtml(FOOTER_WHY)}<br>${unsub}<br>${escHtml(DIGEST_SENDER)}, ${escHtml(DIGEST_ADDRESS)}<br><a href="mailto:info@pmrfp.com" style="color:${MUTED}">info@pmrfp.com</a>
</td></tr></table>
${links.openPixel ? `<img src="${escHtml(links.openPixel)}" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` : ""}
</td></tr></table>
</body></html>`;

  const textTasks = plan.tasks.map((t, i) => {
    const c = taskCopy(plan, t.key);
    return `${String(i + 1).padStart(2, "0")} ${c.title}\n\n${c.body.join("\n\n")}\n\n${c.cta}: ${links.task(t.key, t.path)}`;
  });
  const text = [
    greeting(plan),
    ...INTRO,
    ...(progress ? [progress] : []),
    countLine(plan.tasks.length),
    ...textTasks,
    ...CLOSING,
    "Happy Holidays & Happy Bidding!",
    "The PMRFP Team\npmrfp.com",
    "--",
    `${FOOTER_WHY}\n${links.unsubscribe ? `${UNSUB_LABEL}: ${links.unsubscribe}` : 'To stop these emails, reply with "unsubscribe".'}\n${DIGEST_SENDER}, ${DIGEST_ADDRESS}\ninfo@pmrfp.com`,
  ].join("\n\n");

  return { subject: SUBJECT, preheader: PREHEADER, html, text };
}
