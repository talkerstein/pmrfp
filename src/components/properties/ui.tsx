import type { ReactNode } from "react";
import Link from "@/i18n/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Info } from "lucide-react";
import { DemoBanner } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { isDemoMode, requireRole, type SessionContext } from "@/lib/access/access";
import { getAccountGeo } from "@/lib/visitor-geo.server";
import { rosterCountry } from "@/lib/roster/server";
import type { AttentionItem, PropertyCountry, Severity } from "@/lib/properties/rules";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { attentionText, type P } from "./copy";

/** The signed-in PM and their company's country (province list and wording). */
export async function propertiesPm(): Promise<{ session: SessionContext; country: PropertyCountry }> {
  const session = await requireRole(["property_manager", "real_estate_agent"]);
  const geo = await getAccountGeo(session).catch(() => null);
  return { session, country: rosterCountry(geo?.country, session.organization) };
}

/**
 * What a Command Centre page shows instead of itself: demo mode (no sample
 * buildings, ever), no company yet, or the tables not there yet. Null: go ahead.
 */
export function propertiesBlocked(x: { session: SessionContext; header: ReactNode; t: P; ready: boolean }): ReactNode | null {
  const b = x.t.blocked;
  if (isDemoMode()) {
    return (
      <div>
        <DemoBanner />
        {x.header}
        <EmptyState title={b.notReadyTitle} description={b.demoBody} />
      </div>
    );
  }
  if (!x.session.organization) {
    return (
      <div>
        {x.header}
        <EmptyState title={b.noOrgTitle} description={b.noOrgBody}>
          <Link href="/onboarding" className={buttonVariants()}>{b.noOrgCta}</Link>
        </EmptyState>
      </div>
    );
  }
  if (!x.ready) {
    return (
      <div>
        {x.header}
        <EmptyState title={b.notReadyTitle} description={b.notReadyBody} />
      </div>
    );
  }
  return null;
}

const SEVERITY_STYLE: Record<Severity, { chip: string; icon: typeof AlertTriangle }> = {
  critical: { chip: "border-red-200 bg-red-50 text-red-700", icon: AlertTriangle },
  warning: { chip: "border-amber-200 bg-amber-50 text-amber-800", icon: Clock },
  info: { chip: "border-slate-200 bg-slate-50 text-slate-700", icon: Info },
};

export function SeverityChip({ severity, label }: { severity: Severity; label: string }) {
  const { chip, icon: Icon } = SEVERITY_STYLE[severity];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${chip}`}>
      <Icon className="size-3" /> {label}
    </span>
  );
}

/**
 * The attention list: one row per real item, most urgent first, each with
 * the properties it concerns and a button to where it gets done.
 */
export function AttentionList({ items, t, lang, names, showProperties = true }: {
  items: AttentionItem[];
  t: P;
  lang: Locale;
  /** Property id -> name, for the chips (and to link them). */
  names: Map<string, string>;
  showProperties?: boolean;
}) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border bg-card">
      {items.map((item) => {
        const { text, detail, cta } = attentionText(item, t);
        const props = item.propertyIds.filter((id) => names.has(id));
        return (
          <li key={item.key} className="flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityChip severity={item.severity} label={t.attention.severity[item.severity]} />
                <p className="text-sm font-medium" title={item.date ? formatDate(item.date, lang) : undefined}>{text}</p>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {detail && <span>{detail}</span>}
                {detail && showProperties && <span aria-hidden>·</span>}
                {showProperties && (props.length ? props.map((id) => (
                  <Link key={id} href={`/pm-dashboard/properties/${id}`} className="rounded border border-border px-1.5 py-0.5 hover:border-teal-300 hover:text-foreground">
                    {names.get(id)}
                  </Link>
                )) : <span>{t.attention.unlinked}</span>)}
              </div>
            </div>
            <Link href={item.href} className={buttonVariants({ size: "sm", variant: item.severity === "critical" ? "default" : "outline" })}>
              {cta} <ArrowRight className="size-3.5" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The "nothing needs you" state: says what would show here, invents nothing. */
export function AttentionClear({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-teal-200 bg-teal-50/60 p-4">
      <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-teal-700" />
      <div>
        <p className="text-sm font-semibold">{title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

/** The one-line result of a one-tap action (?m=), from a fixed list. */
export function StatusNote({ m, t }: { m: string | undefined; t: P }) {
  if (!m || !(m in t.messages)) return null;
  const bad = m === "error" || m === "notAllowed" || m === "confirmDelete" || m === "pickRecord";
  return (
    <p role="status" className={`mb-4 rounded-lg border p-3 text-sm font-medium ${bad ? "border-amber-200 bg-amber-50 text-amber-900" : "border-teal-200 bg-teal-50/60 text-teal-900"}`}>
      {t.messages[m as keyof P["messages"]]}
    </p>
  );
}

/** "Section title" with an optional count and right-side action. */
export function SectionHead({ title, count, action, id }: { title: string; count?: number; action?: ReactNode; id?: string }) {
  return (
    <div id={id} className="mb-3 flex flex-wrap items-center justify-between gap-2 scroll-mt-24">
      <h2 className="text-lg font-semibold tracking-tight">
        {title}
        {count !== undefined && count > 0 && <span className="ml-2 text-sm font-normal text-muted-foreground">{count}</span>}
      </h2>
      {action}
    </div>
  );
}

/** Hidden fields every one-tap form sends: the page language and the property. */
export function Hidden({ lang, propertyId, fields = {} }: { lang: Locale; propertyId: string; fields?: Record<string, string | null | undefined> }) {
  return (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="property_id" value={propertyId} />
      {Object.entries(fields).map(([k, v]) => (v === null || v === undefined ? null : <input key={k} type="hidden" name={k} value={v} />))}
    </>
  );
}

/** "Link one of your contracts": a picker of the company's own records not linked yet. */
export function LinkPicker({ action, lang, propertyId, label, options, pick, submit }: {
  action: (fd: FormData) => Promise<void>;
  lang: Locale;
  propertyId: string;
  label: string;
  options: { value: string; label: string }[];
  pick: string;
  submit: string;
}) {
  if (!options.length) return null;
  const id = `link-${propertyId}-${options[0].value.split(":")[0]}`;
  return (
    <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
      <Hidden lang={lang} propertyId={propertyId} />
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
        <select id={id} name="record" required defaultValue="" className="mt-1 h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm">
          <option value="" disabled>{pick}</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>
      <button type="submit" className={buttonVariants({ size: "sm", variant: "secondary" })}>{submit}</button>
    </form>
  );
}

/** A one-tap button (a form with hidden fields). */
export function TapButton({ action, lang, propertyId, fields, label, variant = "ghost", icon }: {
  action: (fd: FormData) => Promise<void>;
  lang: Locale;
  propertyId: string;
  fields?: Record<string, string | null | undefined>;
  label: string;
  variant?: "default" | "outline" | "ghost" | "destructive";
  icon?: ReactNode;
}) {
  return (
    <form action={action} className="inline">
      <Hidden lang={lang} propertyId={propertyId} fields={fields} />
      <button type="submit" className={buttonVariants({ size: "sm", variant })}>{icon}{label}</button>
    </form>
  );
}

/** Address line: street, city, province (postal code), whatever is filled in. */
export function addressLine(p: { address: string | null; city: string | null; province: string | null; postal_code?: string | null }): string {
  return [p.address, p.city, [p.province, p.postal_code].filter(Boolean).join(" ")].filter(Boolean).join(", ");
}
