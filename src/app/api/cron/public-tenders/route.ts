import { NextResponse } from "next/server";
import { fetchOpenTenders } from "@/lib/tenders/canadabuys";
import { CANADABUYS_OFF_NOTE, allowedSources, canadabuysFetchMode } from "@/lib/tenders/canadabuys-access";
import { openTendersSource, pastAwardsSource } from "@/lib/tenders/canadabuys-feeds";
import {
  classifyToronto,
  classifyTorontoAward,
  fetchTorontoAwards,
  fetchTorontoSolicitations,
  torontoAwardCutoff,
  torontoAwardToRfpInsert,
  torontoToRfpInsert,
} from "@/lib/tenders/toronto";
import { classifyNsAward, fetchNsAwards, nsAwardToRfpInsert } from "@/lib/tenders/nova-scotia";
import { classifyYukon, fetchYukonOpenTenders, yukonTitle, yukonToRfpInsert } from "@/lib/tenders/yukon";
import { syncPublicSources, tenderSyncDatabase, type Source } from "@/lib/tenders/sync";
import { publicTenderSource } from "@/lib/tenders/sources";
import { CRON_CAP, CRON_DAYS, autoThreadsEnabled } from "@/lib/forum/auto-threads";
import { runAutoThreads } from "@/lib/forum/auto-threads-server";
import { fetchAwards } from "@/lib/tenders/awards";
import {
  classifySeao,
  classifySeaoAward,
  fetchSeaoReleases,
  regionForSeao,
  seaoAwardCutoff,
  seaoAwardToRfpInsert,
  seaoToRfpInsert,
} from "@/lib/tenders/seao";

const SOURCES: Source[] = [
  // CanadaBuys: only when CANADABUYS_DIRECT_FETCH=1 (robots.txt bars bots;
  // filtered out below otherwise, and fed by the /admin/canadabuys upload).
  openTendersSource(() => fetchOpenTenders()),
  {
    key: "toronto",
    minMatchesToArchive: 3,
    collect: async (today) =>
      (await fetchTorontoSolicitations()).flatMap((row) => {
        const categories = classifyToronto(row, today);
        const insert = categories.length ? torontoToRfpInsert(row, today) : null;
        return insert ? [{ insert, categories, regionSlug: "toronto" }] : [];
      }),
  },
  {
    // Quebec: six weekly OCDS files, newest release per tender, open calls only.
    key: "seao",
    minMatchesToArchive: 25,
    // Weekly files roll off before long-running calls close or awards age out.
    archiveMissingBefore: (today, row) => publicTenderSource(row.slug).past ? seaoAwardCutoff(today) : today,
    // Same files, two outputs: open calls, and past contracts (who won,
    // for how much) from award releases.
    collect: async (today) => {
      const { releases, archiveHold, endedUrls } = await fetchSeaoReleases(today);
      const candidates = releases.flatMap((r) => {
        const open = classifySeao(r, today);
        if (open.length) {
          const insert = seaoToRfpInsert(r, today);
          return insert ? [{ insert, categories: open, regionSlug: regionForSeao(r) }] : [];
        }
        const past = classifySeaoAward(r, today);
        const insert = past.length ? seaoAwardToRfpInsert(r, today) : null;
        return insert ? [{ insert, categories: past, regionSlug: regionForSeao(r) }] : [];
      });
      return Object.assign(candidates, { archiveHold, endedUrls });
    },
  },
  {
    // Toronto past contracts (winner; value on a minority of rows).
    key: "toronto-awards",
    minMatchesToArchive: 10,
    // The fallback omits split awards, which may already be on the board.
    archiveMissingBefore: torontoAwardCutoff,
    collect: async (today) =>
      (await fetchTorontoAwards()).flatMap((row) => {
        const categories = classifyTorontoAward(row, today);
        const insert = categories.length ? torontoAwardToRfpInsert(row, today) : null;
        return insert ? [{ insert, categories, regionSlug: "toronto" }] : [];
      }),
  },
  {
    // Nova Scotia past contracts — the whole NS public sector.
    key: "ns-awards",
    minMatchesToArchive: 20,
    collect: async (today) =>
      (await fetchNsAwards(today)).flatMap((row) => {
        const categories = classifyNsAward(row, today);
        const insert = categories.length ? nsAwardToRfpInsert(row, today) : null;
        return insert ? [{ insert, categories, regionSlug: "nova-scotia" }] : [];
      }),
  },
  {
    // Yukon open tenders — tiny but live and biddable.
    key: "yukon",
    minMatchesToArchive: 1,
    cleanTitle: yukonTitle,
    collect: async (today) =>
      (await fetchYukonOpenTenders()).flatMap((row) => {
        const categories = classifyYukon(row, today);
        const insert = categories.length ? yukonToRfpInsert(row, today) : null;
        return insert ? [{ insert, categories, regionSlug: "yukon" }] : [];
      }),
  },
  // CanadaBuys past contracts: same gate as the open feed.
  pastAwardsSource((today) => fetchAwards(today)),
];

// SEAO is read politely (Données Québec asks for 10 s between requests:
// the dataset page plus six weekly files), so the run needs more than 60 s.
export const maxDuration = 300;

/**
 * Daily Canadian public-tender import (Vercel cron, 12:00 UTC — an hour before
 * the rfp-alerts digest so today's new tenders alert the same day). U.S.
 * tenders import separately in /api/cron/us-tenders, with their own budget.
 *
 * Keeps only the work PMRFP trades actually bid on and publishes it as
 * source_type='public_source' with the official notice link and the matching
 * Open Government Licence attribution. See syncPublicSources for the rules.
 * `?dry=1` reports what would change without writing anything.
 * `?source=seao` retries only Quebec, with no forum writes. It requires CRON_SECRET.
 * Protect scheduled full runs with CRON_SECRET if set.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const source = params.get("source");
  if (source !== null && source !== "seao") {
    return NextResponse.json({ error: "Unsupported source" }, { status: 400 });
  }
  const seaoOnly = source === "seao";
  if (seaoOnly && !secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = tenderSyncDatabase();
  if (!db) return NextResponse.json({ skipped: "no service client" });

  const dry = params.get("dry") === "1";
  const selected = seaoOnly ? SOURCES.filter((s) => s.key === "seao") : SOURCES;
  const allowed = seaoOnly ? selected : allowedSources(selected);
  const { status, body } = await syncPublicSources(db, allowed, {
    today: new Date().toISOString().slice(0, 10),
    job: "public-tenders",
    dry,
    off: selected.filter((s) => !allowed.includes(s)).map((s) => ({ feed: s.key, note: CANADABUYS_OFF_NOTE })),
  });
  if (seaoOnly) return NextResponse.json(body, { status });

  // New tenders/awards → one automatic "PMRFP Board" forum thread each
  // (idempotent; no-ops until the auto-threads migration is applied).
  let forum: unknown = "off";
  if (status === 200 && autoThreadsEnabled()) {
    forum = await runAutoThreads(db, { days: CRON_DAYS, cap: CRON_CAP, dry })
      .then((r) => ({ ready: r.ready, planned: r.planned, created: r.created, failed: r.failed }))
      .catch((err) => {
        console.error("[public-tenders] forum auto-threads failed:", err);
        return "error";
      });
  }
  const canadabuys = canadabuysFetchMode() === "off" ? CANADABUYS_OFF_NOTE : canadabuysFetchMode();
  const forumFailed = "prepare" in db && autoThreadsEnabled() && status === 200 &&
    (forum === "error" || (typeof forum === "object" && forum !== null && "ready" in forum && !forum.ready));
  return NextResponse.json({ ...body, forum, canadabuys }, { status: forumFailed ? 503 : status });
}
