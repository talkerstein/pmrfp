import "@/components/bid-room/bid-room.css";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { SaveButton } from "@/components/dashboard/save-button";
import { EmptyState } from "@/components/public/empty-state";
import { PlatformGuide } from "@/components/rfp-detail/platform-guide";
import { RetenderCard } from "@/components/rfp-detail/retender";
import { SimilarWorkCard } from "@/components/rfp-detail/similar-work";
import { gateKit } from "@/components/trial/gate-kit";
import { buttonVariants } from "@/components/ui/button";
import { HowToSend, KeptRoom, LockedRoom, NoticeChanged, Paperwork, RoomTop, Signs, type Official } from "@/components/bid-room/parts";
import { BidWorkspace, type HandInItem, type PriceBand, type WorkspaceCopy } from "@/components/bid-room/workspace";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { getBidCheckBySlug } from "@/lib/bid-check/data";
import { checklistFor, onProfile, signsFor, type CheckItem } from "@/lib/bid-room/build";
import { fitFor, guideFor, listingFromRoom, pastPrices, tenderFacts } from "@/lib/bid-room/facts";
import { bidRoomDb, loadRoom, type RoomPage } from "@/lib/bid-room/store";
import { RFP_SLUG } from "@/lib/d1/contracts";
import { daysLeft } from "@/lib/data/closing-day";
import { isPastContract } from "@/lib/data/fomo";
import { getFullRfp, getPublicTenderNoticeUrl, getRfpTeaser } from "@/lib/data/rfps";
import { isGcPackage } from "@/lib/gc/packages";
import { loadRfpChanges } from "@/lib/rfp-detail/changes";
import { money } from "@/lib/rfp-detail/format";
import { retenderView } from "@/lib/rfp-detail/retender";
import { similarWorkView } from "@/lib/rfp-detail/similar-work";
import { getTownListing } from "@/lib/town-jobs/public-data";
import { isTownSource } from "@/lib/town-jobs/rules";
import { hasLocale, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt, formatDate } from "@/i18n/format";
import { getT, setLangFrom } from "@/i18n/server";
import { regionName, tradeName } from "@/i18n/terms";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").bidRoom.meta.room, robots: { index: false, follow: false } };
}

/**
 * The Bid Room: everything a trade needs for one bid, on one private page.
 * When it closes, whether it fits, what to hand in, what similar work sold
 * for, their own price and notes, and where to send it.
 *
 * Trade Pro (or a running trial) works in it. A free member sees when it
 * closes, the calendar button and the official notice, all free elsewhere
 * too, and what the room holds in counts. A member whose trial ended still
 * reads what they wrote. Every member only ever opens their own.
 */
export default async function BidRoomPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const lang = await setLangFrom(params);
  const { slug } = await params;
  if (!RFP_SLUG.test(slug)) notFound();
  // Each of these is its own trip to the database on the live site, and none needs another's answer.
  const [session, listed, check, changes, publicNotice] = await Promise.all([
    requireRole(["trade", "supplier"]),
    getRfpTeaser(slug, { archived: true }),
    getBidCheckBySlug(slug).catch(() => null),
    loadRfpChanges(slug),
    getPublicTenderNoticeUrl(slug).catch(() => null),
  ]);
  const org = session.organization;
  if (!org) redirect(localizePath("/onboarding", lang));
  /** Null once the job has left the public board: then there is no page to link to. */
  const tenderHref = listed ? `/rfps/${listed.slug}` : null;
  const t = getT("bidRoom");
  const demo = isDemoMode();
  const pro = demo || session.hasTradeAccess;
  const db = bidRoomDb();
  const mine = db
    ? loadRoom(db, { userId: session.userId, orgId: org.id, slug }).then((page) => ({ page }), () => null)
    : Promise.resolve<{ page: RoomPage | null }>({ page: null });
  const fullRead = pro ? getFullRfp(slug).catch(() => null) : null;
  // The room couldn't be read. Say so: an empty one would look as if their notes were gone.
  const failed = <EmptyState title={t.room.failedTitle} description={t.room.failedBody} />;
  let tender = listed;
  if (!tender) {
    const own = await mine;
    if (!own) return failed;
    if (!own.page) notFound();
    tender = listingFromRoom(slug, own.page.tender);
  }
  const elsewhere = localizePath(tenderHref ?? "/dashboard/saved-rfps", lang);
  // An award notice is somebody else's finished contract: there is nothing to bid on.
  if (isPastContract(tender)) redirect(elsewhere);
  const [loaded, full, facts, town] = await Promise.all([
    mine,
    fullRead,
    tenderFacts(tender, lang),
    // A town's own post: its name, its addenda, and its official tender when the post only points at one.
    isTownSource(tender.sourceType) ? getTownListing(slug) : null,
  ]);
  const stored = loaded?.page?.stored ?? null;
  // The database knows first when a job was taken down; its last day ends where the job is, like on the board.
  const live = loaded?.page?.tender;
  const left = daysLeft(tender.deadline, tender.province);
  const closed = live ? !live.open || (left ?? 0) < 0 : tender.status !== "open";
  // A finished job with nothing written about it has no room for a free account, nor for anyone who never saved it.
  if (closed && loaded && !demo && !stored && !(pro && loaded.page?.saved)) redirect(elsewhere);

  const { isPublic, country, province } = facts;
  const currency = country === "US" ? "USD" : "CAD";
  const days = closed ? null : left;
  const trades = tender.categories.map((c) => tradeName(c, lang)).join(", ");
  const place = [tender.city, tender.province && regionName(tender.province, lang)].filter(Boolean).join(", ") || (tender.regionName ? regionName(tender.regionName, lang) : "");
  const national = !tender.city && !tender.province && (!tender.regionName || ["Canada", "United States"].includes(tender.regionName));
  const facets = getT("board").detail.facts;
  const poster = isPublic ? facts.buyer : facts.publicBuyer ? town?.post.buyer_name?.trim() : isGcPackage(tender) ? facets.gc : facets.pm;
  const noticeHref = isPublic ? (publicNotice ?? facts.permissionUrl) : null;
  const here = `/dashboard/saved-rfps/${tender.slug}`;
  const townWords = getT("townJobs").listing;
  const portal = town?.post.official_portal?.trim() || townWords.officialPortal;
  const official: Official | null = isPublic
    ? { href: noticeHref, label: t.room.notice, note: t.send.public }
    : town?.post.post_kind === "tender_mirror"
      ? { href: town.post.official_url, label: fmt(townWords.officialBtn, { portal }), note: fmt(townWords.mirror, { buyer: town.post.buyer_name ?? "", portal }) }
      : null;
  // What changed since it was posted: seen by the importer on a notice we read, or said by the town in an addendum.
  const moved = changes.find((c) => c.field === "closing_date");
  const addendum = town?.addenda.at(-1);
  const change = changes.length
    ? { on: changes[0].at, moved: moved ? { from: moved.oldValue, to: moved.newValue } : null }
    : addendum
      ? { on: addendum.created_at, moved: town?.history.at(-1) ?? null, addendum: { number: addendum.number, body: addendum.body, href: tenderHref && `${tenderHref}#addenda` } }
      : null;

  const top = (extra?: React.ReactNode) => (
    <>
      <RoomTop
        title={facts.title}
        titleLang={facts.titleLang}
        line={[poster, place, trades].filter(Boolean).join(" · ")}
        deadline={tender.deadline}
        province={tender.province}
        days={days}
        closed={closed}
        calendarHref={!closed && tender.deadline ?`/api/bid-room/calendar?bid=${tender.slug}&lang=${lang}` : null}
        official={official}
        tenderHref={tenderHref}
      >
        {extra}
      </RoomTop>
      {!closed && change && <NoticeChanged {...change} />}
      {closed && <p className="br-private">{t.room.closed}</p>}
    </>
  );

  if (!loaded) return <div>{top()}{failed}</div>;
  if (!db && !demo) return <div>{top()}<EmptyState title={t.room.offTitle} description={t.room.offBody} /></div>;

  const checklist = checklistFor(check, facts.prepare, official !== null);
  const past = await pastPrices(tender, facts);

  // data-clarity-mask: Microsoft Clarity records pages (after cookie consent), and it must not record what a member writes here.
  if (!pro) {
    const gate = await gateKit(session, { returnPath: here, paidHref: "/dashboard/billing" });
    const button = buttonVariants({ size: "lg", className: "br-cta" });
    return (
      <div data-clarity-mask="True">
        {top(!closed && <SaveButton rfpSlug={tender.slug} rfpId={loaded.page?.rfpId} initialSaved={loaded.page?.saved ?? false} />)}
        {stored ? (
          <KeptRoom room={stored.room} currency={currency} cta={gate.btn("bid_room", t.kept.cta, button)} />
        ) : (
          <LockedRoom
            noticeItems={checklist.filter((i) => i.from === "notice").length}
            pastContracts={past.similar?.low != null ? past.similar.valued : 0}
            earlier={past.earlier?.best.winner ? (past.earlier.best.amount !== null ? "priced" : "won") : null}
            cta={gate.btn("bid_room", t.locked.cta, button)}
          />
        )}
      </div>
    );
  }

  const company = loaded.page?.company ?? null;
  // "Should you bid?" is over once the job is.
  const signs = closed ? null : signsFor({
    days,
    ...(await fitFor(tender, company)),
    check,
    insurance: onProfile(org.insurance_status),
    workersComp: country === "US" ? null : onProfile(org.wsib_status),
    projects: company?.projects ?? 0,
    references: company?.references ?? 0,
    frenchDocuments: lang !== "fr" && facts.inFrench,
  });
  const yours = tender.categories.filter((c) => company?.trades.includes(c)).map((c) => tradeName(c, lang)).join(", ") || trades;

  const items = checklist.map((i) => handInItem(i, facts.publicBuyer, facts.workType === null || facts.workType === "construction"));
  // A private job's site visit is a date on the job, not a line someone read out of a notice.
  const visit = full?.siteVisitDate;
  if (visit && !items.some((i) => i.id === "siteVisit")) {
    items.unshift({ id: "siteVisit", from: "notice", label: t.items.siteVisit, stated: formatDate(visit.slice(0, 10), lang, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) });
  }

  const sim = past.similar;
  const span = sim && sim.low !== null && sim.high !== null ? { low: sim.low, high: sim.high } : null;
  const say = sim?.middleHalf ? t.price.half : t.price.all;
  const inWords = span && { low: money(span.low, currency, lang), high: money(span.high, currency, lang) };
  const band: PriceBand | null = span && inWords
    ? { ...span, lines: { below: fmt(say.below, inWords), inside: fmt(say.inside, inWords), above: fmt(say.above, inWords) } }
    : null;

  const copy: WorkspaceCopy = {
    stage: t.stage, decide: t.decide, handIn: t.handIn, price: t.price, notes: t.notes, save: t.save,
    noticeTitle: isPublic ? t.handIn.notice : t.handIn.job,
    noticeNote: check ? (changes.length ? `${t.handIn.noticeNote} ${t.handIn.changed}` : t.handIn.noticeNote) : null,
    usualTitle: province ? fmt(t.handIn.usual, { place: regionName(province, lang) }) : t.handIn.usualAny,
  };
  const guide = closed ? null : guideFor(tender, facts, noticeHref);
  // On a public tender this field is our importer's own line, not something the notice says.
  const typed = isPublic ? null : full?.submissionInstructions?.trim();
  const stated = check?.submission.trim() ? { text: check.submission.trim(), lang: "en" } : typed ? { text: typed } : null;

  return (
    <div data-clarity-mask="True">
      {top()}
      <p className="br-private"><Lock aria-hidden /><span>{demo ? t.room.demo : `${t.room.private} ${t.save.idle}.`}</span></p>
      <BidWorkspace
        // A new member or a new job is a new screen: nothing of the last one may stay on it.
        key={`${session.userId}:${tender.slug}`}
        owner={session.userId}
        slug={tender.slug}
        lang={lang}
        initial={stored}
        items={items}
        asks={facts.statesNeeds && !check ? full?.requirements?.trim() || null : null}
        band={band}
        copy={copy}
        signs={signs && <Signs {...signs} org={org} trades={trades} yours={yours} area={place} areaAny={national} unread={isPublic && !check} />}
        prices={sim && <SimilarWorkCard view={similarWorkView(sim, true)} cta={null} />}
        earlier={past.earlier && <RetenderCard view={retenderView(past.earlier, true)} cta={null} />}
        side={
          <>
            <Paperwork org={org} country={country} />
            {!closed && (
              <HowToSend
                official={official}
                tenderHref={tenderHref}
                stated={stated}
                contact={full?.contactVisibility === "public_contact" ? { name: full.contactName, email: full.contactEmail, phone: full.contactPhone } : null}
              />
            )}
            {guide && <PlatformGuide platform={guide} />}
          </>
        }
      />
    </div>
  );
}

/** One checklist line in the page's words, with the tender page's longer explanation behind it. */
function handInItem(item: CheckItem, publicBuyer: boolean, construction: boolean): HandInItem {
  const t = getT("bidRoom");
  const guide = getT("rfpDepth").prepare;
  let explain: string | undefined = item.id === "experience" || item.id === "addenda" ? t.explain[item.id] : undefined;
  if (item.prepare) {
    const { key, code } = item.prepare;
    const text = guide.items[key === "bonding" ? (!publicBuyer ? "bondingPrivate" : construction ? "bonding" : "bondingOther") : key].b;
    explain = code ? fmt(text, { board: guide.boards[code] }) : text;
  }
  return { id: item.id, from: item.from, label: t.items[item.id], ...(item.stated ? { stated: item.stated, statedLang: "en" } : {}), ...(explain ? { explain } : {}) };
}
