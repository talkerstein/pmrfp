import type { Metadata } from "next";
import Link from "@/i18n/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/dashboard/stat-card";
import { PropertyForm } from "@/components/properties/forms";
import { propertiesBlocked, propertiesPm } from "@/components/properties/ui";
import { isDemoMode } from "@/lib/access/access";
import { provincesFor } from "@/lib/roster/rules";
import { PROPERTY_TYPES } from "@/lib/properties/rules";
import { propertiesAvailable } from "@/lib/properties/store";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").properties.meta.newTitle };
}

/** /pm-dashboard/properties/new — add a property to the company. */
export default async function NewPropertyPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("properties");
  const { session, country } = await propertiesPm();
  const header = <PageHeader title={t.form.addTitle} description={t.form.addIntro} />;
  const ready = !isDemoMode() && (await propertiesAvailable());
  const blocked = propertiesBlocked({ session, header, t, ready });
  if (blocked) return blocked;
  return (
    <div className="max-w-3xl">
      <Link href="/pm-dashboard/properties" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> {t.workspace.back}
      </Link>
      {header}
      <PropertyForm
        country={country}
        provinces={[...provincesFor(country)]}
        types={PROPERTY_TYPES.map((value) => ({ value, label: t.types[value] }))}
        copy={t.form}
        errors={t.errors}
      />
    </div>
  );
}
