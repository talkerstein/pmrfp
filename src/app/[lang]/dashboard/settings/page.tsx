import Link from "@/i18n/link";
import { requireRole } from "@/lib/access/access";
import { AssistantCard, connectedAssistants } from "@/components/assistant/connections";
import { OpportunityEmailsToggle } from "@/components/dashboard/opportunity-emails-toggle";
import { PageHeader } from "@/components/dashboard/stat-card";
import { readOpportunityEmails } from "@/lib/dashboard/opportunity-emails";
import { fmt } from "@/i18n/format";
import { getT, setLangFrom } from "@/i18n/server";
import type { Metadata } from "next";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dash.meta.settings };
}

export default async function SettingsPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ assistant?: string }> }) {
  await setLangFrom(params);
  const t = getT("dash").settings;
  const session = await requireRole(["trade", "supplier"]);
  const { profile } = session;
  const [connected, emails] = await Promise.all([connectedAssistants(session), readOpportunityEmails(session.userId, profile.email)]);

  return (
    <div className="space-y-6">
      <PageHeader title={t.title} description={t.description} />

      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-base font-semibold">{t.account}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="eyebrow text-muted-foreground">{t.name}</dt>
            <dd className="mt-1 text-sm">{profile.full_name ?? "—"}</dd>
          </div>
          <div>
            <dt className="eyebrow text-muted-foreground">{t.email}</dt>
            <dd className="mt-1 text-sm">{profile.email}</dd>
          </div>
        </dl>
        <p className="mt-5 text-sm text-muted-foreground">
          {t.passwordQ}{" "}
          <Link href="/forgot-password" className="font-medium text-primary hover:underline">
            {t.reset}
          </Link>
        </p>
      </div>

      <div className="rounded-lg border border-border bg-card p-6">
        <h2 className="text-base font-semibold">{t.notifications}</h2>
        {emails && <p className="mt-1 text-sm text-muted-foreground">{t.notificationsHint}</p>}
        <div className="mt-4">
          {emails ? <OpportunityEmailsToggle on={emails.on} label={t.newRfps} saved={t.saved} failed={t.saveFailed} /> : <p className="text-sm">{t.notRead}</p>}
          {emails?.blocked && <p className="mt-2 text-sm" data-emails="blocked">{fmt(t.blocked, { email: profile.email })}</p>}
        </div>
      </div>

      {connected && <AssistantCard connected={connected} owner={session.userId} pro={session.hasTradeAccess} failed={(await searchParams).assistant === "failed"} />}
    </div>
  );
}
