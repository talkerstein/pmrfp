"use client";

import { useState } from "react";

type State = "idle" | "starting" | "started" | "running" | "error";

const LABEL: Record<State, string> = {
  idle: "Run now",
  starting: "Starting…",
  started: "Started",
  running: "Already running",
  error: "Could not start",
};

/**
 * Starts one data import by hand (admin Feed Health). The import runs in the
 * background on the server; reload the page in a few minutes to see its result.
 */
export function RunImportButton({ job }: { job: string }) {
  const [state, setState] = useState<State>("idle");
  const [detail, setDetail] = useState<string | null>(null);
  const busy = state === "starting" || state === "started" || state === "running";
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={busy}
        className="min-h-9 whitespace-nowrap rounded-md border border-border px-2.5 py-1 text-xs font-medium hover:bg-muted disabled:opacity-60"
        onClick={async () => {
          setState("starting");
          setDetail(null);
          try {
            const res = await fetch("/api/admin/feeds/run", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ job }),
            });
            if (res.status === 202) return setState("started");
            if (res.status === 409) return setState("running");
            const body = (await res.json().catch(() => null)) as { error?: string } | null;
            setDetail(res.status === 403 ? "Sign in again as an admin." : body?.error ?? `Error ${res.status}`);
            setState("error");
          } catch {
            setDetail("No connection.");
            setState("error");
          }
        }}
      >
        {LABEL[state]}
      </button>
      <span role="status" className="text-[11px] text-muted-foreground">
        {state === "started" ? "Reload in a few minutes." : detail}
      </span>
    </span>
  );
}
