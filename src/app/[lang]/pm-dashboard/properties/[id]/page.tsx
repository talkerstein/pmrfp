import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ArrowLeft, ArrowRight, Check, ClipboardList, ExternalLink, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { TaskForm, VendorForm } from "@/components/properties/forms";
import {
  AttentionClear, AttentionList, Hidden, LinkPicker, SectionHead, StatusNote, TapButton, addressLine, propertiesBlocked, propertiesPm,
} from "@/components/properties/ui";
import { whenText } from "@/components/properties/copy";
import { isDemoMode } from "@/lib/access/access";
import { getCategories } from "@/lib/data/taxonomy";
import { getMyTrustedList } from "@/lib/trusted/data";
import { contractStatus } from "@/lib/contracts/rules";
import { certStatus, daysUntil, isoDay } from "@/lib/vendor-certs/rules";
import {
  archivePropertyAction, assignKnownVendorAction, assignTrustedTradeAction, deleteTaskAction, linkRecordsAction, removeVendorAction,
  toggleTaskAction, unlinkRecordAction,
} from "@/lib/properties/actions";
import {
  attentionFor, buildAttention, certificateMatchesVendor, contractTitle, knownVendors, propertyCertificates, suggestLinks,
  type CertificateRecord, type RecordType,
} from "@/lib/properties/rules";
import { loadProperty, propertiesAvailable } from "@/lib/properties/store";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatDate, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").properties.meta.title };
}

const pill = "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium";
const STATUS_PILL = {
  good: `${pill} border-teal-200 bg-teal-50 text-teal-800`,
  soon: `${pill} border-amber-200 bg-amber-50 text-amber-800`,
  bad: `${pill} border-red-200 bg-red-50 text-red-700`,
  none: `${pill} border-slate-200 bg-slate-50 text-slate-700`,
};

/**
 * /pm-dashboard/properties/[id] — one building's workspace: what needs
 * doing, maintenance, assigned vendors (with their insurance from the
 * tracker), and its contracts, certificates, RFPs, bid comparisons and
 * roster from the existing tools, linked rather than copied. History last.
 */
export default async function PropertyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  await setLangFrom(params);
  const t = getT("properties");
  const certTypes = getT("certsClient").types;
  const lang = getLang();
  const { id } = await params;
  const { m } = await searchParams;
  const { session, country } = await propertiesPm();
  const header = <PageHeader title={t.title} />;
  const ready = !isDemoMode() && (await propertiesAvailable());
  const blocked = propertiesBlocked({ session, header, t, ready });
  if (blocked || !session.organization) return blocked;

  const back = (
    <Link href="/pm-dashboard/properties" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5" /> {t.workspace.back}
    </Link>
  );
  const w = z.uuid().safeParse(id).success ? await loadProperty({ userId: session.userId, orgId: session.organization.id }, id) : null;
  if (!w) {
    return (
      <div>
        {back}
        <EmptyState title={t.blocked.notFoundTitle} description={t.blocked.notFoundBody}>
          <Link href="/pm-dashboard/properties" className={buttonVariants()}>{t.blocked.back}</Link>
        </EmptyState>
      </div>
    );
  }

  const p = w.property;
  const live = !p.archived_at;
  const today = isoDay(new Date());
  const input = { ...w, today, properties: [p], tasks: w.tasks.filter((x) => x.status === "open") };
  const attention = attentionFor(buildAttention(input), p.id);
  const names = new Map([[p.id, p.name]]);
  const linked = (type: RecordType) => new Set(w.links.filter((l) => l.record_type === type).map((l) => l.record_id));
  const linkedContracts = w.contracts.filter((c) => linked("contract").has(c.id));
  const linkedRfps = w.rfps.filter((r) => linked("rfp").has(r.id));
  const linkedComparisons = w.comparisons.filter((c) => linked("comparison").has(c.id));
  const linkedRosters = w.rosters.filter((r) => linked("roster").has(r.id));
  const certs = propertyCertificates(p.id, w.vendors, w.certificates, w.links);
  const linkedCerts = linked("certificate");
  const suggestions = live ? suggestLinks(p, w, w.links) : [];
  const known = live ? knownVendors(p.id, w.vendors, w) : [];
  const assignedOrgs = new Set(w.vendors.map((v) => v.vendor_organization_id).filter(Boolean));
  const trusted = live ? (await getMyTrustedList(session.userId)).trades.filter((x) => !assignedOrgs.has(x.organizationId)) : [];
  const trades = live ? (await getCategories().catch(() => [])).map((c) => ({ value: c.slug, label: tradeName(c.name, lang) })) : [];
  const vendorName = new Map(w.vendors.map((v) => [v.id, v.vendor_name]));
  const open = w.tasks.filter((x) => x.status === "open");
  const done = w.tasks.filter((x) => x.status === "done").sort((a, b) => (b.completed_at ?? "").localeCompare(a.completed_at ?? "")).slice(0, 10);
  const date = (d: string) => formatDate(d, lang);
  const certLabel = (c: CertificateRecord) => certTypes[country][c.cert_type as keyof (typeof certTypes)["CA"]] ?? c.cert_type;
  const certPill = (expires: string | null) => {
    const s = certStatus(expires, today);
    const text = s === "missing" ? t.vendors.insurance.missing : fmt(t.vendors.insurance[s], { date: date(expires as string) });
    return <span className={STATUS_PILL[s === "valid" ? "good" : s === "expiring" ? "soon" : s === "expired" ? "bad" : "none"]}>{text}</span>;
  };
  /** Records of one type the company has that are not linked here yet, as picker options. */
  const unlinkedOptions = <T extends { id: string }>(type: RecordType, rows: T[], label: (r: T) => string) =>
    rows.filter((r) => !linked(type).has(r.id)).map((r) => ({ value: `${type}:${r.id}`, label: label(r) }));
  const unlink = (type: RecordType, recordId: string, title: string) =>
    live ? (
      <TapButton action={unlinkRecordAction} lang={lang} propertyId={p.id} fields={{ record_type: type, record_id: recordId, title }}
        label={t.records.unlink} icon={<X className="size-3.5" />} />
    ) : null;
  const linkOne = (type: RecordType) => fmt(t.records.linkOne, { kind: t.records.kindNames[type] });

  return (
    <div>
      {back}
      <PageHeader
        title={p.name}
        description={[addressLine(p), p.property_type ? t.types[p.property_type] : null, p.units !== null ? plural(p.units, t.list.units) : null].filter(Boolean).join(" · ")}
        action={
          <div className="flex flex-wrap gap-2">
            <Link href={`/pm-dashboard/properties/report?property=${p.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <ClipboardList className="size-3.5" /> {t.workspace.report}
            </Link>
            <Link href={`/pm-dashboard/properties/${p.id}/edit`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Pencil className="size-3.5" /> {t.workspace.edit}
            </Link>
          </div>
        }
      />
      <StatusNote m={m} t={t} />

      {!live && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <p className="text-sm font-medium text-amber-900">{t.workspace.archived}</p>
          {w.canAdmin && (
            <TapButton action={archivePropertyAction} lang={lang} propertyId={p.id} fields={{ archive: "0" }} label={t.workspace.restore}
              variant="outline" icon={<RotateCcw className="size-3.5" />} />
          )}
        </div>
      )}

      {p.notes && <p className="mb-6 whitespace-pre-line rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">{p.notes}</p>}

      {live && (
        <section className="mb-8">
          <SectionHead title={t.workspace.attentionTitle} count={attention.length} />
          {attention.length ? (
            <AttentionList items={attention} t={t} lang={lang} names={names} showProperties={false} />
          ) : (
            <AttentionClear title={t.workspace.attentionEmpty} body={t.attention.emptyBody} />
          )}
        </section>
      )}

      {suggestions.length > 0 && (
        <section className="mb-8 rounded-lg border border-teal-300 bg-teal-50/60 p-4">
          <h2 className="text-base font-semibold">{fmt(t.workspace.suggestTitle, { name: p.name })}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t.workspace.suggestBody}</p>
          <form action={linkRecordsAction} className="mt-3">
            <Hidden lang={lang} propertyId={p.id} />
            <ul className="space-y-1.5">
              {suggestions.map((s) => (
                <li key={`${s.record_type}:${s.record_id}`}>
                  <label className="flex items-start gap-2 text-sm">
                    <input type="checkbox" name="record" value={`${s.record_type}:${s.record_id}`} defaultChecked className="mt-0.5 size-4" />
                    <span><span className="text-muted-foreground">{t.records.kindNames[s.record_type]}:</span> {s.title}</span>
                  </label>
                </li>
              ))}
            </ul>
            <button type="submit" className={`mt-3 ${buttonVariants({ size: "sm" })}`}>{t.workspace.suggestCta}</button>
          </form>
        </section>
      )}

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Maintenance */}
        <section className="lg:col-span-2">
          <SectionHead id="tasks" title={t.workspace.sections.tasks} count={open.length} />
          {live && (
            <TaskForm propertyId={p.id} vendors={w.vendors.map((v) => ({ value: v.id, label: v.vendor_name }))} copy={t.tasks} errors={t.errors} open={w.tasks.length === 0} />
          )}
          {open.length === 0 && done.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground"><strong className="text-foreground">{t.tasks.emptyTitle}.</strong> {t.tasks.emptyBody}</p>
          ) : (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border bg-card">
              {open.map((task) => {
                const days = task.due_on ? daysUntil(task.due_on, today) : null;
                const late = days !== null && days < 0;
                return (
                  <li key={task.id} id={`task-${task.id}`} className="flex flex-wrap items-start justify-between gap-3 p-4 scroll-mt-24 target:bg-teal-50/60">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{task.title}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                        <span className={STATUS_PILL.none}>{t.tasks.kinds[task.kind as keyof typeof t.tasks.kinds] ?? task.kind}</span>
                        {(task.priority === "urgent" || task.priority === "high") && (
                          <span className={task.priority === "urgent" ? STATUS_PILL.bad : STATUS_PILL.soon}>{t.tasks.priorities[task.priority]}</span>
                        )}
                        <span className={late ? "font-medium text-red-700" : ""} title={task.due_on ? date(task.due_on) : undefined}>
                          {days === null ? t.tasks.noDue : late ? fmt(t.tasks.overdue, { days: plural(-days, t.when.days) }) : fmt(t.tasks.due, { when: whenText(days, t.when) })}
                        </span>
                        {task.repeat_months > 0 && <span>· {t.tasks.repeats[String(task.repeat_months) as keyof typeof t.tasks.repeats]}</span>}
                        {task.vendor_id && vendorName.get(task.vendor_id) && <span>· {vendorName.get(task.vendor_id)}</span>}
                      </div>
                      {task.details && <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{task.details}</p>}
                    </div>
                    {live && (
                      <div className="flex flex-wrap gap-1">
                        <TapButton action={toggleTaskAction} lang={lang} propertyId={p.id} fields={{ task_id: task.id, done: "1" }} label={t.tasks.markDone}
                          variant="outline" icon={<Check className="size-3.5" />} />
                        <TapButton action={deleteTaskAction} lang={lang} propertyId={p.id} fields={{ task_id: task.id }} label={t.tasks.delete}
                          icon={<Trash2 className="size-3.5" />} />
                      </div>
                    )}
                  </li>
                );
              })}
              {done.length > 0 && (
                <li className="bg-muted/30 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.tasks.doneTitle}</p>
                  <ul className="mt-2 space-y-1.5">
                    {done.map((task) => (
                      <li key={task.id} id={`task-${task.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="text-muted-foreground line-through">{task.title}</span>
                        <span className="flex items-center gap-2 text-xs text-muted-foreground">
                          {task.completed_at && fmt(t.tasks.doneOn, { date: date(task.completed_at) })}
                          {live && (
                            <TapButton action={toggleTaskAction} lang={lang} propertyId={p.id} fields={{ task_id: task.id, done: "0" }} label={t.tasks.reopen} />
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </li>
              )}
            </ul>
          )}
        </section>

        {/* Vendors */}
        <section className="lg:col-span-2">
          <SectionHead id="vendors" title={t.workspace.sections.vendors} count={w.vendors.length} />
          {w.vendors.length === 0 ? (
            <p className="mb-3 text-sm text-muted-foreground"><strong className="text-foreground">{t.vendors.emptyTitle}.</strong> {t.vendors.emptyBody}</p>
          ) : (
            <ul className="mb-3 grid gap-3 md:grid-cols-2">
              {w.vendors.map((v) => {
                const own = w.certificates.filter((c) => certificateMatchesVendor(c, v));
                const latest = own.reduce<CertificateRecord | null>((best, c) => (!best || (c.expires_on ?? "") > (best.expires_on ?? "") ? c : best), null);
                return (
                  <li key={v.id} className="rounded-lg border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold">{v.vendor_name}</p>
                        {(v.service || v.trade_slug) && (
                          <p className="text-sm text-muted-foreground">
                            {[v.service, v.trade_slug ? trades.find((x) => x.value === v.trade_slug)?.label ?? null : null].filter(Boolean).join(" · ")}
                          </p>
                        )}
                      </div>
                      {live && (
                        <TapButton action={removeVendorAction} lang={lang} propertyId={p.id} fields={{ vendor_id: v.id }} label={t.vendors.remove} />
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                      {certPill(latest?.expires_on ?? null)}
                      {latest && <span className="text-xs text-muted-foreground">{certLabel(latest)}</span>}
                    </div>
                    {(v.contact_name || v.contact_email || v.contact_phone) && (
                      <p className="mt-2 text-sm text-muted-foreground">
                        {v.contact_name && <span>{v.contact_name} </span>}
                        {v.contact_email && <a href={`mailto:${v.contact_email}`} className="hover:text-foreground hover:underline">{v.contact_email}</a>}
                        {v.contact_email && v.contact_phone && " · "}
                        {v.contact_phone && <a href={`tel:${v.contact_phone.replace(/[^\d+]/g, "")}`} className="hover:text-foreground hover:underline">{v.contact_phone}</a>}
                      </p>
                    )}
                    {v.notes && <p className="mt-1 text-xs text-muted-foreground">{v.notes}</p>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      {v.vendor_slug && (
                        <Link href={`/directory/${v.vendor_slug}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>
                          <ExternalLink className="size-3.5" /> {t.vendors.profile}
                        </Link>
                      )}
                      {(!latest || certStatus(latest.expires_on, today) !== "valid") && (
                        <Link href="/pm-dashboard/vendor-insurance" className={buttonVariants({ size: "sm", variant: "ghost" })}>{t.vendors.addCert}</Link>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {live && (known.length > 0 || trusted.length > 0) && (
            <div className="mb-3 grid gap-3 md:grid-cols-2">
              {known.length > 0 && (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-sm font-semibold">{t.vendors.known}</p>
                  <ul className="mt-2 space-y-1">
                    {known.map((k) => (
                      <li key={`${k.vendor_name}:${k.contact_email ?? ""}`} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{k.vendor_name}</span>
                        <TapButton action={assignKnownVendorAction} lang={lang} propertyId={p.id} variant="outline" label={t.vendors.assign}
                          fields={{ vendor_name: k.vendor_name, contact_email: k.contact_email, trade_slug: k.trade_slug }} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {trusted.length > 0 && (
                <div className="rounded-lg border border-border bg-card p-4">
                  <p className="text-sm font-semibold">{t.vendors.trusted}</p>
                  <ul className="mt-2 space-y-1">
                    {trusted.map((x) => (
                      <li key={x.organizationId} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{x.vendor.name}</span>
                        <TapButton action={assignTrustedTradeAction} lang={lang} propertyId={p.id} variant="outline" label={t.vendors.assign}
                          fields={{ organization_id: x.organizationId }} />
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {live && <VendorForm propertyId={p.id} trades={trades} copy={t.vendors} errors={t.errors} />}
          <Link href="/directory" className={`mt-2 ${buttonVariants({ size: "sm", variant: "link" })}`}>{t.vendors.directory} <ArrowRight className="size-3.5" /></Link>
        </section>

        {/* Contracts */}
        <section>
          <SectionHead id="contracts" title={t.workspace.sections.contracts} count={linkedContracts.length} />
          {linkedContracts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.records.contracts.empty}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {linkedContracts.map((c) => {
                const s = contractStatus(c, today);
                const tone = s.status === "expired" ? "bad" : s.status === "ending" || s.status === "window" ? "soon" : s.status === "active" ? "good" : "none";
                return (
                  <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{contractTitle(c)}</p>
                      {c.vendor_name && c.vendor_name !== contractTitle(c) && <p className="text-xs text-muted-foreground">{c.vendor_name}</p>}
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <span className={STATUS_PILL[tone]}>{fmt(t.records.contracts.status[s.status], { date: s.end ? date(s.end) : "" })}</span>
                        {c.auto_renews && <span className={STATUS_PILL.none}>{t.records.contracts.autoRenews}</span>}
                      </div>
                    </div>
                    <div className="flex gap-1">
                      <Link href="/pm-dashboard/contracts" className={buttonVariants({ size: "sm", variant: "ghost" })}>{t.records.open}</Link>
                      {unlink("contract", c.id, contractTitle(c))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {live && (
            <LinkPicker action={linkRecordsAction} lang={lang} propertyId={p.id} label={linkOne("contract")} pick={t.records.pick} submit={t.records.link}
              options={unlinkedOptions("contract", w.contracts, (c) => [contractTitle(c), c.building_name].filter(Boolean).join(" · "))} />
          )}
          <Link href="/pm-dashboard/contracts" className={`mt-2 ${buttonVariants({ size: "sm", variant: "link" })}`}>{t.records.contracts.add} <ArrowRight className="size-3.5" /></Link>
        </section>

        {/* Insurance certificates */}
        <section>
          <SectionHead id="insurance" title={t.workspace.sections.insurance} count={certs.length} />
          {certs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.records.certificates.empty}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {certs.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{c.vendor_name}</p>
                    <p className="text-xs text-muted-foreground">{certLabel(c)}</p>
                    <div className="mt-1">{certPill(c.expires_on)}</div>
                  </div>
                  <div className="flex items-center gap-1">
                    {linkedCerts.has(c.id) ? unlink("certificate", c.id, c.vendor_name) : <span className="text-xs text-muted-foreground">{t.records.certificates.viaVendor}</span>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {live && (
            <LinkPicker action={linkRecordsAction} lang={lang} propertyId={p.id} label={linkOne("certificate")} pick={t.records.pick} submit={t.records.link}
              options={unlinkedOptions("certificate", w.certificates.filter((c) => !certs.some((x) => x.id === c.id)), (c) => `${c.vendor_name} · ${certLabel(c)}`)} />
          )}
          <Link href="/pm-dashboard/vendor-insurance" className={`mt-2 ${buttonVariants({ size: "sm", variant: "link" })}`}>{t.records.certificates.add} <ArrowRight className="size-3.5" /></Link>
        </section>

        {/* RFPs and bid comparisons */}
        <section>
          <SectionHead id="procurement" title={t.workspace.sections.procurement} count={linkedRfps.length + linkedComparisons.length} />
          {linkedRfps.length + linkedComparisons.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.records.procurement.empty}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {linkedRfps.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{r.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        t.records.procurement.rfpStatus[r.status as keyof typeof t.records.procurement.rfpStatus] ?? r.status,
                        r.deadline && r.status === "published" ? fmt(t.records.procurement.closes, { date: date(r.deadline) }) : null,
                        plural(r.interests, t.attention.interested),
                      ].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Link href={`/pm-dashboard/rfps/${r.id}/interests`} className={buttonVariants({ size: "sm", variant: "ghost" })}>{t.records.open}</Link>
                    {unlink("rfp", r.id, r.title)}
                  </div>
                </li>
              ))}
              {linkedComparisons.map((c) => (
                <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{c.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {[
                        plural(c.bids, t.attention.bids),
                        c.awarded_at ? fmt(t.records.procurement.awardedTo, { company: c.awarded_company ?? "" }) : t.records.procurement.notAwarded,
                      ].join(" · ")}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <Link href={`/pm-dashboard/bid-comparisons/${c.id}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>{t.records.open}</Link>
                    {unlink("comparison", c.id, c.title)}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {live && (
            <>
              <LinkPicker action={linkRecordsAction} lang={lang} propertyId={p.id} label={linkOne("rfp")} pick={t.records.pick} submit={t.records.link}
                options={unlinkedOptions("rfp", w.rfps, (r) => r.title)} />
              <LinkPicker action={linkRecordsAction} lang={lang} propertyId={p.id} label={linkOne("comparison")} pick={t.records.pick} submit={t.records.link}
                options={unlinkedOptions("comparison", w.comparisons, (c) => c.title)} />
            </>
          )}
          <div className="mt-2 flex flex-wrap gap-1">
            <Link href="/pm-dashboard/rfps/new" className={buttonVariants({ size: "sm", variant: "link" })}>{t.records.procurement.post} <ArrowRight className="size-3.5" /></Link>
            <Link href="/pm-dashboard/bid-comparisons" className={buttonVariants({ size: "sm", variant: "link" })}>{t.records.procurement.compare} <ArrowRight className="size-3.5" /></Link>
          </div>
        </section>

        {/* After-hours roster */}
        <section>
          <SectionHead id="roster" title={t.workspace.sections.roster} count={linkedRosters.length} />
          {linkedRosters.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.records.roster.empty}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {linkedRosters.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <p className="text-sm font-medium">{r.building_name}</p>
                  <div className="flex gap-1">
                    <Link href={`/pm-dashboard/roster/${r.id}`} className={buttonVariants({ size: "sm", variant: "ghost" })}>{t.records.roster.open}</Link>
                    {unlink("roster", r.id, r.building_name)}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {live && (
            <LinkPicker action={linkRecordsAction} lang={lang} propertyId={p.id} label={linkOne("roster")} pick={t.records.pick} submit={t.records.link}
              options={unlinkedOptions("roster", w.rosters, (r) => r.building_name)} />
          )}
          <Link href="/pm-dashboard/roster" className={`mt-2 ${buttonVariants({ size: "sm", variant: "link" })}`}>{t.records.roster.build} <ArrowRight className="size-3.5" /></Link>
        </section>

        {/* History */}
        <section className="lg:col-span-2">
          <SectionHead id="history" title={t.workspace.sections.history} />
          {w.activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.history.empty}</p>
          ) : (
            <ol className="divide-y divide-border rounded-lg border border-border bg-card">
              {w.activity.map((a) => (
                <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 p-3 text-sm">
                  <span>
                    <strong className="font-medium">{a.user_name || t.history.someone}</strong>{" "}
                    {fmt(t.history.actions[a.action], { subject: a.subject ?? "" })}
                  </span>
                  <time dateTime={a.created_at} className="text-xs text-muted-foreground">{date(a.created_at)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
