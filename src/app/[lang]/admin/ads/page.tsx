import type { Metadata } from "next";
import Link from "@/i18n/link";
import { setLangFrom } from "@/i18n/server";
import { requireAdsAdmin } from "@/lib/ads/auth";
import { auditTail, billingExceptions, campaignsOverview, deliveryHealth, openCheckouts, outboxProblems, reservationsOverview, reviewQueue } from "@/lib/ads/admin";
import { adsDeliveryEnabled, adsEnvironment, inquiryDelivery, minScore, paymentAdapter } from "@/lib/ads/config";
import { money } from "@/lib/ads/metrics";
import { PLACEMENTS, placementEnabled, type PlacementDef } from "@/lib/ads/placements";
import { all, dayIso } from "@/lib/ads/store";
import { emergencyAction, placementAction, reconcileAction } from "./actions";

export const metadata: Metadata = { title: "Supplier ads · Admin · PMRFP" };

type R = Record<string, unknown>;
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const box = "rounded-xl border border-border bg-card p-4";
const btn = "rounded-lg border border-border px-2 py-1 text-xs font-medium hover:bg-secondary";

export default async function AdminAds({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await setLangFrom(params);
  const sp = await searchParams;
  const { db } = await requireAdsAdmin();
  const since = dayIso(-6);
  const [queue, reservations, campaigns, health, exceptions, checkouts, outbox, auditRows, flagRows] = await Promise.all([
    reviewQueue(db), reservationsOverview(db), campaignsOverview(db), deliveryHealth(db, since), billingExceptions(db), openCheckouts(db), outboxProblems(db), auditTail(db, 30),
    all<{ placement_id: string; enabled: number }>(db, "SELECT placement_id, enabled FROM ad_placement_flags"),
  ]);
  const flags = new Map(flagRows.map((f) => [f.placement_id, Number(f.enabled) === 1]));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Supplier ads</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Delivery: <b>{adsDeliveryEnabled() ? "ON" : "OFF (PMRFP_ADS_ENABLED)"}</b> · Environment: <b>{adsEnvironment()}</b> · Payments: <b>{paymentAdapter()}</b> · Request emails: <b>{inquiryDelivery()}</b> · Match threshold: <b>{minScore()}</b>
        </p>
        {sp.error && <p role="alert" className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-900">{sp.error}</p>}
        {sp.ok && <p role="status" className="mt-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm text-teal-900">{sp.ok}</p>}
      </div>

      <section className={box}>
        <h2 className="font-semibold">Review queue ({queue.length})</h2>
        {queue.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting.</p> : (
          <ul className="mt-2 space-y-1 text-sm">{(queue as R[]).map((q) => <li key={s(q.creative_id)}><Link className="font-medium text-teal-700" href={`/admin/ads/review/${s(q.id)}`}>{s(q.display_name)}: {s(q.headline)}</Link> <span className="text-muted-foreground">v{s(q.version)} · {s(q.inventory_key)}</span></li>)}</ul>
        )}
      </section>

      <section className={box}>
        <h2 className="font-semibold">Placements</h2>
        <table className="mt-2 w-full text-left text-sm"><tbody>
          {(Object.values(PLACEMENTS) as PlacementDef[]).map((p) => {
            const on = placementEnabled(p.id, flags);
            return (
              <tr key={p.id} className="border-t border-border">
                <td className="py-1.5"><b>{p.label}</b> <span className="text-xs text-muted-foreground">{p.priority} · {p.id}</span></td>
                <td>{on ? "On" : p.launchable ? "Off" : "Disabled until validated"}</td>
                <td className="text-right">{p.launchable && (
                  <form action={placementAction} className="inline-flex gap-1"><input type="hidden" name="placement" value={p.id} /><input type="hidden" name="enabled" value={on ? "0" : "1"} /><input name="reason" placeholder="reason" className="w-32 rounded border border-border px-1 text-xs" /><button className={btn}>{on ? "Turn off" : "Turn on"}</button></form>
                )}</td>
              </tr>
            );
          })}
        </tbody></table>
      </section>

      <section className={box}>
        <h2 className="font-semibold">Owned and held slots</h2>
        {reservations.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
          <table className="mt-2 w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th>Key</th><th>Supplier</th><th>Status</th><th>Paid through</th><th>Release</th></tr></thead><tbody>
            {(reservations as R[]).map((r) => <tr key={s(r.inventory_key)} className="border-t border-border"><td className="py-1 font-mono text-xs">{s(r.inventory_key)}</td><td>{s(r.display_name)}</td><td>{s(r.status)}{Number(r.delivery_paused) ? " · paused" : ""}{Number(r.emergency_disabled) ? " · STOPPED" : ""}</td><td>{s(r.paid_through).slice(0, 10) || "—"}</td><td>{s(r.release_at).slice(0, 10)} {s(r.release_reason)}</td></tr>)}
          </tbody></table>
        )}
      </section>

      <section className={box}>
        <h2 className="font-semibold">Campaigns</h2>
        <table className="mt-2 w-full text-left text-sm"><tbody>
          {(campaigns as R[]).map((c) => (
            <tr key={s(c.id)} className="border-t border-border">
              <td className="py-1.5">{s(c.display_name)} · {s(c.name)} <span className="font-mono text-xs text-muted-foreground">{s(c.inventory_key)}</span></td>
              <td>{s(c.config_status)}{c.approved_creative_version_id ? " (has approved ad)" : ""}</td>
              <td className="text-right">
                <form action={emergencyAction} className="inline-flex gap-1"><input type="hidden" name="campaignId" value={s(c.id)} /><input type="hidden" name="disabled" value={Number(c.emergency_disabled) ? "0" : "1"} /><input name="reason" required placeholder="reason (required)" className="w-40 rounded border border-border px-1 text-xs" /><button className={btn}>{Number(c.emergency_disabled) ? "Allow again" : "Stop now"}</button></form>
              </td>
            </tr>
          ))}
        </tbody></table>
      </section>

      <section className={box}>
        <h2 className="font-semibold">Delivery health, last 7 days</h2>
        {health.length === 0 ? <p className="text-sm text-muted-foreground">No ad requests recorded yet.</p> : (
          <table className="mt-2 w-full text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th>Placement</th><th>Outcome</th><th>Reason</th><th className="text-right">Count</th></tr></thead><tbody>
            {health.map((h) => <tr key={`${h.placement}${h.outcome}${h.reason}`} className="border-t border-border"><td className="py-1">{h.placement}</td><td>{h.outcome}</td><td className="font-mono text-xs">{h.reason || "—"}</td><td className="text-right">{Number(h.n)}</td></tr>)}
          </tbody></table>
        )}
      </section>

      <section className={box}>
        <h2 className="font-semibold">Payments needing attention</h2>
        {exceptions.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
          <ul className="mt-2 space-y-1 text-sm">{(exceptions as R[]).map((e) => <li key={s(e.id)}>{s(e.display_name)} · {s(e.status)} · {s(e.exception) || "—"} · {money(Number(e.amount_minor), s(e.currency))} {s(e.environment) === "test" ? "(TEST)" : ""}</li>)}</ul>
        )}
        <h3 className="mt-4 text-sm font-semibold">Open checkouts (reconcile with Stripe if a webhook was missed)</h3>
        {checkouts.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
          <ul className="mt-1 space-y-1 text-sm">{(checkouts as R[]).map((c) => (
            <li key={s(c.id)} className="flex items-center gap-2"><span className="font-mono text-xs">{s(c.checkout_ref)}</span>
              {s(c.provider) === "stripe" && <form action={reconcileAction}><input type="hidden" name="sessionId" value={s(c.checkout_ref)} /><button className={btn}>Reconcile</button></form>}
            </li>
          ))}</ul>
        )}
        <h3 className="mt-4 text-sm font-semibold">Request notifications that failed</h3>
        {outbox.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : <ul className="mt-1 text-sm">{(outbox as R[]).map((o) => <li key={s(o.id)}>{s(o.status)} · tries {s(o.attempts)} · {s(o.last_error)}</li>)}</ul>}
      </section>

      <section className={box}>
        <h2 className="font-semibold">Audit log</h2>
        <ul className="mt-2 space-y-0.5 font-mono text-xs">{(auditRows as R[]).map((a, i) => <li key={i}>{s(a.created_at).slice(0, 19)} {s(a.actor_type)} {s(a.action)} {s(a.subject_type)}:{s(a.subject_id).slice(0, 8)} {s(a.reason)}</li>)}</ul>
      </section>
    </div>
  );
}
