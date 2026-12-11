import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { PrintButton } from "@/components/roster/print-button";
import { addressLine, propertiesBlocked, propertiesPm } from "@/components/properties/ui";
import { attentionText } from "@/components/properties/copy";
import { isDemoMode } from "@/lib/access/access";
import { contractStatus } from "@/lib/contracts/rules";
import { certStatus, isoDay } from "@/lib/vendor-certs/rules";
import {
  attentionFor, buildAttention, certificateMatchesVendor, commandStats, contractTitle, propertyCertificates, type CertificateRecord, type PropertyRow,
} from "@/lib/properties/rules";
import { loadCommandCentre, propertiesAvailable } from "@/lib/properties/store";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatDate, plural } from "@/i18n/format";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").properties.meta.reportTitle, robots: { index: false, follow: false } };
}

/** Completed maintenance counted in the report. */
const COMPLETED_DAYS = 90;

/** One report heading with its rows, or "None." */
function ReportList({ title, rows, none }: { title: string; rows: string[]; none: string }) {
  return (
    <div className="mt-4 break-inside-avoid">
      <h3 className="text-sm font-semibold">{title}</h3>
      {rows.length ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">{rows.map((r, i) => <li key={i}>{r}</li>)}</ul>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{none}</p>
      )}
    </div>
  );
}

/**
 * /pm-dashboard/properties/report[?property=id] — a printable board report
 * for one property or all of them, built only from the company's records.
 * Sections with nothing in them say "None." rather than padding the page.
 */
export default async function BoardReportPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ property?: string }> }) {
  await setLangFrom(params);
  const t = getT("properties");
  const certTypes = getT("certsClient").types;
  const lang = getLang();
  const { property } = await searchParams;
  const { session, country } = await propertiesPm();
  const header = <PageHeader title={t.report.title} />;
  const ready = !isDemoMode() && (await propertiesAvailable());
  const blocked = propertiesBlocked({ session, header, t, ready });
  if (blocked || !session.organization) return blocked;

  const now = new Date();
  const today = isoDay(now);
  const since = new Date(now.getTime() - COMPLETED_DAYS * 86_400_000).toISOString();
  const data = await loadCommandCentre({ userId: session.userId, orgId: session.organization.id }, undefined, since);
  const input = { ...data, today, tasks: data.tasks.filter((x) => x.status === "open") };
  const items = buildAttention(input);
  const stats = commandStats(input, items);
  const one = property && z.uuid().safeParse(property).success ? data.properties.find((p) => p.id === property && !p.archived_at) : undefined;
  const scope: PropertyRow[] = one ? [one] : data.properties.filter((p) => !p.archived_at);
  const date = (d: string) => formatDate(d, lang);
  const certLabel = (c: CertificateRecord) => certTypes[country][c.cert_type as keyof (typeof certTypes)["CA"]] ?? c.cert_type;
  const certText = (expires: string | null) => {
    const s = certStatus(expires, today);
    return s === "missing" ? t.vendors.insurance.missing : fmt(t.vendors.insurance[s], { date: date(expires as string) });
  };
  const unlinked = one ? [] : items.filter((i) => i.propertyIds.length === 0);
  const backHref = one ? `/pm-dashboard/properties/${one.id}` : "/pm-dashboard/properties";

  const none = t.report.none;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={backHref} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> {one ? one.name : t.workspace.back}
        </Link>
        {scope.length > 0 && <PrintButton label={t.report.print} />}
      </div>

      <header className="border-b border-border pb-4">
        <h1 className="text-2xl font-semibold tracking-tight">{t.report.title}: {one ? one.name : t.report.portfolio}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{fmt(t.report.prepared, { date: date(now.toISOString()), company: session.organization.name })}</p>
        {!one && scope.length > 0 && (
          <p className="mt-2 text-sm">
            {[
              `${t.stats.properties}: ${stats.properties}`,
              `${t.stats.vendors}: ${stats.vendors}`,
              `${t.stats.renewals}: ${stats.renewals}`,
              `${t.stats.tasks}: ${stats.openTasks}`,
            ].join(" · ")}
          </p>
        )}
      </header>

      {scope.length === 0 ? (
        <div className="mt-6">
          <EmptyState title={t.list.emptyTitle} description={t.list.emptyBody}>
            <Link href="/pm-dashboard/properties/new" className={buttonVariants()}>{t.actions.addProperty}</Link>
          </EmptyState>
        </div>
      ) : (
        scope.map((p, i) => {
          const vendors = data.vendors.filter((v) => v.property_id === p.id);
          const ids = (type: string) => new Set(data.links.filter((l) => l.property_id === p.id && l.record_type === type).map((l) => l.record_id));
          const open = data.tasks.filter((x) => x.property_id === p.id && x.status === "open");
          const done = data.tasks.filter((x) => x.property_id === p.id && x.status === "done");
          const certs = propertyCertificates(p.id, data.vendors, data.certificates, data.links);
          const contracts = data.contracts.filter((c) => ids("contract").has(c.id));
          const rfps = data.rfps.filter((r) => ids("rfp").has(r.id));
          const comparisons = data.comparisons.filter((c) => ids("comparison").has(c.id));
          return (
            <section key={p.id} className={`mt-8 ${i > 0 ? "print:break-before-page" : ""}`}>
              <h2 className="text-xl font-semibold">{p.name}</h2>
              <p className="text-sm text-muted-foreground">
                {[addressLine(p), p.property_type ? t.types[p.property_type] : null, p.units !== null ? plural(p.units, t.list.units) : null].filter(Boolean).join(" · ")}
              </p>
              <ReportList none={none} title={t.report.attention} rows={attentionFor(items, p.id).map((item) => {
                const x = attentionText(item, t);
                return [x.text, x.detail].filter(Boolean).join(" · ");
              })} />
              <ReportList none={none} title={t.report.openTasks} rows={open.map((x) => [x.title, x.due_on ? date(x.due_on) : t.tasks.noDue].join(" · "))} />
              <ReportList none={none} title={t.report.completed} rows={done.map((x) => [x.title, x.completed_at ? date(x.completed_at) : null].filter(Boolean).join(" · "))} />
              <ReportList none={none} title={t.report.vendors} rows={vendors.map((v) => {
                const latest = data.certificates.filter((c) => certificateMatchesVendor(c, v)).reduce<CertificateRecord | null>((b, c) => (!b || (c.expires_on ?? "") > (b.expires_on ?? "") ? c : b), null);
                return [v.vendor_name, v.service, certText(latest?.expires_on ?? null)].filter(Boolean).join(" · ");
              })} />
              <ReportList none={none} title={t.report.contracts} rows={contracts.map((c) => {
                const s = contractStatus(c, today);
                return [contractTitle(c), fmt(t.records.contracts.status[s.status], { date: s.end ? date(s.end) : "" })].join(" · ");
              })} />
              <ReportList none={none} title={t.report.insurance} rows={certs.map((c) => [c.vendor_name, certLabel(c), certText(c.expires_on)].join(" · "))} />
              <ReportList none={none} title={t.report.procurement} rows={[
                ...rfps.map((r) => [r.title, t.records.procurement.rfpStatus[r.status as keyof typeof t.records.procurement.rfpStatus] ?? r.status, plural(r.interests, t.attention.interested)].join(" · ")),
                ...comparisons.map((c) => [c.title, plural(c.bids, t.attention.bids), c.awarded_at ? fmt(t.records.procurement.awardedTo, { company: c.awarded_company ?? "" }) : t.records.procurement.notAwarded].join(" · ")),
              ]} />
            </section>
          );
        })
      )}

      {unlinked.length > 0 && (
        <section className="mt-8 print:break-before-page">
          <h2 className="text-xl font-semibold">{t.attention.unlinked}</h2>
          <ReportList none={none} title={t.report.attention} rows={unlinked.map((item) => {
            const x = attentionText(item, t);
            return [x.text, x.detail].filter(Boolean).join(" · ");
          })} />
        </section>
      )}

      <p className="mt-10 border-t border-border pt-4 text-xs text-muted-foreground">{t.report.footer}</p>
    </div>
  );
}
