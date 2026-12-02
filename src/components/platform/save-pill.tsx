"use client";

import { useState } from "react";
import { toast } from "sonner";

/**
 * Save / unsave a tender, in the platform's pill style. Same endpoint and
 * rules as the dashboard SaveButton (free for signed-in trade and supplier
 * accounts). Labels come from the server.
 */
export function SavePill({
  slug,
  initialSaved = false,
  label,
  savedLabel,
  errorLabel,
  wide = false,
}: {
  slug: string;
  initialSaved?: boolean;
  label: string;
  savedLabel: string;
  errorLabel: string;
  wide?: boolean;
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    const next = !saved;
    try {
      const res = await fetch("/api/save-rfp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rfpSlug: slug, action: next ? "save" : "unsave" }),
      });
      if (!res.ok) throw new Error();
      setSaved(next);
    } catch {
      toast.error(errorLabel);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" className={`pf-btn ${saved ? "saved" : wide ? "" : "out"} ${wide ? "" : "sm"}`} style={wide ? { minHeight: 52, fontSize: 16, width: "100%" } : undefined} aria-pressed={saved} disabled={busy} onClick={toggle}>
      {saved ? savedLabel : label}
    </button>
  );
}
