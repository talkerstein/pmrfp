import type { Metadata } from "next";
import Link from "@/i18n/link";
import { Archive, ArrowLeft, RotateCcw, Trash2 } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PropertyForm } from "@/components/properties/forms";
import { Hidden, StatusNote, TapButton, propertiesBlocked, propertiesPm } from "@/components/properties/ui";
import { isDemoMode } from "@/lib/access/access";
import { provincesFor } from "@/lib/roster/rules";
import { archivePropertyAction, deletePropertyAction } from "@/lib/properties/actions";
import { PROPERTY_TYPES } from "@/lib/properties/rules";
import { loadProperty, propertiesAvailable } from "@/lib/properties/store";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").properties.meta.editTitle };
}

/**
 * /pm-dashboard/properties/[id]/edit — the details, and (for owners and
 * admins) archive, restore and delete. Delete only after archive, typed.
 */
export default async function EditPropertyPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> }) {
  await setLangFrom(params);
  const t = getT("properties");
  const lang = getLang();
  const { id } = await params;
  const { m } = await searchParams;
  const { session, country } = await propertiesPm();
  const header = <PageHeader title={t.form.editTitle} />;
  const ready = !isDemoMode() && (await propertiesAvailable());
  const blocked = propertiesBlocked({ session, header, t, ready });
  if (blocked || !session.organization) return blocked;

  const w = z.uuid().safeParse(id).success ? await loadProperty({ userId: session.userId, orgId: session.organization.id }, id) : null;
  const back = (
    <Link href={w ? `/pm-dashboard/properties/${id}` : "/pm-dashboard/properties"} className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-3.5" /> {w ? w.property.name : t.workspace.back}
    </Link>
  );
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
  const archived = Boolean(p.archived_at);

  return (
    <div className="max-w-3xl">
      {back}
      {header}
      <StatusNote m={m} t={t} />
      {archived ? (
        <p className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm font-medium text-amber-900">{t.workspace.archived}</p>
      ) : (
        <PropertyForm
          property={p}
          country={country}
          provinces={[...provincesFor(country)]}
          types={PROPERTY_TYPES.map((value) => ({ value, label: t.types[value] }))}
          copy={t.form}
          errors={t.errors}
        />
      )}

      <section className="mt-10 rounded-lg border border-border bg-card p-5">
        <h2 className="text-base font-semibold">{t.manage.title}</h2>
        {!w.canAdmin ? (
          <p className="mt-2 text-sm text-muted-foreground">{t.manage.adminOnly}</p>
        ) : (
          <>
            <p className="mt-2 text-sm text-muted-foreground">{t.manage.archiveBody}</p>
            <div className="mt-3">
              <TapButton action={archivePropertyAction} lang={lang} propertyId={p.id} fields={{ archive: archived ? "0" : "1" }} variant="outline"
                label={archived ? t.manage.restore : t.manage.archive}
                icon={archived ? <RotateCcw className="size-3.5" /> : <Archive className="size-3.5" />} />
            </div>

            <h3 className="mt-6 text-sm font-semibold">{t.manage.deleteTitle}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t.manage.deleteBody}</p>
            {archived ? (
              <form action={deletePropertyAction} className="mt-3 flex flex-wrap items-end gap-2">
                <Hidden lang={lang} propertyId={p.id} />
                <div>
                  <label htmlFor="confirm-delete" className="text-xs font-medium text-muted-foreground">{t.manage.confirmLabel}</label>
                  <Input id="confirm-delete" name="confirm" required pattern="delete" autoComplete="off" className="mt-1 w-48" />
                </div>
                <button type="submit" className={buttonVariants({ variant: "destructive", size: "sm" })}>
                  <Trash2 className="size-3.5" /> {t.manage.delete}
                </button>
              </form>
            ) : (
              <p className="mt-2 text-xs text-muted-foreground">{t.manage.archiveFirst}</p>
            )}
          </>
        )}
      </section>
    </div>
  );
}
