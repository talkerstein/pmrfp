import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ClipboardList, FilePlus2, FileText, Plus, Scale, ShieldCheck, Siren } from "lucide-react";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { AttentionClear, AttentionList, SeverityChip, StatusNote, SectionHead, addressLine, propertiesBlocked, propertiesPm } from "@/components/properties/ui";
import { isDemoMode } from "@/lib/access/access";
import { isoDay } from "@/lib/vendor-certs/rules";
import { buildAttention, commandStats, propertySummaries, suggestLinks } from "@/lib/properties/rules";
import { loadCommandCentre, propertiesAvailable } from "@/lib/properties/store";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { plural } from "@/i18n/format";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").properties.meta.title };
}

/** How many attention rows show before "Show all". */
const FIRST_ROWS = 12;

/**
 * /pm-dashboard/properties — the Property Command Centre: the company's
 * buildings, what needs doing across them (from the existing PM tools and
 * the properties' own tasks), and one tap into each tool. Real rows only.
 */
export default async function PropertiesPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ m?: string; all?: string }> }) {
  await setLangFrom(params);
  const t = getT("properties");
  const lang = getLang();
  const { session } = await propertiesPm();
  const { m, all } = await searchParams;
  const addButton = (
    <Link href="/pm-dashboard/properties/new" className={buttonVariants()}>
      <Plus className="size-4" /> {t.actions.addProperty}
    </Link>
  );
  const header = <PageHeader title={t.title} description={t.description} />;
  const ready = !isDemoMode() && (await propertiesAvailable());
  const blocked = propertiesBlocked({ session, header, t, ready });
  if (blocked || !session.organization) return blocked;

  const data = await loadCommandCentre({ userId: session.userId, orgId: session.organization.id });
  const input = { ...data, today: isoDay(new Date()) };
  const items = buildAttention(input);
  const stats = commandStats(input, items);
  const summaries = new Map(propertySummaries(input, items).map((s) => [s.id, s]));
  const active = data.properties.filter((p) => !p.archived_at);
  const archived = data.properties.filter((p) => p.archived_at);
  const names = new Map(active.map((p) => [p.id, p.name]));
  const shown = all ? items : items.slice(0, FIRST_ROWS);

  // "Add property" is the header's button; these are the other tools, one tap each.
  const actions = [
    { href: "/pm-dashboard/rfps/new", label: t.actions.postRfp, icon: FileText },
    { href: "/pm-dashboard/bid-comparisons", label: t.actions.compareQuotes, icon: Scale },
    { href: "/pm-dashboard/vendor-insurance", label: t.actions.insurance, icon: ShieldCheck },
    { href: "/pm-dashboard/contracts", label: t.actions.contracts, icon: FilePlus2 },
    { href: "/pm-dashboard/roster", label: t.actions.roster, icon: Siren },
    ...(active.length ? [{ href: "/pm-dashboard/properties/report", label: t.actions.report, icon: ClipboardList }] : []),
  ];

  return (
    <div>
      <PageHeader title={t.title} description={t.description} action={addButton} />
      <StatusNote m={m} t={t} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t.stats.properties} value={stats.properties} />
        <StatCard label={t.stats.vendors} value={stats.vendors} />
        <StatCard label={t.stats.renewals} value={stats.renewals} href="/pm-dashboard/contracts" />
        <StatCard
          label={t.stats.tasks}
          value={stats.openTasks}
          hint={stats.overdueTasks ? plural(stats.overdueTasks, t.stats.overdue) : stats.openTasks ? t.stats.noneOverdue : undefined}
        />
      </div>

      <nav aria-label={t.actions.title} className="mt-6 flex flex-wrap gap-2">
        {actions.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Icon className="size-3.5" /> {label}
          </Link>
        ))}
      </nav>

      <section className="mt-8">
        <SectionHead title={t.attention.title} count={items.length} />
        <p className="-mt-2 mb-3 text-sm text-muted-foreground">{t.attention.sub}</p>
        {items.length === 0 ? (
          <AttentionClear title={t.attention.emptyTitle} body={t.attention.emptyBody} />
        ) : (
          <>
            <AttentionList items={shown} t={t} lang={lang} names={names} />
            {shown.length < items.length && (
              <Link href="/pm-dashboard/properties?all=1" className={`mt-3 ${buttonVariants({ variant: "ghost", size: "sm" })}`}>
                {t.attention.showAll.replace("{n}", String(items.length))}
              </Link>
            )}
          </>
        )}
      </section>

      <section className="mt-10">
        <SectionHead title={t.list.title} count={active.length} />
        {active.length === 0 ? (
          <EmptyState title={t.list.emptyTitle} description={t.list.emptyBody}>{addButton}</EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {active.map((p) => {
              const s = summaries.get(p.id);
              const toLink = suggestLinks(p, data, data.links).length;
              const facts = [p.property_type ? t.types[p.property_type] : null, p.units !== null ? plural(p.units, t.list.units) : null].filter(Boolean);
              return (
                <li key={p.id} className="rounded-lg border border-border bg-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link href={`/pm-dashboard/properties/${p.id}`} className="text-base font-semibold hover:underline">{p.name}</Link>
                      {addressLine(p) && <p className="text-sm text-muted-foreground">{addressLine(p)}</p>}
                      {facts.length > 0 && <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p>}
                    </div>
                    {s?.worst ? (
                      <SeverityChip severity={s.worst} label={plural(s.attention, t.list.needs)} />
                    ) : (
                      <span className="shrink-0 text-xs font-medium text-teal-800">{t.list.clear}</span>
                    )}
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">
                    {[
                      plural(s?.vendors ?? 0, t.list.vendors),
                      plural(s?.openTasks ?? 0, t.list.tasks) + (s?.overdueTasks ? ` (${t.list.overdue.replace("{n}", String(s.overdueTasks))})` : ""),
                      plural(s?.linked ?? 0, t.list.linked),
                    ].join(" · ")}
                  </p>
                  {toLink > 0 && <p className="mt-1 text-sm font-medium text-teal-800">{plural(toLink, t.list.suggested)}</p>}
                  <Link href={`/pm-dashboard/properties/${p.id}`} className={`mt-3 ${buttonVariants({ size: "sm" })}`}>{t.list.open}</Link>
                </li>
              );
            })}
          </ul>
        )}

        {archived.length > 0 && (
          <details className="mt-6 rounded-lg border border-border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold">{t.list.archived} ({archived.length})</summary>
            <p className="mt-2 text-xs text-muted-foreground">{t.list.archivedNote}</p>
            <ul className="mt-3 space-y-1">
              {archived.map((p) => (
                <li key={p.id}>
                  <Link href={`/pm-dashboard/properties/${p.id}`} className="text-sm hover:underline">{p.name}</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <p className="mt-8 text-xs text-muted-foreground">{t.note}</p>
    </div>
  );
}
