"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { houseThreadsAction, type HouseThreadsState } from "@/lib/forum/house-threads-actions";

/** Admin-only (English): preview, then post the staff desk conversations. */
export function HouseThreadsImport() {
  const [state, action, pending] = useActionState(houseThreadsAction, {} as HouseThreadsState);
  const r = state.result;
  return (
    <div className="space-y-3">
      <form action={action} className="flex flex-wrap items-center gap-2">
        <Button type="submit" name="mode" value="dry" size="sm" variant="outline" disabled={pending}>
          Preview
        </Button>
        <Button type="submit" name="mode" value="run" size="sm" disabled={pending || !r?.dry || r.planned === 0}>
          Post the next {r?.dry && r.planned ? r.planned : 20}
        </Button>
        {pending && <span className="text-sm text-muted-foreground">Working…</span>}
      </form>
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      {r && (
        <div className="text-sm">
          <p>
            {r.dry ? "Would post" : "Posted"} <strong>{r.dry ? r.planned : r.created}</strong> conversations
            {r.failed ? ` (${r.failed} failed)` : ""}. {r.left} of {r.total} left after this.
          </p>
          {r.dry && r.items.length > 0 && (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-muted-foreground">
              {r.items.map((s) => (
                <li key={s.title}>
                  [{s.room}] {s.title} <span className="text-xs">({s.desk})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
