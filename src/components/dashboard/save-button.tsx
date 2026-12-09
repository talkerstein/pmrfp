"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/utils";

/** Fired when a save changes, so every Save button for that listing on the page agrees. */
export const RFP_SAVED_EVENT = "pmrfp:rfp-saved";
export interface RfpSavedDetail { rfpId?: string; rfpSlug?: string; saved: boolean }

/** Whether a change (by id or slug) is about this button's listing. */
export function sameListing(a: { rfpId?: string; rfpSlug?: string }, b: { rfpId?: string; rfpSlug?: string }): boolean {
  return Boolean((a.rfpId && a.rfpId === b.rfpId) || (a.rfpSlug && a.rfpSlug === b.rfpSlug));
}

/**
 * Save / unsave an RFP. Free for any signed-in trade or supplier account
 * (Trade Pro not required). Pass the listing's id when the page has it, or
 * its slug (free viewers only see the public teaser, which has no id); pass
 * both when the page has both, so buttons keyed either way stay in step.
 * `initialSaved` should come from the member's saved list: without it a saved
 * tender reads "Save" on every reload. The outline button sets no text colour
 * of its own, so on the tender page's dark hero the label was white on white
 * until hovered (Dec 8): it always carries text-foreground.
 */
export function SaveButton({
  rfpId,
  rfpSlug,
  initialSaved = false,
  removeOnly = false,
  className,
}: {
  rfpId?: string;
  rfpSlug?: string;
  initialSaved?: boolean;
  removeOnly?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const t = useT("boardClient").save;
  const [saved, setSaved] = useState(initialSaved);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<RfpSavedDetail>).detail;
      if (d && sameListing(d, { rfpId, rfpSlug })) setSaved(d.saved);
    };
    window.addEventListener(RFP_SAVED_EVENT, on);
    return () => window.removeEventListener(RFP_SAVED_EVENT, on);
  }, [rfpId, rfpSlug]);

  async function toggle() {
    setBusy(true);
    const next = !saved;
    try {
      const res = await fetch("/api/save-rfp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(rfpId ? { rfpId } : { rfpSlug }), action: next ? "save" : "unsave" }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 403) {
        toast.error(t.proRequired);
        return;
      }
      if (!res.ok) throw new Error();
      if (json.demo) {
        toast.info(t.demo);
      }
      setSaved(next);
      window.dispatchEvent(new CustomEvent<RfpSavedDetail>(RFP_SAVED_EVENT, { detail: { rfpId, rfpSlug, saved: next } }));
      if (removeOnly) router.refresh();
      if (next && !json.demo) toast.success(t.success);
    } catch {
      toast.error(t.error);
    } finally {
      setBusy(false);
    }
  }

  if (removeOnly && !saved) return null;
  return (
    <Button variant="outline" onClick={toggle} disabled={busy} aria-pressed={removeOnly ? undefined : saved} className={cn("text-foreground", className)}>
      {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
      {removeOnly ? t.remove : saved ? t.saved : t.save}
    </Button>
  );
}
