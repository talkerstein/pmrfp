import type { ReactNode } from "react";
import Link from "@/i18n/link";
import type { StatusSummary } from "@/lib/ads/lifecycle";

export const field = "mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600";
export const primaryBtn = "rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60";
export const quietBtn = "rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-secondary";

export function Notice({ sp }: { sp: Record<string, string | undefined> }) {
  if (sp.error) return <p role="alert" className="mb-4 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{sp.error}</p>;
  if (sp.ok) return <p role="status" className="mb-4 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm text-teal-900">{sp.ok}</p>;
  return null;
}

export function Shell({ title, children, sub }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <nav className="mb-4 flex flex-wrap gap-4 text-sm">
        <Link href="/advertiser" className="font-semibold text-teal-700">Supplier ads</Link>
        <Link href="/advertiser/campaigns/new" className="text-muted-foreground hover:text-foreground">New campaign</Link>
        <Link href="/advertiser/inquiries" className="text-muted-foreground hover:text-foreground">Pricing requests</Link>
      </nav>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {sub && <div className="mt-1 text-sm text-muted-foreground">{sub}</div>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

const TONE: Record<string, string> = {
  approved: "border-teal-300 bg-teal-50 text-teal-900",
  approved_change_in_review: "border-teal-300 bg-teal-50 text-teal-900",
  reserved: "border-teal-300 bg-teal-50 text-teal-900",
  paid: "border-teal-300 bg-teal-50 text-teal-900",
  delivering: "border-teal-300 bg-teal-50 text-teal-900",
  pending_review: "border-amber-300 bg-amber-50 text-amber-900",
  held: "border-amber-300 bg-amber-50 text-amber-900",
  awaiting_payment: "border-amber-300 bg-amber-50 text-amber-900",
  release_scheduled: "border-amber-300 bg-amber-50 text-amber-900",
  past_due: "border-amber-300 bg-amber-50 text-amber-900",
  paused: "border-amber-300 bg-amber-50 text-amber-900",
  changes_requested: "border-red-300 bg-red-50 text-red-900",
  exception: "border-red-300 bg-red-50 text-red-900",
};

export function StatusGrid({ s }: { s: StatusSummary }) {
  const cells: [string, { code: string; label: string }][] = [["Review", s.review], ["Slot", s.inventory], ["Payment", s.payment], ["Delivery", s.delivery]];
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {cells.map(([k, v]) => (
        <div key={k} className={`rounded-xl border px-3 py-2 ${TONE[v.code] ?? "border-border bg-card"}`}>
          <p className="text-[11px] font-medium uppercase tracking-wide opacity-70">{k}</p>
          <p className="text-sm font-semibold">{v.label}</p>
        </div>
      ))}
    </div>
  );
}

export function Stat({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold">{value}</p>
      {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
    </div>
  );
}
