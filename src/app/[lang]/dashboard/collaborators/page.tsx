import type { Metadata } from "next";
import Link from "@/i18n/link";
import { redirect } from "next/navigation";
import { Camera, Handshake, Inbox, Users } from "lucide-react";
import { requireRole } from "@/lib/access/access";
import { listMyProjects } from "@/lib/projects/server";
import { PageHeader } from "@/components/dashboard/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { collabDb } from "@/lib/collaborators/server";
import { orgCollaborations } from "@/lib/collaborators/store";
import { answerCollaboratorAction, removeCollaboratorAction } from "@/lib/collaborators/actions";
import { Notice } from "@/components/collaborators/notice";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import { hasLocale, localizePath } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").collab.meta.hub, robots: { index: false, follow: false } };
}

/**
 * /dashboard/collaborators: your projects with "Tag collaborators", the tags
 * other businesses made of yours that wait for your answer, and the projects
 * you confirmed. The holiday email's "Add Collaborators" button lands here.
 */
export default async function CollaboratorsPage({
  params,
  searchParams,
}: {
  params: Promise<object>;
  searchParams: Promise<{ done?: string; problem?: string }>;
}) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("collab");
  const th = t.hub;
  const session = await requireRole(["trade", "supplier"]);
  const org = session.organization;
  if (!org) redirect(localizePath("/onboarding", lang));
  const { done, problem } = await searchParams;

  const db = await collabDb();
  if (!db) {
    return (
      <>
        <PageHeader title={th.title} description={th.description} />
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">{t.off}</p>
      </>
    );
  }
  const [projects, mine] = await Promise.all([
    listMyProjects(org.id),
    orgCollaborations(db, { userId: session.userId, orgId: org.id }),
  ]);
  const open = projects.filter((p) => p.status !== "archived" && p.status !== "rejected");
  const countFor = (id: string, status: "pending" | "confirmed") => mine.tagged.filter((c) => c.caseStudyId === id && c.status === status).length;

  return (
    <>
      <PageHeader title={th.title} description={th.description} />
      <Notice done={done} problem={problem} t={t} />

      <section aria-labelledby="waiting-h" className="mb-6 rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 id="waiting-h" className="flex items-center gap-2 text-base font-semibold"><Inbox className="size-4 text-teal-600" /> {th.waitingTitle}</h2>
        {mine.waiting.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{th.waitingEmpty}</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {mine.waiting.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-secondary p-3">
                <p className="min-w-0 text-sm">{fmt(th.waitingLine, { owner: w.ownerName, project: w.projectTitle, role: w.role })}</p>
                <div className="flex gap-2">
                  {(["confirm", "decline"] as const).map((answer) => (
                    <form key={answer} action={answerCollaboratorAction}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="id" value={w.id} />
                      <input type="hidden" name="answer" value={answer} />
                      <button type="submit" className={buttonVariants({ size: "sm", variant: answer === "confirm" ? "default" : "outline" })}>
                        {answer === "confirm" ? th.confirm : th.decline}
                      </button>
                    </form>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="projects-h" className="mb-6">
        <h2 id="projects-h" className="flex items-center gap-2 text-base font-semibold"><Users className="size-4 text-teal-600" /> {th.projectsTitle}</h2>
        {open.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-border bg-card p-6 text-center">
            <p className="text-sm text-muted-foreground">{th.projectsEmpty}</p>
            <Link href="/dashboard/projects/new" className={buttonVariants({ className: "mt-3" })}><Camera /> {th.addProject}</Link>
          </div>
        ) : (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {open.map((p) => {
              const pending = countFor(p.id, "pending");
              const confirmed = countFor(p.id, "confirmed");
              return (
                <li key={p.id} className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div>
                    <p className="font-semibold leading-snug">{p.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {[pending + confirmed > 0 ? plural(pending + confirmed, th.tagged) : null, confirmed > 0 ? plural(confirmed, th.confirmedCount) : null]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  </div>
                  <Link href={`/dashboard/projects/${p.id}/collaborators`} className={buttonVariants({ size: "sm", variant: "outline", className: "self-start" })}>
                    {th.tagOn}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="worked-h">
        <h2 id="worked-h" className="flex items-center gap-2 text-base font-semibold"><Handshake className="size-4 text-teal-600" /> {th.workedTitle}</h2>
        {mine.workedOn.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{th.workedEmpty}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {mine.workedOn.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
                <p className="min-w-0 text-sm">{fmt(th.workedLine, { project: w.projectTitle, owner: w.ownerName, role: w.role })}</p>
                <form action={removeCollaboratorAction}>
                  <input type="hidden" name="lang" value={lang} />
                  <input type="hidden" name="id" value={w.id} />
                  <input type="hidden" name="back" value="hub" />
                  <button type="submit" className={buttonVariants({ size: "sm", variant: "ghost" })}>{th.remove}</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
