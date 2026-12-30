import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import Link from "@/i18n/link";
import { localizePath } from "@/i18n/config";
import { getLang, setLangFrom } from "@/i18n/server";
import { requireRole } from "@/lib/access/access";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { ADDRESSES_PER_PRESS, countOldAddresses, shortenOldAddresses } from "@/lib/tracking/stored-addresses";
import { PageHeader } from "@/components/dashboard/stat-card";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

/** The live settings are only there when the server runs, so nothing here may be decided by the build. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Stored addresses · Admin · PMRFP" };

async function shorten() {
  "use server";
  const admin = await requireRole(["admin", "super_admin"]);
  if (!isVpsLiveCustomerAuth()) notFound();
  const changed = await shortenOldAddresses(admin.userId).catch(() => null);
  redirect(`${localizePath("/admin/analytics/addresses", getLang())}?done=${changed ?? "error"}`);
}

/** Admin: how many stored page addresses are still in the older, longer form, and one button that shortens them. */
export default async function StoredAddressesPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ done?: string }> }) {
  await setLangFrom(params);
  const admin = await requireRole(["admin", "super_admin"]);
  if (!isVpsLiveCustomerAuth()) notFound();
  const { done } = await searchParams;
  const places = await countOldAddresses(admin.userId).catch(() => null);
  const total = places?.reduce((sum, p) => sum + p.addresses, 0) ?? 0;
  return (
    <>
      <PageHeader
        title="Stored addresses"
        description="Visits are counted under a page's address without the private last part. Older visits can still have it. This page counts them and removes that part. The visits themselves stay counted."
      />
      {done === "error" && <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">That didn&apos;t work, and nothing was changed. Try again.</p>}
      {done && /^\d+$/.test(done) && <p role="status" className="mb-4 rounded-md bg-teal-50 px-3 py-2 text-sm text-teal-900">Done: {done} addresses shortened.</p>}
      {!places ? (
        <p role="alert" className="text-sm text-red-700">The numbers couldn&apos;t be read. Refresh the page.</p>
      ) : (
        <>
          <AdminTable columns={["Where", "Different addresses", "Rows"]}>
            {places.map((p) => (
              <TableRow key={p.name}>
                <TableCell>{p.name}</TableCell>
                <TableCell>{p.addresses}</TableCell>
                <TableCell>{p.rows}</TableCell>
              </TableRow>
            ))}
          </AdminTable>
          {total === 0 ? (
            <p className="mt-4 text-sm">Nothing left to shorten.</p>
          ) : (
            <form action={shorten} className="mt-4">
              <Button type="submit">Shorten them for good</Button>
              <p className="mt-2 text-sm text-muted-foreground">This can&apos;t be undone. One press does up to {ADDRESSES_PER_PRESS} addresses per line, so with more than that, press again.</p>
            </form>
          )}
        </>
      )}
      <p className="mt-6 text-sm"><Link href="/admin/analytics" className="font-medium text-teal-700 hover:underline">Back to site analytics</Link></p>
    </>
  );
}
