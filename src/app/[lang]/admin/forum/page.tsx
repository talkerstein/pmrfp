import type { Metadata } from "next";
import Link from "@/i18n/link";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { customerAppAuthority } from "../../../../../workers/d1-api/customer-signup";
import { PageHeader, DemoBanner } from "@/components/dashboard/stat-card";
import { ModButtons, ThreadForm } from "@/components/forum/forms";
import { AppointModForm } from "@/components/forum/admin-forms";
import { AutoThreadImport } from "@/components/forum/auto-import";
import { StaffGuideImport } from "@/components/forum/staff-guide-import";
import { HouseThreadsImport } from "@/components/forum/house-threads-import";
import { RecurringRun } from "@/components/forum/recurring-run";
import { isMissingTable } from "@/lib/forum/data";
import { FORUM_CATEGORY_SLUGS } from "@/lib/forum/categories";
import { excerpt } from "@/lib/forum/text";
import { getDictionary } from "@/i18n/dictionaries";
import { setLangFrom } from "@/i18n/server";

export const metadata: Metadata = { title: "Forum · Admin · PMRFP" };

interface QueueItem {
  type: "thread" | "post";
  id: string;
  status: string;
  title: string;
  body: string;
  author: string;
  flags: number;
  createdAt: string;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function loadQueue(): Promise<{ ready: boolean; items: QueueItem[] }> {
  if (isVpsLiveCustomerAuth()) {
    const db = vpsAppDatabase();
    const rows = await db.prepare(`WITH threads AS (
      SELECT 'thread' AS type,t.id,t.status,t.title,t.body,a.handle AS author,t.flag_count AS flags,t.created_at AS createdAt
        FROM forum_threads t JOIN forum_profiles a ON a.user_id=t.author_id
        WHERE (t.status<>'approved' OR t.flag_count>0) AND ${customerAppAuthority} ORDER BY t.created_at DESC LIMIT 100
    ), posts AS (
      SELECT 'post' AS type,p.id,p.status,t.title,p.body,a.handle AS author,p.flag_count AS flags,p.created_at AS createdAt
        FROM forum_posts p JOIN forum_threads t ON t.id=p.thread_id JOIN forum_profiles a ON a.user_id=p.author_id
        WHERE (p.status<>'approved' OR p.flag_count>0) AND ${customerAppAuthority} ORDER BY p.created_at DESC LIMIT 100
    ) SELECT * FROM threads UNION ALL SELECT * FROM posts ORDER BY createdAt DESC`).all<QueueItem>();
    return { ready: rows.success, items: rows.results };
  }
  if (!isServiceConfigured()) return { ready: false, items: [] };
  const db = createServiceClient();
  const [threads, posts] = await Promise.all([
    db.from("forum_threads").select("id,title,body,status,flag_count,created_at,author:forum_profiles!forum_threads_author_fkey(handle)").or("status.neq.approved,flag_count.gt.0").order("created_at", { ascending: false }).limit(100),
    db.from("forum_posts").select("id,body,status,flag_count,created_at,author:forum_profiles!forum_posts_author_fkey(handle),forum_threads(title)").or("status.neq.approved,flag_count.gt.0").order("created_at", { ascending: false }).limit(100),
  ]);
  if (threads.error && isMissingTable(threads.error)) return { ready: false, items: [] };
  const one = (v: any) => (Array.isArray(v) ? v[0] : v);
  const items: QueueItem[] = [
    ...((threads.data ?? []) as any[]).map((r) => ({ type: "thread" as const, id: r.id, status: r.status, title: r.title, body: r.body, author: one(r.author)?.handle ?? "?", flags: r.flag_count, createdAt: r.created_at })),
    ...((posts.data ?? []) as any[]).map((r) => ({ type: "post" as const, id: r.id, status: r.status, title: one(r.forum_threads)?.title ?? "", body: r.body, author: one(r.author)?.handle ?? "?", flags: r.flag_count, createdAt: r.created_at })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { ready: true, items };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Mod queue (held links, reported and hidden posts), community moderator
 * appointments, and the form for clearly labelled "PMRFP Staff" threads
 * (the seeding plan, spec 2.10). No content is seeded from code.
 */
export default async function AdminForumPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  await requireRole(["admin", "super_admin"]);
  const { ready, items } = isDemoMode() ? { ready: false, items: [] } : await loadQueue();
  const names = getDictionary("en").forum.categories;
  const categories = FORUM_CATEGORY_SLUGS.map((slug) => ({ slug, name: names[slug].name }));

  return (
    <div className="space-y-10">
      <PageHeader title="Forum" description="Mod queue, community moderators and staff threads." />
      {isDemoMode() && <DemoBanner />}
      {!ready ? (
        <p className="text-sm text-muted-foreground">The forum moderation queue is unavailable.</p>
      ) : (
        <>
          <section>
            <h2 className="text-lg font-semibold">Mod queue ({items.length})</h2>
            {items.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nothing waiting.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
                {items.map((it) => (
                  <li key={`${it.type}-${it.id}`} className="space-y-2 p-4 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs uppercase">{it.type}</span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">{it.status}</span>
                      {it.flags > 0 && <span className="text-xs text-destructive">{it.flags} reports</span>}
                      <span className="font-medium">{it.title}</span>
                      <span className="text-muted-foreground">by <Link href={`/forum/u/${it.author}`} className="hover:underline">@{it.author}</Link></span>
                    </div>
                    <p className="text-muted-foreground">{excerpt(it.body, 400)}</p>
                    <ModButtons type={it.type} id={it.id} ops={it.status === "approved" ? ["hide", "unhide"] : it.status === "held" ? ["approve", "hide"] : ["unhide"]} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="text-lg font-semibold">Community moderators</h2>
            <p className="mt-1 text-sm text-muted-foreground">Appoint a member (Foreman+ with a clean record, per the spec) to a category. They appear in the forum header.</p>
            <div className="mt-3"><AppointModForm categories={categories} /></div>
          </section>

          <section className="max-w-2xl">
            <h2 className="text-lg font-semibold">Start conversations</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Questions on topics people already argue about, posted by seven PMRFP staff desks with the staff badge.
              Each press posts the next 20, spread across the rooms. Nothing is ever posted twice. Preview first.
            </p>
            <div className="mt-3"><HouseThreadsImport /></div>
          </section>

          <section className="max-w-2xl">
            <h2 className="text-lg font-semibold">Import staff guides</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Reference guides (payment deadlines, liens, bonding, WSIB/WCB clearances, tender portals, licensing) written by the
              PMRFP Team, each with linked official sources. Posted under the &quot;PMRFP Team&quot; staff account with the staff badge,
              dated the moment you import (nothing is backdated), up to 3 pinned per forum. Threads only: no replies, votes or ratings.
              Safe to run twice; the same set can be loaded with briefs/ops/2026-10-09-forum-staff-guides.sql instead. Preview first.
            </p>
            <div className="mt-3"><StaffGuideImport /></div>
          </section>

          <section className="max-w-2xl">
            <h2 className="text-lg font-semibold">Recurring threads</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Posted daily by the cron (/api/cron/forum-recurring, 13:38 UTC), once per period, Canada and the U.S. kept apart.
              PMRFP Board (automatic, real data only, nothing posted when there&apos;s no data): weekly &quot;Open bids this week&quot; per
              trade room and regional room, weekly &quot;Who won public work&quot;, monthly &quot;What jobs sold for&quot; (only where the
              price benchmark has 5+ valued awards). PMRFP Team (staff): a winter &quot;Weather &amp; storm thread&quot; per regional room
              (Nov–Mar, official forecast links only), weekly &quot;What are you working on?&quot;, monthly &quot;Post a picture of your
              current job&quot; and a monthly poll. Replies only ever come from members. Noindex until a member replies. Set
              FORUM_RECURRING=0 to stop. Needs supabase/migrations/20261017000002_forum_rework.sql.
            </p>
            <div className="mt-3"><RecurringRun /></div>
          </section>

          <section className="max-w-2xl">
            <h2 className="text-lg font-semibold">Automatic posts from real tenders &amp; awards</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              One &quot;PMRFP Board · automatic post&quot; thread per real tender, RFP or contract award published in the last 90 days
              (cap 400, trade forums first, out-of-scope work skipped). Dated on the real event date, built only from the record&apos;s
              own fields, no replies, ratings or votes. Noindex until a member replies. New items are added daily by the tender
              import (set FORUM_AUTO_THREADS=0 to stop). Preview first.
            </p>
            <div className="mt-3"><AutoThreadImport /></div>
          </section>

          <section className="max-w-2xl">
            <h2 className="text-lg font-semibold">Post a staff thread</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Posts under your account with a visible &quot;PMRFP Staff&quot; label. This is a community, not a Q&amp;A board: seed a mix.
              Start conversations in the business rooms (a job you are proud of in Show your work, a getting-paid question, a tools thread, a Break room
              thread) next to real trade questions. Real topics only; never post as a fake persona, and never name private individuals.
            </p>
            <div className="mt-4"><ThreadForm categories={categories} firstPost={false} staffOption /></div>
          </section>
        </>
      )}
    </div>
  );
}
