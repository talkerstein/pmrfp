import type { Metadata } from "next";
import Link from "@/i18n/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, Mail, Search, Users } from "lucide-react";
import { requireRole } from "@/lib/access/access";
import { PageHeader } from "@/components/dashboard/stat-card";
import { buttonVariants } from "@/components/ui/button";
import { collabDb } from "@/lib/collaborators/server";
import { ownProjectCollaborators, searchBusinesses } from "@/lib/collaborators/store";
import { MAX_NEW_PER_ORG_PER_DAY, MAX_PER_PROJECT, ROLE_MAX, NAME_MAX, searchQuery } from "@/lib/collaborators/rules";
import { removeCollaboratorAction, resendCollaboratorAction, tagCollaboratorAction } from "@/lib/collaborators/actions";
import { Notice } from "@/components/collaborators/notice";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate } from "@/i18n/format";
import { hasLocale, localizePath } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").collab.meta.project, robots: { index: false, follow: false } };
}

const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * Tag the businesses that worked on one project: search listed companies,
 * or invite one by email. Each tag waits for the other business to confirm;
 * nothing public changes until it does.
 */
export default async function ProjectCollaboratorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; done?: string; problem?: string }>;
}) {
  await setLangFrom(params);
  const lang = getLang();
  const t = getT("collab");
  const tp = t.project;
  const session = await requireRole(["trade", "supplier"]);
  const org = session.organization;
  if (!org) redirect(localizePath("/onboarding", lang));
  const { id } = await params;
  const { q, done, problem } = await searchParams;

  const db = await collabDb();
  if (!db) {
    return (
      <>
        <PageHeader title={tp.title} />
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">{t.off}</p>
      </>
    );
  }
  const scope = { userId: session.userId, orgId: org.id };
  const data = await ownProjectCollaborators(db, scope, id);
  if (!data) notFound();
  const { project, collaborators } = data;
  const query = searchQuery(q);
  const hits = query ? await searchBusinesses(db, scope, query) : [];
  const taggedOrgs = new Set(collaborators.filter((c) => c.status === "pending" || c.status === "confirmed").map((c) => c.orgId));
  const closed = project.status === "archived" || project.status === "rejected";
  const isPublic = project.status === "published" && project.visibility === "public";

  return (
    <>
      <Link href="/dashboard/projects" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> {tp.back}
      </Link>
      <PageHeader title={tp.title} description={tp.intro} />
      <p className="mb-4 text-sm font-medium">{fmt(tp.projectFor, { title: project.title })}</p>
      <Notice done={done} problem={problem} t={t} limits={{ project: MAX_PER_PROJECT, daily: MAX_NEW_PER_ORG_PER_DAY }} />
      {!isPublic && !closed && <p className="mb-4 rounded-lg bg-secondary p-3 text-sm text-muted-foreground">{tp.notPublic}</p>}

      {!closed && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="find-h" className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="find-h" className="flex items-center gap-2 text-base font-semibold"><Search className="size-4 text-teal-600" /> {tp.searchLabel}</h2>
            <form method="get" className="mt-3 flex gap-2">
              <label htmlFor="collab-q" className="sr-only">{tp.searchLabel}</label>
              <input id="collab-q" name="q" defaultValue={query ?? ""} minLength={2} maxLength={60} required placeholder={tp.searchPlaceholder} className={field} />
              <button type="submit" className={buttonVariants({ variant: "outline" })}>{tp.search}</button>
            </form>
            {query && hits.length === 0 && <p className="mt-3 text-sm text-muted-foreground">{fmt(tp.noHits, { q: query })}</p>}
            {hits.length > 0 && (
              <ul className="mt-3 divide-y divide-border">
                {hits.map((h) => (
                  <li key={h.id} className="py-3">
                    <p className="text-sm font-semibold">{h.name}</p>
                    <p className="text-xs text-muted-foreground">{[h.city, h.province].filter(Boolean).join(", ")}</p>
                    {taggedOrgs.has(h.id) ? (
                      <p className="mt-1 text-xs text-muted-foreground">{t.problems.duplicate}</p>
                    ) : (
                      <form action={tagCollaboratorAction} className="mt-2 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="caseStudyId" value={project.id} />
                        <input type="hidden" name="mode" value="existing" />
                        <input type="hidden" name="orgId" value={h.id} />
                        <label className="min-w-0 flex-1 text-xs text-muted-foreground">
                          {tp.roleLabel}
                          <input name="role" required maxLength={ROLE_MAX} placeholder={tp.rolePlaceholder} className={`${field} mt-1`} />
                        </label>
                        <button type="submit" className={buttonVariants({ size: "sm" })}>{tp.tag}</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="invite-h" className="rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 id="invite-h" className="flex items-center gap-2 text-base font-semibold"><Mail className="size-4 text-teal-600" /> {tp.inviteTitle}</h2>
            <form action={tagCollaboratorAction} className="mt-3 grid gap-3">
              <input type="hidden" name="lang" value={lang} />
              <input type="hidden" name="caseStudyId" value={project.id} />
              <input type="hidden" name="mode" value="email" />
              <label className="text-xs text-muted-foreground">
                {tp.inviteName}
                <input name="name" required maxLength={NAME_MAX} className={`${field} mt-1`} />
              </label>
              <label className="text-xs text-muted-foreground">
                {tp.inviteEmail}
                <input name="email" type="email" required maxLength={254} autoComplete="off" className={`${field} mt-1`} />
              </label>
              <label className="text-xs text-muted-foreground">
                {tp.roleLabel}
                <input name="role" required maxLength={ROLE_MAX} placeholder={tp.rolePlaceholder} className={`${field} mt-1`} />
              </label>
              <p className="text-xs text-muted-foreground">{tp.inviteNote}</p>
              <button type="submit" className={buttonVariants({ className: "justify-self-start" })}>{tp.invite}</button>
            </form>
          </section>
        </div>
      )}

      <section aria-labelledby="list-h" className="mt-6">
        <h2 id="list-h" className="flex items-center gap-2 text-base font-semibold"><Users className="size-4 text-teal-600" /> {tp.listTitle}</h2>
        {collaborators.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">{tp.none}</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {collaborators.map((c) => {
              const canResend = c.canResend;
              return (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold">
                      {c.orgName ?? c.inviteName}
                      {c.orgSlug && (
                        <Link href={`/directory/${c.orgSlug}`} className="ml-2 text-xs font-medium text-teal-ink hover:underline">{tp.viewProfile}</Link>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.role}. {tp.status[c.status]}
                      {c.status === "pending" && <>. {c.notifiedAt ? fmt(tp.emailedOn, { date: formatDate(c.notifiedAt, lang) }) : tp.notEmailed}</>}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canResend && (
                      <form action={resendCollaboratorAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="caseStudyId" value={project.id} />
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className={buttonVariants({ size: "sm", variant: "outline" })}>{tp.resend}</button>
                      </form>
                    )}
                    {(c.status === "pending" || c.status === "confirmed") && (
                      <form action={removeCollaboratorAction}>
                        <input type="hidden" name="lang" value={lang} />
                        <input type="hidden" name="caseStudyId" value={project.id} />
                        <input type="hidden" name="back" value="project" />
                        <input type="hidden" name="id" value={c.id} />
                        <button type="submit" className={buttonVariants({ size: "sm", variant: "ghost" })}>{tp.remove}</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
