"use client";

import { useId, useState } from "react";
import { GTA_MUNICIPALITIES, OUTSIDE_GTA, PILOT_NEXT, PILOT_ROLES, PILOT_TRADES, PILOT_WINDOWS } from "@/lib/condo-board/pilot";

type Status = { kind: "idle" } | { kind: "sending" } | { kind: "sent" } | { kind: "error"; message: string };

const field = "mt-1 block w-full rounded-lg border border-[#D5D7E6] bg-white px-3 py-2.5 text-[15px] text-[#1B1D3A] focus:border-[#282B59] focus:outline-none focus:ring-2 focus:ring-[#91F2CF]";
const label = "block text-sm font-semibold text-[#1B1D3A]";

/**
 * The pilot's recruitment panel (P0): a small band above the page that opens
 * a short form for a 15-minute walkthrough. Role, municipality, contract,
 * decision window, reply email, the next step they want, and a separate
 * optional marketing box. No file upload, no prices, no name.
 */
export function PilotPanel() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [form, setForm] = useState({
    role: "board_director",
    municipality: "Toronto",
    trade: "cleaning",
    window: "90",
    next: "walkthrough",
    email: "",
    marketing: false,
    company_website: "",
  });
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status.kind === "sending") return;
    setStatus({ kind: "sending" });
    try {
      const res = await fetch("/api/condo-pilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) setStatus({ kind: "sent" });
      else if (res.status === 422) setStatus({ kind: "error", message: "Please check the email address." });
      else if (res.status === 429) setStatus({ kind: "error", message: "Too many tries. Please wait a minute and send it again." });
      else setStatus({ kind: "error", message: "That did not send. Please try again." });
    } catch {
      setStatus({ kind: "error", message: "That did not send. Check your connection and try again." });
    }
  }

  return (
    <aside aria-labelledby={`${id}-h`} className="rounded-2xl border border-[#D5D7E6] bg-[#F5F5FA] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h2 id={`${id}-h`} className="text-base! font-bold! text-[#282B59]">
            GTA condo directors: cleaning contract up for renewal in the next 90 days?
          </h2>
          <p className="mt-1 text-sm text-[#4B4F6B]">
            Book a free 15-minute walkthrough with PMRFP. We go through your current quote with you, line by line. Bring the items with the vendor names taken out if you prefer.
          </p>
        </div>
        {status.kind !== "sent" && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-form`}
            onClick={() => setOpen((o) => !o)}
            className="rounded-full border-2 border-[#282B59] px-5 py-2 text-sm font-bold text-[#282B59] hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#91F2CF]"
          >
            {open ? "Close" : "Book a walkthrough"}
          </button>
        )}
      </div>

      {status.kind === "sent" ? (
        <p role="status" className="mt-3 rounded-lg bg-white p-3 text-sm text-[#1B1D3A]">
          Thank you. We will reply to your email to set a time. Nothing else will be sent to you unless you ticked the box for PMRFP news.
        </p>
      ) : (
        open && (
          <form id={`${id}-form`} onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
            <label className={label}>
              I am a
              <select className={field} value={form.role} onChange={(e) => set("role", e.target.value)}>
                {PILOT_ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </label>
            <label className={label}>
              Building&apos;s municipality
              <select className={field} value={form.municipality} onChange={(e) => set("municipality", e.target.value)}>
                {GTA_MUNICIPALITIES.map((m) => <option key={m} value={m}>{m}</option>)}
                <option value={OUTSIDE_GTA}>{OUTSIDE_GTA}</option>
              </select>
            </label>
            <label className={label}>
              Contract
              <select className={field} value={form.trade} onChange={(e) => set("trade", e.target.value)}>
                {PILOT_TRADES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </label>
            <label className={label}>
              The board decides
              <select className={field} value={form.window} onChange={(e) => set("window", e.target.value)}>
                {PILOT_WINDOWS.map((w) => <option key={w.value} value={w.value}>{w.label}</option>)}
              </select>
            </label>
            <label className={label}>
              What would help most
              <select className={field} value={form.next} onChange={(e) => set("next", e.target.value)}>
                {PILOT_NEXT.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </select>
            </label>
            <label className={label}>
              Email for our reply
              <input
                type="email"
                required
                autoComplete="email"
                maxLength={200}
                className={field}
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </label>
            {/* Honeypot: people never see it. */}
            <input type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" value={form.company_website} onChange={(e) => set("company_website", e.target.value)} />
            <label className="flex items-start gap-2 text-sm text-[#4B4F6B] sm:col-span-2">
              <input type="checkbox" className="mt-1 size-4" checked={form.marketing} onChange={(e) => set("marketing", e.target.checked)} />
              <span>Optional: send me PMRFP news for condo boards. You can unsubscribe at any time. Leave it unticked and we only reply about this walkthrough.</span>
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
              <button
                type="submit"
                disabled={status.kind === "sending" || !form.email.trim()}
                className="rounded-full bg-[#282B59] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#91F2CF]"
              >
                {status.kind === "sending" ? "Sending" : "Ask for a walkthrough"}
              </button>
              <span className="text-xs text-[#4B4F6B]">No files, no prices. We read every request ourselves.</span>
            </div>
            {status.kind === "error" && (
              <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2">{status.message}</p>
            )}
          </form>
        )
      )}
    </aside>
  );
}
