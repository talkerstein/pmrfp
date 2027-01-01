import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/i18n/link";
import { requireRole } from "@/lib/access/access";
import { PageHeader, StatCard } from "@/components/dashboard/stat-card";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { setLangFrom } from "@/i18n/server";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { listRegionPages } from "@/lib/data/region-pages";
import { listQualifyingCombos } from "@/lib/data/trade-city";
import { REASON_TEXT, REPORT_ROWS, searchPagesReport, type SearchPagesReport } from "@/lib/seo/search-pages-report";
import type { CountryCode } from "@/lib/visitor-geo";

export const metadata: Metadata = { title: "Search Pages · Admin · PMRFP" };
export const dynamic = "force-dynamic";

const COUNTRIES: { code: CountryCode; name: string }[] = [{ code: "CA", name: "Canada" }, { code: "US", name: "United States" }];
const count = (n: number) => n.toLocaleString("en-CA");

/** Says so when a table is cut, so a short list is never read as the whole one. */
function CutNote({ rows }: { rows: number }) {
  if (rows <= REPORT_ROWS) return null;
  return <p className="mt-2 text-sm text-amber-800">Showing the first {count(REPORT_ROWS)} of {count(rows)}.</p>;
}

/**
 * Admin: which trade × place and region pages are in Google's sitemap, and why
 * the others are held back. Read only: it shows the same decisions the pages
 * and the sitemap use (lib/seo/place-pages). Canada first, then the US, never
 * added together. English only (admin screen).
 */
export default async function AdminSearchPagesPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const session = await requireRole(["admin", "super_admin"]);
  if (isVpsLiveCustomerAuth() && session.profile.status !== "active") notFound();
  const reports: { code: CountryCode; name: string; report: SearchPagesReport }[] = [];
  let missing = false;
  try {
    const [combos, regions] = await Promise.all([listQualifyingCombos(), listRegionPages()]);
    for (const c of COUNTRIES) reports.push({ ...c, report: searchPagesReport(combos, regions, c.code) });
  } catch {
    missing = true;
  }

  return (
    <>
      <PageHeader
        title="Search pages"
        description="Which trade and place pages, and which region pages, are in the sitemap, and why the others are held back. A page that is held back still opens and its links still work. It goes back into search by itself when it gets content of its own."
      />
      {missing && (
        <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          The pages could not be read right now. Reload to try again.
        </p>
      )}
      {!missing && (
        <p className="mb-6 text-sm text-muted-foreground">
          Counts are English pages. The French and Spanish versions of a page follow the same decision.
        </p>
      )}
      {reports.map(({ code, name, report: { tradePlaces, reasons, regions } }) => (
        <section key={code} className="mb-12">
          <h2 className="mb-3 text-lg font-semibold">{name}</h2>
          <div className="mb-6 grid gap-4 sm:grid-cols-4">
            <StatCard label="Trade and place pages in the sitemap" value={count(tradePlaces.inSearch)} hint={`of ${count(tradePlaces.total)} that open`} />
            <StatCard label="Trade and place pages held back" value={count(tradePlaces.heldBack.length)} />
            <StatCard label="Region pages in the sitemap" value={count(regions.inSearch)} hint={`of ${count(regions.total)}`} />
            <StatCard label="Region pages held back" value={count(regions.heldBack.length)} />
          </div>

          {reasons.length > 0 && (
            <div className="mb-8">
              <h3 className="mb-2 font-semibold">Trade and place pages by reason</h3>
              <AdminTable columns={["In the sitemap", "Reason", "Pages"]}>
                {reasons.map((r) => (
                  <TableRow key={r.reason}>
                    <TableCell className={r.indexable ? "font-medium" : "text-muted-foreground"}>{r.indexable ? "Yes" : "No"}</TableCell>
                    <TableCell className="whitespace-normal">{r.text}</TableCell>
                    <TableCell>{count(r.pages)}</TableCell>
                  </TableRow>
                ))}
              </AdminTable>
            </div>
          )}

          {tradePlaces.heldBack.length > 0 && (
            <div className="mb-8">
              <h3 className="mb-2 font-semibold">Trade and place pages held back</h3>
              <AdminTable columns={["Page", "Why", "Same content on", "Companies", "Open", "Past"]}>
                {tradePlaces.heldBack.slice(0, REPORT_ROWS).map((p) => (
                  <TableRow key={p.path}>
                    <TableCell className="font-medium">
                      <Link href={p.path} prefetch={false} className="hover:underline">{p.trade} in {p.place}</Link>
                    </TableCell>
                    <TableCell className="min-w-[240px] whitespace-normal text-xs text-muted-foreground">{p.why}</TableCell>
                    <TableCell className="text-xs">
                      {p.same && <Link href={p.same.path} prefetch={false} className="text-primary hover:underline">{p.same.place}</Link>}
                    </TableCell>
                    <TableCell>{count(p.companies)}</TableCell>
                    <TableCell>{count(p.open)}</TableCell>
                    <TableCell>{count(p.past)}</TableCell>
                  </TableRow>
                ))}
              </AdminTable>
              <CutNote rows={tradePlaces.heldBack.length} />
            </div>
          )}

          {regions.heldBack.length > 0 && (
            <div>
              <h3 className="mb-1 font-semibold">Region pages held back</h3>
              <p className="mb-2 text-sm text-muted-foreground">{REASON_TEXT["too-little"]}.</p>
              <AdminTable columns={["Region", "Companies in search", "Listings, open and past"]}>
                {regions.heldBack.slice(0, REPORT_ROWS).map((p) => (
                  <TableRow key={p.region.slug}>
                    <TableCell className="font-medium">
                      <Link href={`/regions/${p.region.slug}`} prefetch={false} className="hover:underline">{p.region.name}</Link>
                    </TableCell>
                    <TableCell>{count(p.companies)}</TableCell>
                    <TableCell>{count(p.listings)}</TableCell>
                  </TableRow>
                ))}
              </AdminTable>
              <CutNote rows={regions.heldBack.length} />
            </div>
          )}
        </section>
      ))}
    </>
  );
}
