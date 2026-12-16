"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/access/access";
import { getProjectSession } from "@/lib/projects/server";
import { UUID } from "@/lib/d1/contracts";
import { hasLocale, localizePath, type Locale } from "@/i18n/config";
import { referralCodeFor } from "@/lib/referrals/store";
import { REF_COOKIE, REF_COOKIE_DAYS, refCookieValue } from "@/lib/referrals/rules";
import { optedOut } from "@/lib/tracking/privacy";
import { isInviteToken } from "./rules";
import { answerInvitation, invitationByToken, ownProjectCollaborators, removeCollaborator, tagCollaborator, type Answer } from "./store";
import { notifyCollaborator, type NotifyResult } from "./email";
import { collabDb, siteBase } from "./server";

/**
 * Server actions for project collaborators. Each one re-reads the session and
 * goes through the store's own checks; form fields are never trusted for who
 * the person is. Results come back as ?done= or ?problem= on a redirect.
 */

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const langOf = (f: FormData): Locale => {
  const l = str(f, "lang");
  return hasLocale(l) ? l : "en";
};
const emailLang = (l: Locale) => (l === "fr" || l === "es" ? l : "en");

function projectPage(lang: Locale, caseStudyId: string, q: Record<string, string>): never {
  const id = UUID.test(caseStudyId) ? caseStudyId : "";
  const qs = new URLSearchParams(q).toString();
  redirect(localizePath(id ? `/dashboard/projects/${id}/collaborators?${qs}` : `/dashboard/collaborators?${qs}`, lang));
}

const afterNotify = (r: NotifyResult) =>
  r === "sent" ? "tagged" : r === "cap" ? "tagged_cap" : "tagged_waiting";

export async function tagCollaboratorAction(form: FormData) {
  const lang = langOf(form);
  const caseStudyId = str(form, "caseStudyId");
  const session = await getProjectSession();
  const db = await collabDb();
  if (!session || !db) projectPage(lang, caseStudyId, { problem: "unavailable" });
  const scope = { userId: session.userId, orgId: session.organization.id };
  const input = str(form, "mode") === "email"
    ? { caseStudyId, role: str(form, "role"), email: str(form, "email"), name: str(form, "name") }
    : { caseStudyId, role: str(form, "role"), orgId: str(form, "orgId") };
  const result = await tagCollaborator(db, scope, input);
  if (!result.ok) projectPage(lang, caseStudyId, { problem: result.problem });
  const sent = await notifyCollaborator(db, result.id, { base: siteBase(), lang: emailLang(lang) });
  projectPage(lang, caseStudyId, { done: afterNotify(sent) });
}

export async function resendCollaboratorAction(form: FormData) {
  const lang = langOf(form);
  const caseStudyId = str(form, "caseStudyId");
  const id = str(form, "id");
  const session = await getProjectSession();
  const db = await collabDb();
  if (!session || !db) projectPage(lang, caseStudyId, { problem: "unavailable" });
  const own = await ownProjectCollaborators(db, { userId: session.userId, orgId: session.organization.id }, caseStudyId);
  const row = own?.collaborators.find((c) => c.id === id && c.status === "pending");
  if (!row) projectPage(lang, caseStudyId, { problem: "not_found" });
  const sent = await notifyCollaborator(db, id, { base: siteBase(), lang: emailLang(lang) });
  projectPage(lang, caseStudyId, sent === "sent" ? { done: "sent" } : { problem: sent === "not_pending" ? "unavailable" : sent });
}

export async function removeCollaboratorAction(form: FormData) {
  const lang = langOf(form);
  const caseStudyId = str(form, "caseStudyId");
  const session = await getSession();
  const db = await collabDb();
  const orgId = session?.organization?.id;
  const ok = session && orgId && db ? await removeCollaborator(db, { userId: session.userId, orgId }, str(form, "id")) : false;
  projectPage(lang, str(form, "back") === "project" ? caseStudyId : "", ok ? { done: "removed" } : { problem: "unavailable" });
}

/** Confirm or decline from the dashboard (a tag of your existing company). */
export async function answerCollaboratorAction(form: FormData) {
  const lang = langOf(form);
  const answer: Answer = str(form, "answer") === "confirm" ? "confirm" : "decline";
  const session = await getSession();
  const db = await collabDb();
  if (!session || !db) projectPage(lang, "", { problem: "unavailable" });
  const r = await answerInvitation(db, { userId: session.userId, orgId: session.organization?.id ?? null }, { id: str(form, "id") }, answer);
  projectPage(lang, "", r === "confirmed" || r === "declined" ? { done: r } : { problem: r === "answered" || r === "not_found" ? "unavailable" : r });
}

function invitePage(lang: Locale, token: string, q: Record<string, string>): never {
  redirect(localizePath(`/collaborations/${isInviteToken(token) ? token : "x"}?${new URLSearchParams(q)}`, lang));
}

/** Confirm or decline from the emailed link. Signed out, only an email invitation can be declined. */
export async function answerByTokenAction(form: FormData) {
  const lang = langOf(form);
  const token = str(form, "token");
  const answer: Answer = str(form, "answer") === "confirm" ? "confirm" : "decline";
  const db = await collabDb();
  if (!db) invitePage(lang, token, { problem: "unavailable" });
  const session = await getSession();
  const actor = session ? { userId: session.userId, orgId: session.organization?.id ?? null } : null;
  const r = await answerInvitation(db, actor, { token }, answer);
  invitePage(lang, token, r === "confirmed" || r === "declined" ? { done: r } : { problem: r });
}

/**
 * "Create a free profile" on an invitation: remember who invited this
 * business (the referral cookie, source collaborator_invite, so the new
 * account is credited to the member who tagged it), then go to sign-up and
 * come back to the invitation afterwards. No cookie for Do-Not-Track or
 * Global Privacy Control browsers, as on /r/<code>.
 */
export async function joinFromInvitationAction(form: FormData) {
  const lang = langOf(form);
  const token = str(form, "token");
  const next = `/collaborations/${isInviteToken(token) ? token : "x"}`;
  const db = await collabDb();
  if (db && isInviteToken(token) && !optedOut(await headers())) {
    const invite = await invitationByToken(db, token);
    const code = invite.state === "open" && invite.createdBy ? await referralCodeFor(invite.createdBy, db).catch(() => null) : null;
    if (code) {
      (await cookies()).set(REF_COOKIE, refCookieValue(code, Date.now(), "collaborator_invite"), {
        path: "/",
        maxAge: 60 * 60 * 24 * REF_COOKIE_DAYS,
        sameSite: "lax",
        httpOnly: true,
        secure: siteBase().startsWith("https:"),
      });
    }
  }
  redirect(localizePath(`/sign-up?next=${encodeURIComponent(next)}`, lang));
}
