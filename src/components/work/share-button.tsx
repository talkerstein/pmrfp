"use client";

import { useState } from "react";

/** Shares the current page: the phone's share sheet where there is one, else copies the link. */
export function ShareButton({ title, label, copied }: { title: string; label: string; copied: string }) {
  const [done, setDone] = useState(false);
  async function share() {
    const url = window.location.href;
    try {
      if (navigator.share) { await navigator.share({ title, url }); return; }
      await navigator.clipboard.writeText(url);
      setDone(true);
      window.setTimeout(() => setDone(false), 2500);
    } catch {
      /* the visitor closed the share sheet */
    }
  }
  return (
    <button type="button" className="pw-btn line" onClick={share} aria-live="polite">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M8 10V2M5 4.5 8 1.5l3 3M3 8.5v5h10v-5" /></svg>
      {done ? copied : label}
    </button>
  );
}
