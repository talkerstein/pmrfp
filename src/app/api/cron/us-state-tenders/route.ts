import { NextResponse } from "next/server";
import { classifyFloridaVbs, fetchFloridaVbsOpenBids, floridaVbsToRfpInsert } from "@/lib/tenders/florida-vbs";
import { classifyDelaware, delawareToRfpInsert, fetchDelawareOpenBids } from "@/lib/tenders/delaware";
import { classifyLaCounty, fetchLaCountyOpenBids, laCountyToRfpInsert } from "@/lib/tenders/la-county";
import {
  classifyWaBid, dropDuplicates, fetchOmwbeList, fetchWebsCalendar, omwbeToRfpInsert, websToRfpInsert, type WaBid,
} from "@/lib/tenders/wa-boards";
import { syncPublicSources, tenderSyncDatabase, type Candidate, type Source } from "@/lib/tenders/sync";

/** Each source gets its own time budget; a slow one fails alone (sync skips it). */
const SOURCE_BUDGET_MS = 20_000;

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
    // State of Florida solicitations (Vendor Bid System public search API).
    key: "florida-vbs",
    minMatchesToArchive: 3,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("florida-vbs", async (signal) =>
        (await fetchFloridaVbsOpenBids(signal)).flatMap((ad): Candidate[] => {
          const categories = classifyFloridaVbs(ad, today);
          const insert = categories.length ? floridaVbsToRfpInsert(ad, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-florida" }] : [];
        }),
      ),
  },
  {
    // Los Angeles County open solicitations (official CSV export).
    key: "la-county",
    minMatchesToArchive: 3,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("la-county", async (signal) =>
        (await fetchLaCountyOpenBids(signal)).flatMap((bid): Candidate[] => {
          const categories = classifyLaCounty(bid, today);
          const insert = categories.length ? laCountyToRfpInsert(bid, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-california" }] : [];
        }),
      ),
  },
  {
    // State of Delaware open bids (data.delaware.gov Socrata dataset 2hnj-zwix).
    // Small feed (~50 open bids), so a single match is enough to trust it.
    key: "delaware",
    minMatchesToArchive: 1,
    fallbackRegion: "united-states",
    collect: async (today) =>
      withBudget("delaware", async (signal) =>
        (await fetchDelawareOpenBids(signal)).flatMap((bid): Candidate[] => {
          const categories = classifyDelaware(bid, today);
          const insert = categories.length ? delawareToRfpInsert(bid, today) : null;
          return insert ? [{ insert, categories, regionSlug: "us-delaware" }] : [];
        }),
      ),
  },
];

/**
 * Washington State's two bid boards (Rishon, Dec 7 2026: "yes to Washington boards"). OMWBE
 * repeats many WEBS listings, so both read the same WEBS page, fetched once per run: built
 * per request so one day's page never leaks into the next run.
 */
function washingtonSources(): Source[] {
  let webs: Promise<WaBid[]> | null = null;
  const websRows = (signal: AbortSignal) => (webs ??= fetchWebsCalendar(signal));
  const candidates = (rows: WaBid[], today: string, toInsert: typeof websToRfpInsert) =>
    rows.flatMap((b): Candidate[] => {
      const categories = classifyWaBid(b, today);
      const insert = categories.length ? toInsert(b, today) : null;
      return insert ? [{ insert, categories, regionSlug: "us-washington" }] : [];
    });
  return [
    {
      // WEBS, the State of Washington's own public bid calendar (Department of Enterprise Services).
      // About 25 open and a handful of building bids at a time: one match is enough to archive.
      key: "wa-webs",
      minMatchesToArchive: 1,
      fallbackRegion: "united-states",
      collect: async (today) =>
        withBudget("wa-webs", async (signal) => candidates(await websRows(signal), today, websToRfpInsert)),
    },
    {
      // OMWBE statewide bid board (agencies and prime contractors). One page a day; robots asks 10 s
      // between requests and this is the only one. A WEBS failure only costs the duplicate check.
      key: "wa-omwbe",
      minMatchesToArchive: 3,
      fallbackRegion: "united-states",
      collect: async (today) =>
        withBudget("wa-omwbe", async (signal) => {
          const [omwbe, webs] = await Promise.all([fetchOmwbeList(signal), websRows(signal).catch(() => [])]);
          return candidates(dropDuplicates(omwbe, webs), today, omwbeToRfpInsert);
        }),
    },
  ];
}

export const maxDuration = 60;

/**
 * Daily U.S. state/local public-tender import (Vercel cron, 12:30 UTC —
 * after us-tenders, before the 13:00 rfp-alerts run). One polite pass per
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

  const { status, body } = await syncPublicSources(db, [...SOURCES, ...washingtonSources()], {
    today: new Date().toISOString().slice(0, 10),
    job: "us-state-tenders",
    dry: new URL(request.url).searchParams.get("dry") === "1",
  });
  return NextResponse.json(body, { status });
}
