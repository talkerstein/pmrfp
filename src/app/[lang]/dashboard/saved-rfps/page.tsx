import { isCustomerD1Staging, isIsolatedD1Staging, stagingListingSlug } from "@/lib/d1/staging-config";
import { SaveButton } from "@/components/dashboard/save-button";
import Link from "@/i18n/link";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { loadSavedRfps } from "@/lib/d1/saved-page";
import { PageHeader } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/public/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { getT, setLangFrom } from "@/i18n/server";
import type { Metadata } from "next";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").dash.meta.saved };
}

export default async function SavedRfpsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("dash").saved;
  // Saving is free (lib/access/free-actions): trade and supplier accounts.
  const session = await requireRole(["trade", "supplier"]);

  const staging = isIsolatedD1Staging();
  const saved = isDemoMode() && !staging ? [] : await loadSavedRfps(session.userId).catch(() => null);

  return (
    <div>
      <PageHeader
        title={t.title}
        description={t.description}
      />

      {staging && !isCustomerD1Staging() && (
        <div className="mb-4 rounded-lg border bg-card p-4">
          <h2 className="mb-2 font-semibold">Synthetic native-login listing</h2>
          <p className="mb-2 text-sm text-muted-foreground">Save or remove this test listing, then refresh to verify the result.</p>
          <SaveButton rfpSlug={stagingListingSlug} initialSaved={saved?.some(row => row.slug === stagingListingSlug)} />
        </div>
      )}
      {saved === null ? (
        <p role="status">{getT("platformDaily").saved.unavailable}</p>
      ) : saved.length === 0 ? (
        <EmptyState
          title={t.emptyTitle}
          description={t.emptyBody}
        >
          <Link href="/rfps" className={buttonVariants()}>
            {t.browse}
          </Link>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {saved.map((r) => r.status && r.status !== "published" ? (
            <article key={r.slug} className="rounded-lg border border-border bg-card p-5">
              <h3 className="mb-2 text-base font-semibold leading-snug">{r.title}</h3>
              <SaveButton rfpId={r.rfpId} initialSaved removeOnly />
            </article>
          ) : (
            <Link
              key={r.slug}
              href={`/rfps/${r.slug}`}
              className="rounded-lg border border-border bg-card p-5 transition-colors hover:border-teal-400"
            >
              <h3 className="text-base font-semibold leading-snug">{r.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{t.view}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
