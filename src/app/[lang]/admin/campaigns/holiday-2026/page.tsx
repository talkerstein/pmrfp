import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { nativeLifecycleDb } from "@/lib/lifecycle/d1";
import { lifecycleLinkBase } from "@/lib/lifecycle/server";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import {
  CAMPAIGN, EXCLUSIONS, EXCLUSION_LABEL, PREHEADER, SUBJECT, dailyCap, planFor, sendEnabled, summarize, type ConsentMode, type Variant,
} from "@/lib/campaigns/holiday-2026/rules";
import { campaignResults, loadCandidates, previewFor, sendQueue, sentLast24h, type CampaignResults } from "@/lib/campaigns/holiday-2026/store";
import { renderHolidayEmail, previewLinks } from "@/lib/campaigns/holiday-2026/email";
import { sendHolidayBatch, sendHolidayTest } from "./actions";

export const metadata: Metadata = { title: "Holiday Campaign · Admin · PMRFP" };
export const dynamic = "force-dynamic";

type SP = Promise<Record<string, string | undefined>>;

const VARIANTS: { key: Variant; label: string }[] = [
  { key: "business", label: "Trades and suppliers" },
  { key: "pm", label: "Property managers" },
  { key: "other", label: "Everyone else" },
];

const FLASH: Record<string, string> = {
  live_only: "Live server only: this page needs the live database.",
  no_unsub: "No unsubscribe signing secret (UNSUBSCRIBE_SECRET), so nothing can be sent.",
  no_sample: "Nobody eligible in that group to preview.",
  test_sent: "Test sent to your own address.",
  test_failed: "The test email failed to send.",
  send_off: "Bulk sending is switched off (HOLIDAY_2026_SEND is set to off on the server).",
  confirm_mismatch: "Not sent: type SEND followed by the same number.",
};

const STOP: Record<string, string> = {
  tables_missing: "the growth tables are not on the database yet",
  auth_unavailable: "the auth database could not be read",
  daily_cap: "today's cap is used up",
  unsubscribe_unavailable: "no unsubscribe signing secret",
  nothing_requested: "nothing requested",
};

/**
 * Admin: the 2026 holiday email. Who would get it and who is left out (and
 * why), the email as real members would see it (desktop and phone), a test
 * to your own inbox, and the bulk send, which needs a typed confirmation
 * (on in code; HOLIDAY_2026_SEND=off on the server locks it). Results below.
 */
export default async function HolidayCampaignPage({ params, searchParams }: { params: Promise<object>; searchParams: SP }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  if (isVpsLiveCustomerAuth() && session.profile.status !== "active") notFound();
  const sp = await searchParams;
  const mode: ConsentMode = sp.mode === "opted_in" ? "opted_in" : "notice";
  const previewVariant: Variant = sp.preview === "pm" || sp.preview === "other" ? sp.preview : "business";
  const base = lifecycleLinkBase();
  const header = (
    <PageHeader
      title="Holiday campaign"
      description={`"${SUBJECT}" · preview text: "${PREHEADER}". Free-user activation email. Nothing goes out from this page without the server switch and a typed confirmation.`}
    />
  );
  const flash = sp.flash === "batch"
    ? `Batch finished: ${sp.sent ?? 0} sent, ${sp.failed ?? 0} failed${sp.stop ? ` (stopped: ${STOP[sp.stop] ?? sp.stop})` : ""}.`
    : sp.flash ? FLASH[sp.flash] : null;

  if (!isVpsLiveCustomerAuth()) {
    const sample = renderHolidayEmail(
      { variant: "business", greetingName: "Alex", percent: 60, tasks: [
        { key: "profile", path: "/dashboard/company/finish" }, { key: "photos", path: "/dashboard/projects/new" },
        { key: "badge", path: "/dashboard/badge" }, { key: "refer", path: "/dashboard/refer" }, { key: "collaborators", path: "/dashboard/collaborators" },
      ] },
      previewLinks(base),
    );
    return (
      <div>
        {header}
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Not the live server: no audience or sending here. Below is a sample layout (made-up name, admin only).</p>
        <Previews html={sample.html} />
      </div>
    );
  }

  let error: string | null = null;
  let loaded: Awaited<ReturnType<typeof loadCandidates>> | null = null;
  try {
    loaded = await loadCandidates(nativeLifecycleDb());
  } catch {
    error = "Couldn't read the audience from the database.";
  }
  if (!loaded) {
    return (
      <div>
        {header}
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p>
      </div>
    );
  }

  const { candidates, growth, authRead } = loaded;
  const summary = summarize(candidates, mode);
  const queue = sendQueue(candidates, mode);
  const sample = queue.find((c) => planFor(c).variant === previewVariant) ?? null;
  const preview = sample ? previewFor(sample, base) : null;
  let results: CampaignResults | null = null;
  let last24 = 0;
  if (growth) {
    [results, last24] = await Promise.all([campaignResults(nativeLifecycleDb().app).catch(() => null), sentLast24h(nativeLifecycleDb().app).catch(() => 0)]);
  }
  const cap = dailyCap();
  const capLeft = Math.max(0, cap - last24);
  const canSend = growth && authRead && sendEnabled() && capLeft > 0 && queue.length > 0;
  const suggested = Math.min(capLeft, queue.length);

  return (
    <div>
      {header}
      {flash && <p className="mb-4 rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900">{flash}</p>}
      {!growth && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The send log is not on the database yet (deploy/vps/member-growth.sql, applied by Dev). The audience below is real; sending stays locked until the tables exist.
        </p>
      )}
      {!authRead && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">The auth database could not be read, so unconfirmed addresses are not filtered in these counts. Sending is locked.</p>
      )}

      <section className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Audience</h2>
          <p className="text-xs text-muted-foreground">
            Consent basis:{" "}
            <a className={mode === "notice" ? "font-semibold underline" : "underline"} href="?mode=notice">sign-up notice (tips emails, default)</a>
            {" · "}
            <a className={mode === "opted_in" ? "font-semibold underline" : "underline"} href="?mode=opted_in">marketing opt-in only (strict)</a>
          </p>
        </div>
        <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <StatCard label="Accounts" value={summary.total} />
          <StatCard label="Eligible" value={summary.eligible} hint={mode === "notice" ? `${summary.eligibleOptedIn} of them ticked marketing` : "marketing opt-in only"} />
          <StatCard label="Trades and suppliers" value={summary.byVariant.business} />
          <StatCard label="Property managers" value={summary.byVariant.pm} />
          <StatCard label="Everyone else" value={summary.byVariant.other} />
          <StatCard label="Canada / US / unknown" value={`${summary.byCountry.CA} / ${summary.byCountry.US} / ${summary.byCountry.unknown}`} />
        </div>
        <AdminTable columns={["Left out because", "People"]}>
          {EXCLUSIONS.map((e) => (
            <TableRow key={e}>
              <TableCell>{EXCLUSION_LABEL[e]}</TableCell>
              <TableCell>{summary.byExclusion[e]}</TableCell>
            </TableRow>
          ))}
        </AdminTable>
        <p className="mt-2 text-xs text-muted-foreground">
          The first reason that applies is counted. Sign-up notice basis: everyone was told at sign-up that PMRFP emails &quot;tips for getting set up&quot;, with an unsubscribe in every email; this campaign uses the same opt-out as those tips emails. Not legal advice.
        </p>
      </section>

      <section className="mb-8">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Preview</h2>
          <p className="text-xs text-muted-foreground">
            {VARIANTS.map((v, i) => (
              <span key={v.key}>
                {i > 0 && " · "}
                <a className={v.key === previewVariant ? "font-semibold underline" : "underline"} href={`?mode=${mode}&preview=${v.key}`}>{v.label}</a>
              </span>
            ))}
          </p>
        </div>
        {sample && preview ? (
          <>
            <p className="mb-3 text-sm text-muted-foreground">
              As {sample.fullName || "(no name)"} ({sample.email}) would get it. Links here go straight to the page; in the real send they are tracked.
            </p>
            <Previews html={preview.html} />
            <form action={sendHolidayTest} className="mt-4 flex flex-wrap items-center gap-3">
              <input type="hidden" name="variant" value={previewVariant} />
              <input type="hidden" name="mode" value={mode} />
              <button className="rounded-md border border-border px-3 py-2 text-sm font-medium hover:bg-muted">Send this as a test to {session.profile.email}</button>
            </form>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Nobody eligible in this group.</p>
        )}
      </section>

      <section className="mb-8 rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-semibold">Send</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {queue.length} still to send. Daily cap {cap} (info@pmrfp.com sends 100 a day, shared with sign-in links); {capLeft} left in the last 24 hours.
          Server switch: <strong>{sendEnabled() ? "on" : "off"}</strong>.
        </p>
        {canSend ? (
          <form action={sendHolidayBatch} className="mt-3 flex flex-wrap items-end gap-3">
            <input type="hidden" name="mode" value={mode} />
            <label className="text-sm">
              How many
              <input name="count" type="number" min={1} max={suggested} defaultValue={suggested} className="mt-1 block w-24 rounded-md border border-border px-2 py-1.5" />
            </label>
            <label className="text-sm">
              Type SEND and the number
              <input name="confirm" placeholder={`SEND ${suggested}`} autoComplete="off" className="mt-1 block w-40 rounded-md border border-border px-2 py-1.5" />
            </label>
            <button className="rounded-md bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-600">Send batch</button>
          </form>
        ) : (
          <p className="mt-3 text-sm text-amber-900">Locked{!growth ? ": send log missing" : !authRead ? ": auth unreadable" : !sendEnabled() ? ": server switch off" : capLeft === 0 ? ": daily cap reached" : ": nobody left to send to"}.</p>
        )}
      </section>

      {results && <Results r={results} />}
      <p className="mt-6 text-xs text-muted-foreground">Campaign id {CAMPAIGN}. UTM: utm_source=pmrfp, utm_medium=email, utm_campaign={CAMPAIGN}, utm_content=the button.</p>
    </div>
  );
}

function Previews({ html }: { html: string }) {
  return (
    <div className="flex flex-wrap items-start gap-6">
      <figure>
        <figcaption className="mb-1 text-xs font-medium text-muted-foreground">Desktop (640px)</figcaption>
        <iframe title="Desktop preview" srcDoc={html} sandbox="" className="h-[1400px] w-[640px] rounded-lg border border-border bg-white" />
      </figure>
      <figure>
        <figcaption className="mb-1 text-xs font-medium text-muted-foreground">Phone (375px)</figcaption>
        <iframe title="Phone preview" srcDoc={html} sandbox="" className="h-[1400px] w-[375px] rounded-lg border border-border bg-white" />
      </figure>
    </div>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");

function Results({ r }: { r: CampaignResults }) {
  const tasks = Object.entries(r.clicksByTask).sort((a, b) => b[1] - a[1]);
  return (
    <section>
      <h2 className="mb-2 text-base font-semibold">Results</h2>
      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Delivered (sent)" value={r.sent} hint={r.failed ? `${r.failed} failed` : undefined} />
        <StatCard label="Unique opens" value={r.uniqueOpens} hint={`${pct(r.uniqueOpens, r.sent)} (images on only)`} />
        <StatCard label="Unique clickers" value={r.uniqueClicks} hint={pct(r.uniqueClicks, r.sent)} />
        <StatCard label="Profiles completed" value={r.after.profilesCompleted} />
        <StatCard label="Projects with photos" value={r.after.photoProjects} />
        <StatCard label="Badges claimed" value={r.after.badgesClaimed} />
        <StatCard label="Shared their referral link" value={r.after.referralShares} />
        <StatCard label="New sign-ups from them" value={r.after.referralSignups} />
        <StatCard label="Collaborators added" value={r.after.collaboratorsAdded} />
        <StatCard label="Now paying" value={r.after.paid} />
      </div>
      <AdminTable columns={["Button", "People who clicked"]}>
        {tasks.length === 0 ? (
          <TableRow><TableCell>No clicks yet</TableCell><TableCell>0</TableCell></TableRow>
        ) : tasks.map(([k, n]) => (
          <TableRow key={k}><TableCell>{k}</TableCell><TableCell>{n}</TableCell></TableRow>
        ))}
      </AdminTable>
      <p className="mt-2 text-xs text-muted-foreground">
        &quot;After&quot; counts only people sent the email, and only what they did after their send time. {r.firstSentAt ? `Sends from ${r.firstSentAt.slice(0, 10)} to ${r.lastSentAt?.slice(0, 10)}.` : ""}
      </p>
    </section>
  );
}
