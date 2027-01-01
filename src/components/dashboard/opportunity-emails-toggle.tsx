"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setOpportunityEmailsAction } from "@/lib/dashboard/opportunity-emails-actions";

/** The "New RFPs matching my categories and regions" box: saves as soon as it is ticked or cleared. */
export function OpportunityEmailsToggle({ on, label, saved, failed }: { on: boolean; label: string; saved: string; failed: string }) {
  const router = useRouter();
  const [checked, setChecked] = useState(on);
  const [result, setResult] = useState<"saved" | "failed" | null>(null);
  const [pending, start] = useTransition();

  const save = (next: boolean) => {
    setChecked(next);
    setResult(null);
    start(async () => {
      const ok = await setOpportunityEmailsAction(next).then((r) => r.ok, () => false);
      if (!ok) setChecked(!next);
      setResult(ok ? "saved" : "failed");
      // The browser's Back button reuses the page as first loaded; without this it shows the old choice.
      if (ok) router.refresh();
    });
  };

  return (
    <div>
      <label className="flex items-center gap-2.5 text-sm">
        <input type="checkbox" name="new_rfps" checked={checked} disabled={pending} onChange={(e) => save(e.target.checked)} className="size-4" />
        {label}
      </label>
      <p role="status" className={result === "failed" ? "mt-2 text-sm text-destructive" : "mt-2 text-sm text-muted-foreground"}>
        {result === "saved" ? saved : result === "failed" ? failed : null}
      </p>
    </div>
  );
}
