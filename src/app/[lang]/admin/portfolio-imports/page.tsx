import type { Metadata } from "next";
import { requireRole } from "@/lib/access/access";
import { PageHeader } from "@/components/dashboard/stat-card";
import { listVendors } from "@/lib/data/directory";
import { IMPORTED_PORTFOLIOS, IMPORT_HISTORY } from "@/data/portfolio-imports";
import { coverOf, workPath } from "@/lib/portfolio-imports/store";
import { setLangFrom } from "@/i18n/server";

export const metadata: Metadata = { title: "Portfolio Imports · Admin · PMRFP" };
export const dynamic = "force-dynamic";

const day = (iso: string) => iso.slice(0, 10);

/**
 * Admin: what scripts/portfolio-import has put on the site, per company:
 * counts, the permission on file, photos held back for a human look, the
 * profile details found on the company's website (suggestions only, nothing is
 * written to a listing), and the import history. The import itself runs from
 * the repository (crawl, curate, validate, build), so a change is a reviewed
 * pull request and a rollback is one command. English only (admin screen).
 */
export default async function AdminPortfolioImportsPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  await requireRole(["admin", "super_admin"]);
  let live = new Set<string>();
  try {
    live = new Set((await listVendors()).map((v) => v.slug));
  } catch {
    // Directory unreadable: every row shows "not listed" rather than failing the page.
  }

  return (
    <>
      <PageHeader
        title="Portfolio imports"
        description="Work photos brought in from each company's own website. Pages say they were imported, and show only while the company's listing is live. To add or refresh a company: crawl, curate, validate and build with scripts/portfolio-import (see CURATION.md there). To remove one: node scripts/portfolio-import/build.mjs --rollback <slug>."
      />
      {IMPORTED_PORTFOLIOS.length === 0 && <p className="rounded-md bg-secondary/60 px-3 py-2 text-sm">Nothing has been imported yet.</p>}
      <div className="space-y-6">
        {IMPORTED_PORTFOLIOS.map((p) => {
          const projects = p.entries.filter((e) => e.kind === "project").length;
          const suggestions = Object.entries(p.profileSuggestions ?? {}).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0));
          return (
            <section key={p.slug} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-lg font-semibold">
                  <a className="underline" href={`/directory/${p.slug}`}>{p.slug}</a>
                </h2>
                <span className={`rounded px-2 py-0.5 text-xs font-semibold ${live.has(p.slug) ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}`}>
                  {live.has(p.slug) ? "Listing live: work is public" : "Not listed: work is hidden"}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Source: {p.site} · crawled {day(p.crawledAt)} · imported {day(p.importedAt)} · updated {day(p.updatedAt)} · reviewed by {p.reviewedBy}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-5">
                <div><dt className="text-muted-foreground">Images found</dt><dd className="font-semibold">{p.counts.imagesDiscovered}</dd></div>
                <div><dt className="text-muted-foreground">Unique photos</dt><dd className="font-semibold">{p.counts.imagesUnique}</dd></div>
                <div><dt className="text-muted-foreground">Approved</dt><dd className="font-semibold">{p.counts.imagesApproved}</dd></div>
                <div><dt className="text-muted-foreground">Projects</dt><dd className="font-semibold">{projects}</dd></div>
                <div><dt className="text-muted-foreground">Service examples</dt><dd className="font-semibold">{p.entries.length - projects}</dd></div>
              </dl>
              <p className="mt-3 text-sm"><strong>Permission on file:</strong> {p.permission.basis} ({p.permission.confirmedBy}, {p.permission.confirmedOn})</p>

              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-semibold">Entries ({p.entries.length})</summary>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                  {p.entries.map((e) => (
                    <li key={e.slug} className="flex items-center gap-3 text-sm">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={coverOf(e).thumb} alt="" width={64} height={48} loading="lazy" className="h-12 w-16 rounded object-cover" />
                      <a className="underline" href={workPath(p.slug, e.slug)}>{e.title}</a>
                      <span className="text-muted-foreground">{e.kind === "project" ? "Project" : "Example"} · {e.images.length}</span>
                    </li>
                  ))}
                </ul>
              </details>

              {p.flagged.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold">Needs a human look ({p.flagged.length})</summary>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                    {p.flagged.map((f) => <li key={f.id}><code>{f.id}</code>: {f.concern}</li>)}
                  </ul>
                </details>
              )}

              {suggestions.length > 0 && (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-semibold">Profile details found on their website (not applied)</summary>
                  <dl className="mt-2 space-y-1 text-sm">
                    {suggestions.map(([k, v]) => (
                      <div key={k}><dt className="inline font-semibold">{k}: </dt><dd className="inline break-words">{typeof v === "string" ? v : JSON.stringify(v)}</dd></div>
                    ))}
                  </dl>
                </details>
              )}
            </section>
          );
        })}
      </div>

      <h2 className="mb-2 mt-8 text-lg font-semibold">History</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead><tr className="border-b"><th className="py-1 pr-4">When (UTC)</th><th className="pr-4">Company</th><th className="pr-4">Action</th><th className="pr-4">Entries</th><th className="pr-4">Photos</th><th>By</th></tr></thead>
          <tbody>
            {[...IMPORT_HISTORY].reverse().map((h) => (
              <tr key={h.importId + h.action + h.at} className="border-b">
                <td className="py-1 pr-4">{h.at.replace("T", " ").slice(0, 16)}</td><td className="pr-4">{h.slug}</td><td className="pr-4">{h.action}</td><td className="pr-4">{h.entries}</td><td className="pr-4">{h.images}</td><td>{h.by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
