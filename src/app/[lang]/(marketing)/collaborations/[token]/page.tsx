import type { Metadata } from "next";
import Link from "@/i18n/link";
import { Handshake } from "lucide-react";
import { Container } from "@/components/container";
import { buttonVariants } from "@/components/ui/button";
import { Notice } from "@/components/collaborators/notice";
import { getSession } from "@/lib/access/access";
import { collabDb } from "@/lib/collaborators/server";
import { invitationByToken } from "@/lib/collaborators/store";
import { answerByTokenAction, joinFromInvitationAction } from "@/lib/collaborators/actions";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

// Per-link state (open / answered) must never come from a cache.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").collab.meta.invite, robots: { index: false, follow: false } };
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <Container size="narrow" className="py-16">
      <div className="mx-auto max-w-lg rounded-xl border border-border bg-card p-8">{children}</div>
    </Container>
  );
}

/**
 * /collaborations/<token>: the one-time link in a collaborator email. The
 * token is only a key to look the tag up; who may answer is checked again
 * in the action (lib/collaborators/store answerInvitation).
 */
export default async function CollaborationInvitePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ done?: string; problem?: string }>;
}) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("collab");
  const ti = t.invite;
  const { token } = await params;
  const { done, problem } = await searchParams;
  const db = await collabDb();
  if (!db) return <Card><p className="text-sm text-muted-foreground">{t.off}</p></Card>;

  if (done === "confirmed" || done === "declined") {
    const invite = await invitationByToken(db, token);
    return (
      <Card>
        <h1 className="text-xl font-semibold tracking-tight">{done === "confirmed" ? ti.confirmedTitle : ti.declinedTitle}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{done === "confirmed" ? ti.confirmedBody : ti.declinedBody}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          {done === "confirmed" && invite.projectPublic && invite.projectSlug && (
            <Link href={`/case-studies/${invite.projectSlug}`} className={buttonVariants({ variant: "outline" })}>{ti.seeProject}</Link>
          )}
          <Link href={done === "confirmed" ? "/dashboard/collaborators" : "/"} className={buttonVariants()}>
            {done === "confirmed" ? ti.goDashboard : ti.home}
          </Link>
        </div>
      </Card>
    );
  }

  const invite = await invitationByToken(db, token);
  if (invite.state !== "open") {
    const title = invite.state === "expired" ? ti.expiredTitle : invite.state === "answered" ? ti.answeredTitle : ti.missingTitle;
    const body = invite.state === "expired" ? ti.expiredBody : invite.state === "answered" ? ti.answeredBody : ti.missingBody;
    return (
      <Card>
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{body}</p>
        <Link href="/" className="mt-6 inline-block text-sm font-medium text-teal-ink hover:underline">{ti.home}</Link>
      </Card>
    );
  }

  const session = await getSession();
  const myOrg = session?.organization ?? null;
  const target = invite.targetName ?? invite.inviteName ?? ti.yourCompany;
  const signInHref = `/sign-in?next=${encodeURIComponent(`/collaborations/${token}`)}`;
  const answerForm = (answer: "confirm" | "decline", label: string, primary: boolean) => (
    <form action={answerByTokenAction}>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="answer" value={answer} />
      <button type="submit" className={buttonVariants({ variant: primary ? "default" : "outline" })}>{label}</button>
    </form>
  );

  let actions: React.ReactNode;
  if (invite.kind === "existing") {
    if (!session) {
      actions = (
        <>
          <p className="text-sm text-muted-foreground">{ti.signedOutExisting}</p>
          <Link href={signInHref} className={buttonVariants({ className: "mt-3" })}>{ti.signIn}</Link>
        </>
      );
    } else if (myOrg?.id === invite.targetOrgId) {
      actions = <div className="flex flex-wrap gap-3">{answerForm("confirm", ti.confirm, true)}{answerForm("decline", ti.decline, false)}</div>;
    } else {
      actions = <p className="text-sm text-muted-foreground">{fmt(ti.wrongOrg, { target })}</p>;
    }
  } else if (!session) {
    actions = (
      <>
        <p className="text-sm text-muted-foreground">{ti.signedOutEmail}</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <form action={joinFromInvitationAction}>
            <input type="hidden" name="lang" value={lang} />
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={buttonVariants()}>{ti.signUp}</button>
          </form>
          <Link href={signInHref} className={buttonVariants({ variant: "outline" })}>{ti.signIn}</Link>
        </div>
        <div className="mt-4 border-t border-border pt-4">{answerForm("decline", ti.declineNoAccount, false)}</div>
      </>
    );
  } else if (!myOrg) {
    actions = (
      <>
        <p className="text-sm text-muted-foreground">{ti.noOrg}</p>
        <div className="mt-3">{answerForm("decline", ti.decline, false)}</div>
      </>
    );
  } else if (myOrg.id === invite.ownerOrgId) {
    actions = <p className="text-sm text-muted-foreground">{ti.ownProject}</p>;
  } else {
    actions = (
      <>
        <p className="mb-3 text-sm text-muted-foreground">{fmt(ti.confirmAs, { name: myOrg.name })}</p>
        <div className="flex flex-wrap gap-3">{answerForm("confirm", ti.confirm, true)}{answerForm("decline", ti.decline, false)}</div>
      </>
    );
  }

  return (
    <Card>
      <Handshake className="size-7 text-teal-600" aria-hidden />
      <h1 className="mt-3 text-xl font-semibold tracking-tight">{ti.heading}</h1>
      <Notice problem={problem} t={t} />
      <p className="mt-3 text-sm">
        {fmt(ti.lead, { owner: invite.ownerName ?? "", target, project: invite.projectTitle ?? "", role: invite.role ?? "" })}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{ti.why}</p>
      {invite.projectPublic && invite.projectSlug && (
        <Link href={`/case-studies/${invite.projectSlug}`} className="mt-2 inline-block text-sm font-medium text-teal-ink hover:underline">{ti.seeProject}</Link>
      )}
      <div className="mt-6">{actions}</div>
    </Card>
  );
}
