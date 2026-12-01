import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole, isDemoMode } from "@/lib/access/access";
import { createClient } from "@/lib/supabase/server";
import { PageHeader, DemoBanner } from "@/components/dashboard/stat-card";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/public/empty-state";
import { AdminTable } from "@/components/admin/admin-table";
import { TableCell, TableRow } from "@/components/ui/table";
import { fmtDate, dash } from "@/lib/admin/queries";
import type { UserProfile } from "@/types/db";
import { setLangFrom } from "@/i18n/server";
import { adminConvertVisitorAction } from "@/lib/auth/visitor-upgrade-actions";
import { enableAccountAction } from "@/lib/dedupe/admin-actions";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { readD1 } from "@/lib/lifecycle/d1";
import { activeRequestAdmin } from "@/lib/d1/customer-requests";
import Link from "@/i18n/link";
import { LEAD_ID } from "@/lib/registration/record";
import { validPersonName } from "@/lib/registration/person-name";

export const metadata: Metadata = { title: "Users · Admin · PMRFP" };

const DEMO_USERS: Pick<
  UserProfile,
  "id" | "full_name" | "email" | "primary_role" | "status" | "created_at" | "onboarding_completed"
>[] = [
  { id: "1", full_name: "Daniela Cruz", email: "daniela@northline.ca", primary_role: "trade", status: "active", created_at: "2026-05-20", onboarding_completed: true },
  { id: "2", full_name: "Marcus Webb", email: "marcus@demopg.com", primary_role: "property_manager", status: "active", created_at: "2026-05-12", onboarding_completed: true },
  { id: "3", full_name: "Priya Anand", email: "priya@summitmech.ca", primary_role: "trade", status: "suspended", created_at: "2026-04-30", onboarding_completed: false },
  { id: "5", full_name: "Fresh One Cleaning", email: "info@freshonecleaning.ca", primary_role: "visitor", status: "active", created_at: "2026-10-10", onboarding_completed: true },
  { id: "4", full_name: "Admin User", email: "admin@pmrfp.com", primary_role: "admin", status: "active", created_at: "2026-01-04", onboarding_completed: true },
];

/** Basic filters (?role=, ?setup=, ?name=missing). The lead email's pending link uses ?stage=pending. */
const ROLE_FILTERS: [string, string][] = [
  ["", "All roles"], ["trade", "Trades"], ["supplier", "Suppliers"], ["property_manager", "Buyers"],
  ["real_estate_agent", "Agents"], ["visitor", "Visitors"], ["talent", "Job seekers"],
];

function filterHref(current: Filters, change: Partial<Filters>): string {
  const next = { ...current, ...change };
  const qs = new URLSearchParams();
  if (next.role) qs.set("role", next.role);
  if (next.setup) qs.set("setup", next.setup);
  if (next.name) qs.set("name", next.name);
  const s = qs.toString();
  return s ? `/admin/users?${s}` : "/admin/users";
}

interface Filters { role: string; setup: "" | "done" | "not_finished"; name: "" | "missing" }

function readFilters(sp: { role?: string; setup?: string; name?: string; stage?: string } | undefined): Filters {
  const role = ROLE_FILTERS.some(([v]) => v && v === sp?.role) ? sp!.role! : "";
  // ?stage=pending (from a pending-registration email) shows accounts that have not finished setup.
  const setup = sp?.setup === "done" ? "done" : sp?.setup === "not_finished" || sp?.stage === "pending" ? "not_finished" : "";
  return { role, setup, name: sp?.name === "missing" ? "missing" : "" };
}

export default async function AdminUsersPage({ params, searchParams }: { params: Promise<object>; searchParams?: Promise<{ error?: string; enabled?: string; role?: string; setup?: string; name?: string; stage?: string }> }) {
  await setLangFrom(params);
  const admin = await requireRole(["admin", "super_admin"]);
  const native = isVpsLiveCustomerAuth();
  if (native && admin.profile.status !== "active") notFound();
  const status = await searchParams;

  type UserRow = (typeof DEMO_USERS)[number] & { duplicateSuspension?: boolean };
  let rows: UserRow[] = DEMO_USERS;
  let unavailable = false;
  if (native) {
    try {
      type Row = Omit<UserRow, "onboarding_completed" | "duplicateSuspension"> & { onboarding_completed: number; duplicateSuspension: number | null };
      const data = await readD1<Row>(vpsAppDatabase(), `SELECT u.id,u.full_name,u.email,u.primary_role,u.status,u.created_at,u.onboarding_completed,
        (u.status='suspended' AND 'user.disable_duplicate'=(SELECT a.action FROM audit_logs a
          WHERE a.entity_type='user' AND a.entity_id=u.id AND a.action IN ('user.disable_duplicate','user.enable')
          ORDER BY a.created_at DESC,a.id DESC LIMIT 1)) AS duplicateSuspension
        FROM users_profile u WHERE ${activeRequestAdmin} ORDER BY u.created_at DESC,u.id LIMIT 1000`, admin.userId);
      rows = data.map((row) => ({ ...row, onboarding_completed: row.onboarding_completed === 1, duplicateSuspension: row.duplicateSuspension === 1 }));
    } catch {
      rows = [];
      unavailable = true;
    }
  } else if (!isDemoMode()) {
    const supabase = await createClient();
    const { data } = await supabase
      .from("users_profile")
      .select("id, full_name, email, primary_role, status, created_at, onboarding_completed")
      .order("created_at", { ascending: false })
      .returns<typeof DEMO_USERS>();
    rows = data ?? [];
  }

  const filters = readFilters(status);
  const total = rows.length;
  rows = rows.filter((u) =>
    (!filters.role || u.primary_role === filters.role) &&
    (!filters.setup || (filters.setup === "done") === Boolean(u.onboarding_completed)) &&
    (!filters.name || !validPersonName(u.full_name)));

  return (
    <>
      <PageHeader title="Users" description="Everyone with a PMRFP account. A business that signed up as “Just looking” (visitor) can be switched to a trade or supplier here: their company setup opens the next time they sign in. No email is sent." />
      {isDemoMode() && <DemoBanner />}
      {status?.error && <p role="alert" className="mb-4 text-sm text-red-900">
        {status.error === "enable" ? "Could not re-enable the account. Check for a separate sign-in restriction."
          : "Could not convert the account. Refresh to check its current role."}
      </p>}
      {status?.enabled && <p role="status" className="mb-4 text-sm text-teal-900">Account re-enabled.</p>}

      <nav aria-label="Filter users" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs">
        {ROLE_FILTERS.map(([value, label]) => (
          <Link key={value || "all"} href={filterHref(filters, { role: value })} aria-current={filters.role === value ? "page" : undefined}
            className={`rounded-full border px-2.5 py-1 ${filters.role === value ? "border-teal-600 bg-teal-50 font-medium text-teal-900" : "border-border hover:bg-muted"}`}>{label}</Link>
        ))}
        <span className="mx-1 text-muted-foreground">·</span>
        {([["", "Any setup"], ["done", "Setup done"], ["not_finished", "Setup not finished"]] as const).map(([value, label]) => (
          <Link key={value || "any"} href={filterHref(filters, { setup: value })} aria-current={filters.setup === value ? "page" : undefined}
            className={`rounded-full border px-2.5 py-1 ${filters.setup === value ? "border-teal-600 bg-teal-50 font-medium text-teal-900" : "border-border hover:bg-muted"}`}>{label}</Link>
        ))}
        <span className="mx-1 text-muted-foreground">·</span>
        <Link href={filterHref(filters, { name: filters.name ? "" : "missing" })} aria-current={filters.name ? "page" : undefined}
          className={`rounded-full border px-2.5 py-1 ${filters.name ? "border-teal-600 bg-teal-50 font-medium text-teal-900" : "border-border hover:bg-muted"}`}>No name</Link>
        <span className="ml-auto text-muted-foreground">{rows.length} of {total}</span>
      </nav>

      {unavailable ? <EmptyState title="Accounts could not be loaded" description="Refresh to try again." /> : rows.length === 0 ? (
        <EmptyState title="No users yet" description="New signups will appear here." />
      ) : (
        <AdminTable columns={["Name", "Email", "Role", "Onboarding", "Status", "Joined", ""]}>
          {rows.map((u) => (
            <TableRow key={u.id}>
              <TableCell className="font-medium">
                {LEAD_ID.test(u.id)
                  ? <Link href={`/admin/users/${u.id}`} className="text-teal-800 underline-offset-2 hover:underline">{u.full_name?.trim() || "Name not given"}</Link>
                  : dash(u.full_name)}
              </TableCell>
              <TableCell className="text-muted-foreground">{dash(u.email)}</TableCell>
              <TableCell className="capitalize">{u.primary_role === "visitor" ? "Visitor (just looking)" : u.primary_role.replace(/_/g, " ")}</TableCell>
              <TableCell className="text-muted-foreground">{u.onboarding_completed ? "Done" : "Not finished"}</TableCell>
              <TableCell><StatusBadge status={u.status} /></TableCell>
              <TableCell className="text-muted-foreground">{fmtDate(u.created_at)}</TableCell>
              <TableCell>
                {u.primary_role === "visitor" && u.status === "active" && !isDemoMode() && (
                  <form action={adminConvertVisitorAction} className="flex flex-wrap gap-1.5">
                    <input type="hidden" name="userId" value={u.id} />
                    <button type="submit" name="role" value="trade" className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted">Convert to trade</button>
                    <button type="submit" name="role" value="supplier" className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted">Supplier</button>
                  </form>
                )}
                {native && u.duplicateSuspension && (
                  <form action={enableAccountAction}>
                    <input type="hidden" name="userId" value={u.id} />
                    <input type="hidden" name="back" value="users" />
                    <button type="submit" className="rounded-md border border-border px-2 py-1 text-xs font-medium hover:bg-muted">Re-enable</button>
                  </form>
                )}
              </TableCell>
            </TableRow>
          ))}
        </AdminTable>
      )}
    </>
  );
}
