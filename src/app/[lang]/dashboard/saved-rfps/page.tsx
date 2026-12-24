import "@/components/bid-room/bid-room.css";
import type { Metadata } from "next";
import { CalendarPlus, Lock } from "lucide-react";
import Link from "@/i18n/link";
import { isCustomerD1Staging, isIsolatedD1Staging, stagingListingSlug } from "@/lib/d1/staging-config";
import { SaveButton } from "@/components/dashboard/save-button";
import { PageHeader } from "@/components/dashboard/stat-card";
import { DeadlineTile } from "@/components/platform/deadline-tile";
import { EmptyState } from "@/components/public/empty-state";
import { gateKit } from "@/components/trial/gate-kit";
import { buttonVariants } from "@/components/ui/button";
import { whenLeft } from "@/components/bid-room/parts";
import { RefreshAfterRoom } from "@/components/bid-room/refresh-list";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { groupOf, type BidGroup } from "@/lib/bid-room/model";
import { bidRoomDb, listRooms, type RoomSummary } from "@/lib/bid-room/store";
import type { SavedRfpItem } from "@/lib/d1/contracts";
import { loadSavedRfps } from "@/lib/d1/saved-page";
import { daysUntil, isPastContract } from "@/lib/data/fomo";
import { listRfps } from "@/lib/data/rfps";
import type { RfpListItem } from "@/lib/data/types";
import { deadlineTone } from "@/lib/platform/deadline";
import { cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { publicTenderSource } from "@/lib/tenders/sources";
import { displayTitle } from "@/lib/tenders/title";
import { hasLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt, formatNumber } from "@/i18n/format";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { regionName, tradeName } from "@/i18n/terms";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").bidRoom.meta.list };
}

interface Bid {
  slug: string;
  rfpId: string;
  title: string;
  titleLang: "fr" | undefined;
  /** Place and trade. */
  line: string;
  deadline: string | null;
  days: number | null;
  closed: boolean;
  /** An award notice someone saved: nothing to bid on, so no room. */
  award: boolean;
  /** The job still has a public page (a manager's job that ended has none). */
  hasPage: boolean;
  room: RoomSummary | null;
}

const GROUPS: BidGroup[] = ["working", "waiting", "finished"];

/** Soonest closing first, no date last. Finished ones the other way round: the latest on top. */
const byClosing = (a: Bid, b: Bid) => (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") || a.slug.localeCompare(b.slug);

function bidOf(saved: SavedRfpItem, listed: RfpListItem | undefined, room: RoomSummary | null): Bid {
  const lang = getLang();
  const deadline = listed?.deadline ?? saved.deadline ?? null;
  const sourceType = listed?.sourceType ?? saved.sourceType ?? null;
  const days = daysUntil(deadline);
  const award = isPastContract({ slug: saved.slug, sourceType });
  const place = [listed?.city, listed?.province && regionName(listed.province, lang)].filter(Boolean).join(", ") || (listed?.regionName ? regionName(listed.regionName, lang) : "");
  return {
    slug: saved.slug,
    rfpId: saved.rfpId,
    title: cleanTenderTitle(listed?.title ?? displayTitle(saved.title, sourceType).title),
    titleLang: sourceType === "public_source" && publicTenderSource(saved.slug).key === "seao" ? "fr" : undefined,
    line: [place, listed?.categories[0] && tradeName(listed.categories[0], lang)].filter(Boolean).join(" · "),
    deadline,
    days,
    // The board's copy counts its days in UTC and calls a job closed on the evening of its last day: the database and the bidder's own day decide.
    closed: award || (saved.status ? saved.status !== "published" : Boolean(listed && listed.status !== "open")) || (days !== null && days < 0),
    award,
    hasPage: Boolean(listed) || !saved.status || saved.status === "published" || (saved.status === "archived" && sourceType === "public_source"),
    room,
  };
}

/**
 * "My bids": every job the member saved or has a Bid Room for, the soonest
 * closing first, with where they are on each one. Saving is free
 * (lib/access/free-actions); the Bid Room behind each job is Trade Pro.
 */
export default async function MyBidsPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("bidRoom");
  const session = await requireRole(["trade", "supplier"]);
  const demo = isDemoMode();
  const staging = isIsolatedD1Staging();
  const db = bidRoomDb();
  const [saved, rooms] = await Promise.all([
    demo && !staging ? [] : loadSavedRfps(session.userId).catch(() => null),
    db ? listRooms(db, session.userId).catch(() => null) : new Map<string, RoomSummary>(),
  ]);
  // A job with a Bid Room stays on the list when its bookmark is gone: what they wrote must never be out of reach.
  const jobs = new Map((saved ?? []).map((s) => [s.slug, s]));
  for (const [slug, room] of rooms ?? []) if (!jobs.has(slug)) jobs.set(slug, room.job);
  const board = jobs.size ? new Map((await listRfps().catch(() => [])).map((r) => [r.slug, r])) : new Map<string, RfpListItem>();
  const bids = [...jobs.values()].map((s) => bidOf(s, board.get(s.slug), rooms?.get(s.slug) ?? null));
  const locked = !session.hasTradeAccess && !demo;
  const gate = locked && bids.length ? await gateKit(session, { returnPath: "/dashboard/saved-rfps", paidHref: "/dashboard/billing" }) : null;

  const card = (b: Bid) => {
    const roomHref = `/dashboard/saved-rfps/${b.slug}`;
    // A free member's saved job still opens the tender itself, as it always has; notes from an ended trial open too.
    const href = !b.award && (!locked || b.room) ? roomHref : b.hasPage ? `/rfps/${b.slug}` : null;
    return (
      <article key={b.slug} className={`br-item${b.closed ? " over" : ""}`} data-bid={b.slug}>
        {/* A job can end before its closing date (filled, or withdrawn): then that date says nothing true. */}
        <DeadlineTile deadline={b.closed && (b.days ?? 0) >= 0 ? null : b.deadline} closed={b.closed} />
        <div className="br-item-main">
          <h3 lang={b.titleLang}>{href ? <Link href={href} prefetch={false}>{b.title}</Link> : b.title}</h3>
          <p className="br-item-meta">
            {b.line && `${b.line} · `}
            <strong className={b.closed ? "later" : deadlineTone(b.days)}>{whenLeft(b.days, b.closed)}</strong>
          </p>
          {b.room && (
            <div className="br-item-tags">
              <span className={`pf-tag ${b.room.stage === "won" ? "green" : b.room.stage === "looking" ? "" : "navy"}`}>{t.stage.names[b.room.stage]}</span>
              {b.room.decision === "pass" && <span className="pf-tag">{t.list.passed}</span>}
              {b.room.total > 0 && <span>{fmt(t.list.ready, { done: formatNumber(b.room.done, lang), total: formatNumber(b.room.total, lang) })}</span>}
            </div>
          )}
        </div>
        <div className="br-item-acts">
          {!b.award && (!b.closed || b.room) && (
            <Link href={roomHref} prefetch={false} className={buttonVariants(locked ? { variant: "outline", size: "lg", className: "h-11 text-foreground" } : { size: "lg", className: "h-11" })}>
              {locked && <Lock className="size-4" aria-hidden />}
              {t.list.open}
            </Link>
          )}
          {!b.closed && b.deadline && (
            <a href={`/api/bid-room/calendar?bid=${b.slug}&lang=${lang}`} className={buttonVariants({ variant: "outline", size: "icon-lg", className: "text-foreground" })} title={t.when.add} aria-label={`${t.when.add}: ${b.title}`}>
              <CalendarPlus aria-hidden />
            </a>
          )}
          {/* A job they wrote about isn't removed with one tap: "I'm passing" in its room puts it under Finished. */}
          {!b.room && <SaveButton rfpId={b.rfpId} rfpSlug={b.slug} initialSaved removeOnly className="h-11" />}
        </div>
      </article>
    );
  };

  return (
    <div>
      <RefreshAfterRoom />
      <PageHeader title={t.list.title} description={t.list.description} />

      {staging && !isCustomerD1Staging() && (
        <div className="mb-4 rounded-lg border bg-card p-4">
          <h2 className="mb-2 font-semibold">Synthetic native-login listing</h2>
          <p className="mb-2 text-sm text-muted-foreground">Save or remove this test listing, then refresh to verify the result.</p>
          <SaveButton rfpSlug={stagingListingSlug} initialSaved={saved?.some((row) => row.slug === stagingListingSlug)} />
        </div>
      )}

      {gate && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-teal-300 bg-teal-50/60 p-4" data-gate="my-bids">
          <p className="max-w-2xl text-sm text-muted-foreground"><strong className="text-foreground">{t.list.upsellTitle}</strong> {t.list.upsellBody}</p>
          {gate.btn("bid_room", t.list.upsellCta, buttonVariants({ className: "br-cta" }), { plansClassName: "text-sm text-muted-foreground underline" })}
        </div>
      )}

      {/* One of the two couldn't be read: say so, and show what the other one knows. Never "No bids yet". */}
      {(saved === null || rooms === null) && (
        <p role="status" className="mb-4 text-sm text-muted-foreground">{saved === null ? getT("platformDaily").saved.unavailable : t.list.failed}</p>
      )}
      {saved !== null && rooms !== null && bids.length === 0 && (
        <EmptyState title={t.list.emptyTitle} description={t.list.emptyBody}>
          <Link href="/dashboard/rfps" className={buttonVariants()}>
            {t.list.browse}
          </Link>
        </EmptyState>
      )}
      {GROUPS.map((g) => {
        const list = bids.filter((b) => groupOf(b.room, b.closed) === g).sort(byClosing);
        if (g === "finished") list.reverse();
        return list.length ? (
          <section key={g} className="br-list-group" data-group={g}>
            <h2>{t.list.groups[g]}</h2>
            <div className="br-list">{list.map(card)}</div>
          </section>
        ) : null;
      })}
    </div>
  );
}
