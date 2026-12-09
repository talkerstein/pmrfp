import { NextResponse } from "next/server";
import { classifyNcEvp, fetchNcEvpOpen, ncEvpToRfpInsert } from "@/lib/tenders/nc-evp";
import { classifyLaCity, fetchLaCityOpenBids, laCityToRfpInsert } from "@/lib/tenders/la-city";
import { afoToRfpInsert, classifyAfo, fetchAfoSolicitations } from "@/lib/tenders/austin-afo";
import { syncPublicSources, tenderSyncDatabase, type Candidate, type Source } from "@/lib/tenders/sync";

/** Each source gets its own time budget; a slow one fails alone (sync skips it). */
const SOURCE_BUDGET_MS = 25_000;

async function withBudget<T>(key: string, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const signal = AbortSignal.timeout(SOURCE_BUDGET_MS);
  try {
    return await run(signal);
  } catch (err) {
    if (signal.aborted) throw new Error(`${key} exceeded its ${SOURCE_BUDGET_MS / 1000}s budget`);
    throw err;
  }
}

const SOURCES: Source[] = [
  {
    // North Carolina eVP: state agencies, UNC, community colleges, school boards, counties, towns.
    key: "nc-evp",
    minMatchesToArchive: 10,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("nc-evp", async (signal) =>
        (await fetchNcEvpOpen(signal)).flatMap((b): Candidate[] => {
          const categories = classifyNcEvp(b, today);
          const insert = categories.length ? ncEvpToRfpInsert(b, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-north-carolina" }] : [];
        }),
      ),
  },
  {
    // City of Los Angeles RAMP open bids (LA Open Data, CC0) — City, LAUSD, HACLA, LAWA, Port.
    key: "la-city",
    minMatchesToArchive: 1,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("la-city", async (signal) =>
        (await fetchLaCityOpenBids(today, signal)).flatMap((r): Candidate[] => {
          const categories = classifyLaCity(r, today);
          const insert = categories.length ? laCityToRfpInsert(r, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-california" }] : [];
        }),
      ),
  },
  {
    // City of Austin open solicitations: the City's own list (Austin Finance Online), one page a day.
    // A handful of building listings at a time, so one match is enough to archive closed ones.
    key: "austin-afo",
    minMatchesToArchive: 1,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("austin-afo", async (signal) =>
        (await fetchAfoSolicitations(signal)).flatMap((r): Candidate[] => {
          const categories = classifyAfo(r, today);
          const insert = categories.length ? afoToRfpInsert(r, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-texas" }] : [];
        }),
      ),
  },
];

export const maxDuration = 60;

/**
 * Daily U.S. local public-tender import (Vercel cron, 12:40 UTC — after
 * us-state-tenders, before the 13:00 rfp-alerts run). One polite pass per
 * source per day. `?dry=1` reports what would change without writing.
 * CRON_SECRET-protected.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = tenderSyncDatabase();
  if (!db) return NextResponse.json({ skipped: "no service client" });

  const { status, body } = await syncPublicSources(db, SOURCES, {
    today: new Date().toISOString().slice(0, 10),
    job: "us-local-tenders",
    dry: new URL(request.url).searchParams.get("dry") === "1",
  });
  return NextResponse.json(body, { status });
}
