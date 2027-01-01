/**
 * Shared write path for every public-tender cron: fetch each source, insert
 * new tenders, refresh changed ones, archive ones that left their feed.
 * Each cron route passes its own sources (Canada in /api/cron/public-tenders,
 * SAM.gov in /api/cron/us-tenders) so each gets its own time budget; a run
 * only ever archives rows of the sources it ran.
 *
 *   new tender            → insert + categories
 *   still open, amended   → refresh title/summary/scope/deadline, and log a moved
 *                           closing date or a changed title (public.rfp_changes)
 *   gone from the feed    → archive (closed/cancelled/awarded; drops off the board)
 *
 * Never touches PM-posted RFPs — every query is scoped to public_source.
 */
import { createServiceClient } from "@/lib/supabase/service";
import { isServiceConfigured } from "@/lib/supabase/config";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { publicTenderSource } from "./sources";
import { repairTenderInsert } from "./title";
import type { TenderInsert } from "./canadabuys";
import { diffListing, recordRfpChanges, titleKey, withoutTitleFlood, type PendingChange } from "@/lib/rfp-detail/changes";
import { isBadTenderTitle } from "./bad-title";
import { feedNote, recordFeedHealth, type FeedRun } from "@/lib/feeds/health";
import { newTenderProgress, readD1TenderSync, writeD1TenderSync, type TenderUpdate } from "./d1-sync";

export interface Candidate {
  insert: TenderInsert;
  categories: string[];
  regionSlug: string;
}

export interface Source {
  key: string;
  /** Below this many matches, assume a bad download and don't archive. */
  minMatchesToArchive: number;
  /** Keep missing listings inside this source's date window. */
  archiveMissingBefore?: (today: string, listing: ExistingRow) => string | null;
  /** Region used when a candidate's slug doesn't exist yet. */
  fallbackRegion?: string;
  /** Country for the feed-health report; defaults from fallbackRegion (US) or Canada. */
  country?: "CA" | "US";
  /**
   * A closed-tender archive (real notices that have closed). Its rows share
   * official notice URLs with the open feed's old, archived rows, so it keeps
   * its own identity: it matches only its own rows, never inserts a notice
   * that another source still has published, and never shields an open-feed
   * row from archiving. Its summaries are refreshed too (an award can land
   * after the tender closed).
   */
  history?: boolean;
  /** This source's own title clean-up, so a stored title that only needed cleaning is not logged as the buyer's change. */
  cleanTitle?: (stored: string) => string;
  /**
   * A lagging catalogue may attach a reason to keep its missing listings.
   * `endedUrls`: notices the feed itself says are over (cancelled, withdrawn,
   * awarded), which leave the board even when their closing date is ahead.
   */
  collect: (today: string) => Promise<Candidate[] & { archiveHold?: string | null; endedUrls?: readonly string[] }>;
  /**
   * Optional second pass over this run's NEW candidates only (no row yet),
   * e.g. reading each one's detail page. Returns the candidates to insert
   * now; any it leaves out simply wait for the next run. If it throws, the
   * candidates are inserted as collected. Existing rows never reach it, so a
   * source can keep its per-run requests small.
   */
  enrich?: (fresh: Candidate[], opts: { today: string; dry: boolean }) => Promise<Candidate[]>;
}

/**
 * Does the feed still say what we stored, once our own clean-up is allowed for?
 * A long title was cut before its lead-in came off, so what is left of it only
 * has to be how the feed's title starts.
 */
function sameTitle(feedTitle: string, stored: string, cleanTitle?: (stored: string) => string): boolean {
  const cleaned = cleanTitle ? cleanTitle(stored) : stored;
  const [feed, ours] = [titleKey(feedTitle), titleKey(cleaned)];
  return feed === ours || (cleaned !== stored && stored.endsWith("…") && ours.length > 0 && feed.startsWith(ours));
}

/** Up to this many calls ended early in one run are always believed, whatever share of the source they are. */
const ENDED_HOLD_MIN = 10;

type Service = ReturnType<typeof createServiceClient>;

export function tenderSyncDatabase(): Service | D1Binding | null {
  if (process.env.PMRFP_VPS_CUSTOMER_ENGINE === "d1") return vpsAppDatabase();
  return isServiceConfigured() ? createServiceClient() : null;
}

async function readSupabaseTenderSync(db: Service) {
  const [{ data: cats }, { data: regions }, existing] = await Promise.all([
    db.from("trade_categories").select("id,slug"),
    db.from("regions").select("id,slug"),
    allExistingPublic(db),
  ]);
  return [cats ?? [], regions ?? [], existing] as const;
}

export const sourceCountry = (src: Pick<Source, "country" | "fallbackRegion">): "CA" | "US" =>
  src.country ?? (src.fallbackRegion?.startsWith("united-states") || src.fallbackRegion?.startsWith("us-") ? "US" : "CA");

/** A feed the job knows but did not run (no permission yet, robots rule): reported as "skipped". */
export interface OffFeed {
  feed: string;
  note: string;
  country?: "CA" | "US";
}

export async function syncPublicSources(
  db: Service | D1Binding, sources: Source[],
  opts: { today: string; dry: boolean; job?: string; off?: readonly OffFeed[] },
) {
  const { today, dry } = opts;
  const job = opts.job ?? "public-tenders";
  const started = Date.now();
  const offRuns = (): FeedRun[] => (opts.off ?? []).map((o) => ({
    feed: o.feed, job, country: o.country ?? "CA", status: "skipped", note: o.note,
  }));

  // Fetch every source; a failed one is skipped (and its tenders untouched).
  const results = await Promise.all(
    sources.map(async (src) => {
      try {
        const candidates = await src.collect(today);
        return { src, candidates, archiveHold: candidates.archiveHold, ok: true as const, error: null };
      } catch (err) {
        console.error(`[public-tenders] ${src.key} fetch failed:`, err);
        return { src, candidates: [] as Candidate[], ok: false as const, error: feedNote(err) ?? "fetch failed" };
      }
    }),
  );
  const fetchErrors = (): FeedRun[] => results.filter((r) => !r.ok).map((r) => ({
    feed: r.src.key, job, country: sourceCountry(r.src), status: "error", note: `fetch failed: ${r.error}`,
    ms: Date.now() - started,
  }));
  if (results.every((r) => !r.ok)) {
    if (!dry) await recordFeedHealth(db, [...fetchErrors(), ...offRuns()]);
    return { status: 502, body: { error: "all sources failed", failed: results.map((r) => r.src.key) } };
  }

  const native = "prepare" in db;
  const [cats, regions, existing] = native ? await readD1TenderSync(db) : await readSupabaseTenderSync(db);
  const catId = new Map(cats.map((c: { id: string; slug: string }) => [c.slug, c.id]));
  const regionId = new Map(regions.map((r: { id: string; slug: string }) => [r.slug, r.id]));
  // Unknown slug (e.g. a region not created yet) → the source's country, not blank.
  const resolveRegion = (slug: string, fallback = "canada"): string | null =>
    regionId.get(slug) ?? regionId.get(fallback) ?? null;
  const historyKeys = new Set(sources.filter((s) => s.history).map((s) => s.key));
  const byUrl = new Map<string, ExistingRow[]>();
  for (const e of existing) {
    if (!e.source_url) continue;
    byUrl.set(e.source_url, [...(byUrl.get(e.source_url) ?? []), e]);
  }

  const toInsert: (TenderInsert & { region_id: string | null })[] = [];
  const categoriesBySource = new Map<string, string[]>();
  const openSources = new Set<string>();
  // Per history source: the URLs it still lists (its own archive scope).
  const historySeen = new Map<string, Set<string>>();
  const updates: TenderUpdate[] = [];
  const matchedBySource = new Map<string, number>();

  for (const { src, candidates, ok } of results) {
    if (!ok) continue;
    let matched = 0;
    const seen = src.history ? historySeen.set(src.key, new Set()).get(src.key)! : openSources;
    const fresh: Candidate[] = [];
    for (const candidate of candidates) {
      const { insert: ins, regionSlug } = candidate;
      // Broken characters and fragment titles are repaired for every source here,
      // in text only: slug and source_url (how a re-import finds its row) stay as the source made them.
      const feedTitle = ins.title;
      repairTenderInsert(ins);
      // A feed can list one tender twice (amendment rows) — a duplicate in
      // the batch would trip the slug unique index and fail the whole insert.
      if (seen.has(ins.source_url)) continue;
      seen.add(ins.source_url);
      matched++;

      const region = resolveRegion(regionSlug, src.fallbackRegion);
      const decision = priorFor(byUrl.get(ins.source_url) ?? [], src, historyKeys);
      if (decision === "skip") continue;
      const prior = decision;
      if (prior) {
        // Amendments move closing dates; region mapping improves. Only write
        // rows that actually changed — one UPDATE per unchanged row blew the
        // 60 s limit once the feed passed ~600 listings.
        if (prior.status === "published") {
          const changed =
            prior.title !== ins.title ||
            (prior.deadline ?? null) !== (ins.deadline ?? null) ||
            (src.history && prior.summary !== ins.summary) ||
            (!!region && prior.region_id !== region);
          if (changed) {
            // The change log (rfp_changes): closing date and title only, and only for rows this run updates.
            const sourceKey = publicTenderSource(prior.slug).key;
            const changes = diffListing(
              { title: prior.title, deadline: prior.deadline },
              { title: ins.title, deadline: ins.deadline ?? null },
            )
              // Only the buyer's own edits are logged: replacing a junk title, or repairing a
              // title the feed did not change, is our clean-up, not a change to the notice.
              .filter((d) => d.field !== "title" || (!isBadTenderTitle(prior.title) && !sameTitle(feedTitle, prior.title, src.cleanTitle)))
              .map((d) => ({ ...d, rfpId: prior.id, slug: prior.slug, sourceKey }));
            updates.push({
              prior,
              changes,
              patch: {
                title: ins.title,
                // An enriched source's insert text came from its detail page;
                // the plain list row would overwrite it with less.
                ...(src.enrich ? {} : { summary: ins.summary, scope: ins.scope }),
                deadline: ins.deadline,
                // never blank a region we already had
                ...(region ? { region_id: region } : {}),
              },
            });
          }
        } else if (shouldReopen(prior, byUrl.get(ins.source_url) ?? [], src, ins.deadline ?? null, today)) {
          // Archived by an earlier run (a short download, a stale SEAO file
          // list), yet the buyer still lists it as open: put it back on the
          // board. Without this an archived tender never returned — on
          // 2026-11-30 the live board showed 3 of SEAO's 243 open calls.
          updates.push({
            prior,
            reopen: true,
            changes: [{ rfpId: prior.id, slug: prior.slug, sourceKey: publicTenderSource(prior.slug).key,
              field: "status", oldValue: "archived", newValue: "published" }],
            patch: {
              title: ins.title,
              ...(src.enrich ? {} : { summary: ins.summary, scope: ins.scope }),
              deadline: ins.deadline,
              ...(region ? { region_id: region } : {}),
            },
          });
        }
        continue;
      }
      fresh.push(candidate);
    }
    matchedBySource.set(src.key, matched);

    let ready = fresh;
    if (src.enrich && fresh.length) {
      try {
        ready = await src.enrich(fresh, { today, dry });
      } catch (err) {
        console.error(`[public-tenders] ${src.key} enrich failed:`, err);
      }
    }
    for (const { insert: ins, categories: slugs, regionSlug } of ready) {
      repairTenderInsert(ins);
      toInsert.push({ ...ins, region_id: resolveRegion(regionSlug, src.fallbackRegion) });
      categoriesBySource.set(
        ins.source_url,
        slugs.map((s) => catId.get(s)).filter((id): id is string => !!id),
      );
    }
  }

  // Archive per source: only sources that downloaded fine AND matched a sane
  // number of tenders may archive their own rows that left the open feed.
  const archivable = new Map(
    results
      .filter((r) => r.ok && !r.archiveHold && (matchedBySource.get(r.src.key) ?? 0) >= r.src.minMatchesToArchive)
      .map(({ src }) => [src.key, src.archiveMissingBefore]),
  );
  const endedBySource = new Map(results.flatMap((r) => (r.ok ? [[r.src.key, new Set(r.candidates.endedUrls)] as const] : [])));
  // minMatchesToArchive counts past contracts too, so it can't see a bad batch of statuses.
  // More than ENDED_HOLD_MIN calls marked over before closing, and most of the source's open
  // calls, is not believed: those calls stay until they close or the feed is checked.
  const early = new Map<string, { open: number; ended: number }>();
  for (const e of existing) {
    if (e.status !== "published" || (e.deadline && e.deadline < today)) continue;
    const { key, past } = publicTenderSource(e.slug);
    if (past || !archivable.has(key)) continue;
    const n = early.get(key) ?? { open: 0, ended: 0 };
    n.open++;
    if (e.source_url && endedBySource.get(key)?.has(e.source_url) && !openSources.has(e.source_url)) n.ended++;
    early.set(key, n);
  }
  const endedHeld = new Map<string, number>();
  for (const [key, { open, ended }] of early) {
    if (ended <= ENDED_HOLD_MIN || ended * 2 <= open) continue;
    endedHeld.set(key, ended);
    endedBySource.delete(key);
  }
  const archiveRows = existing
    .filter((e) => {
      const { key, past } = publicTenderSource(e.slug);
      if (e.status !== "published" || !archivable.has(key)) return false;
      // The buyer's own feed says this call is over. Past contracts are records, not calls.
      if (!past && e.source_url && endedBySource.get(key)?.has(e.source_url) && !openSources.has(e.source_url)) return true;
      const cutoff = archivable.get(key)?.(today, e);
      if (cutoff && (!e.deadline || e.deadline >= cutoff)) return false;
      const still = historySeen.get(key) ?? openSources;
      return !e.source_url || !still.has(e.source_url);
    });
  const toArchive = archiveRows.map((e) => e.id);

  const matched = Object.fromEntries(matchedBySource);
  const failed = results.filter((r) => !r.ok).map((r) => r.src.key);

  if (dry) {
    return {
      status: 200,
      body: {
        dry: true,
        matched,
        failed,
        wouldInsert: toInsert.length,
        wouldRefresh: updates.length,
        wouldReopen: updates.filter((u) => u.reopen).length,
        wouldLogChanges: withoutTitleFlood(updates.flatMap((u) => u.changes)).length,
        wouldArchive: toArchive.length,
        sample: toInsert.slice(0, 8).map((t) => ({ title: t.title, deadline: t.deadline, slug: t.slug })),
        archiveSample: archiveRows.slice(0, 8).map((e) => ({ title: e.title, deadline: e.deadline, slug: e.slug })),
      },
    };
  }

  if (native) {
    const progress = newTenderProgress();
    // One health row per source this run attempted, from what was actually written.
    const health = (writeError: string | null): FeedRun[] => [
      ...results.filter((r) => r.ok).map((r): FeedRun => {
        const done = progress.bySource[r.src.key] ?? { inserted: 0, refreshed: 0, archived: 0 };
        const seen = matchedBySource.get(r.src.key) ?? 0;
        const heldBack = !archivable.has(r.src.key);
        const ended = endedHeld.get(r.src.key);
        return {
          feed: r.src.key, job, country: sourceCountry(r.src),
          status: writeError ? "error" : heldBack || ended ? "partial" : "ok",
          seen, added: done.inserted, updated: done.refreshed, removed: done.archived,
          note: writeError ? `write failed: ${writeError}` : r.archiveHold ??
            (heldBack ? `${seen} rows, below the ${r.src.minMatchesToArchive} needed to trust the feed: nothing archived`
              : ended ? `${ended} calls marked ended before closing: held for review` : null),
          ms: Date.now() - started,
        };
      }),
      ...fetchErrors(),
      ...offRuns(),
    ];
    try {
      await writeD1TenderSync(db, updates, toInsert, archiveRows, categoriesBySource,
        withoutTitleFlood(updates.flatMap(update => update.changes)), progress);
    } catch (err) {
      // Batches already committed stay (each is atomic and every later run
      // matches them by URL), nothing is deleted, and the next run resumes.
      console.error("[public-tenders] D1 write failed:", err);
      await recordFeedHealth(db, health(feedNote(err) ?? "write failed"));
      return { status: 503, body: { error: "write failed", matched, failed, ...progress.totals } };
    }
    const recorded = await recordFeedHealth(db, health(null));
    return { status: 200, body: { matched, failed, ...progress.totals, health: recorded } };
  }
  const supabase = db;
  let refreshed = 0;
  // Changes of rows whose update went through (a failed update changed nothing, so nothing to log).
  const updated: PendingChange[] = [];
  for (let i = 0; i < updates.length; i += 25) {
    const batch = updates.slice(i, i + 25);
    const res = await Promise.all(
      batch.map(({ prior, patch, reopen }) =>
        supabase.from("rfp_posts")
          .update(reopen ? { ...patch, status: "published", closed_at: null } : patch)
          .eq("id", prior.id).eq("source_type", "public_source"),
      ),
    );
    res.forEach((r, k) => {
      if (!r.error) {
        refreshed++;
        updated.push(...batch[k].changes);
      }
    });
  }
  const logged = await recordRfpChanges(supabase, withoutTitleFlood(updated));

  // Chunked: a first import can be hundreds of rows with 8 KB scopes each.
  let inserted = 0;
  for (let i = 0; i < toInsert.length; i += 200) {
    const { data: rows, error } = await supabase
      .from("rfp_posts")
      .insert(toInsert.slice(i, i + 200))
      .select("id,source_url");
    if (error) {
      console.error("[public-tenders] insert failed:", error.message);
      return { status: 500, body: { error: "insert failed", detail: error.message, inserted } };
    }
    const links = ((rows ?? []) as { id: string; source_url: string }[]).flatMap((r) =>
      (categoriesBySource.get(r.source_url) ?? []).map((category_id) => ({ rfp_id: r.id, category_id })),
    );
    if (links.length) {
      const { error: catErr } = await supabase.from("rfp_categories").insert(links);
      if (catErr) console.error("[public-tenders] category link failed:", catErr.message);
    }
    inserted += rows?.length ?? 0;
  }

  let archived = 0;
  if (toArchive.length) {
    const { error } = await supabase
      .from("rfp_posts")
      .update({ status: "archived", closed_at: new Date().toISOString() })
      .in("id", toArchive)
      .eq("source_type", "public_source");
    if (!error) archived = toArchive.length;
  }
  if (archived) {
    // "No longer in the buyer's feed": a status change, logged for the listing's page should it come back.
    await recordRfpChanges(
      supabase,
      archiveRows.map((e) => ({ rfpId: e.id, slug: e.slug, sourceKey: publicTenderSource(e.slug).key, field: "status" as const, oldValue: "published", newValue: "archived" })),
    );
  }

  return { status: 200, body: { matched, failed, inserted, refreshed, archived, logged } };
}

/**
 * Re-publish an archived row when its open feed lists the notice again and
 * it is still open. Only the sync archives public tenders (admins publish or
 * reject; buyers close their own RFPs as awarded/closed/expired), so this
 * undoes only our own archiving. Never for history feeds, never past the
 * closing date, never when another row for the same notice is published.
 */
export function shouldReopen(
  prior: ExistingRow,
  sameUrl: ExistingRow[],
  src: Pick<Source, "history">,
  deadline: string | null,
  today: string,
): boolean {
  if (prior.status !== "archived" || src.history) return false;
  if (!deadline || deadline < today) return false;
  return !sameUrl.some((e) => e.status === "published");
}

/**
 * Which existing row a candidate is (or "skip"). Open feeds keep their
 * long-standing rule — any row with the same official URL — but ignore closed-
 * archive rows. A history source matches only its own rows, and skips a
 * notice another source still has published (no duplicate on the board).
 */
export function priorFor(
  rows: ExistingRow[],
  src: Pick<Source, "key" | "history">,
  historyKeys: Set<string>,
): ExistingRow | null | "skip" {
  const keyOf = (e: ExistingRow) => publicTenderSource(e.slug).key;
  if (src.history) {
    const own = rows.filter((e) => keyOf(e) === src.key);
    if (own.length) return own[own.length - 1];
    return rows.some((e) => e.status === "published") ? "skip" : null;
  }
  const open = rows.filter((e) => !historyKeys.has(keyOf(e)) && !publicTenderSource(e.slug).closedArchive);
  return open.length ? open[open.length - 1] : null;
}

export interface ExistingRow {
  id: string;
  title: string;
  summary?: string | null;
  region_id: string | null;
  slug: string;
  source_url: string | null;
  status: string;
  deadline: string | null;
  updated_at?: string;
}

/**
 * Every public-source row, paged. PostgREST caps a response at 1,000 rows;
 * past that, rows beyond the cap looked "new", were re-inserted, and the
 * slug unique index failed the whole batch.
 */
async function allExistingPublic(supabase: Service): Promise<ExistingRow[]> {
  const PAGE = 1000;
  const out: ExistingRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("rfp_posts")
      .select("id,slug,source_url,status,deadline,title,summary,region_id")
      .eq("source_type", "public_source")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`existing rows lookup failed: ${error.message}`);
    out.push(...((data ?? []) as ExistingRow[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}
