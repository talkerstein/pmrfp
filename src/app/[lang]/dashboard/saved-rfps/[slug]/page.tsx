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
import { HowToSend, KeptRoom, LockedRoom, NoticeChanged, Paperwork, RoomTop, Signs } from "@/components/bid-room/parts";
import { BidWorkspace, type HandInItem, type PriceBand, type WorkspaceCopy } from "@/components/bid-room/workspace";
import { isDemoMode, requireRole } from "@/lib/access/access";
import { getBidCheckBySlug } from "@/lib/bid-check/data";
import { checklistFor, signsFor, type CheckItem } from "@/lib/bid-room/build";
import { fitFor, guideFor, listingFromRoom, pastPrices, tenderFacts } from "@/lib/bid-room/facts";
import { bidRoomDb, loadRoom, type RoomPage } from "@/lib/bid-room/store";
import { RFP_SLUG } from "@/lib/d1/contracts";
import { daysUntil, isPastContract } from "@/lib/data/fomo";
import { getFullRfp, getPublicTenderNoticeUrl, getRfpTeaser } from "@/lib/data/rfps";
import { isGcPackage } from "@/lib/gc/packages";
import { loadRfpChanges } from "@/lib/rfp-detail/changes";
import { money } from "@/lib/rfp-detail/format";
import { retenderView } from "@/lib/rfp-detail/retender";
import { similarWorkView } from "@/lib/rfp-detail/similar-work";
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
  const [loaded, full, facts] = await Promise.all([mine, fullRead, tenderFacts(tender, lang)]);
  const stored = loaded?.page?.stored ?? null;
  const closed = tender.status !== "open";
  // A finished job with nothing written about it has no room for a free account, nor for anyone who never saved it.
  if (closed && loaded && !demo && !stored && !(pro && loaded.page?.saved)) redirect(elsewhere);

  const { isPublic, country, province } = facts;
  const currency = country === "US" ? "USD" : "CAD";
  const days = closed ? null : daysUntil(tender.deadline);
  const trades = tender.categories.map((c) => tradeName(c, lang)).join(", ");
  const place = [tender.city, tender.province && regionName(tender.province, lang)].filter(Boolean).join(", ") || (tender.regionName ? regionName(tender.regionName, lang) : "");
  const national = !tender.city && !tender.province && (!tender.regionName || ["Canada", "United States"].includes(tender.regionName));
  const facets = getT("board").detail.facts;
  const poster = isPublic || isTownSource(tender.sourceType) ? facts.buyer : isGcPackage(tender) ? facets.gc : facets.pm;
  const noticeHref = isPublic ? (publicNotice ?? facts.permissionUrl) : null;
  const here = `/dashboard/saved-rfps/${tender.slug}`;
  const moved = changes.find((c) => c.field === "closing_date");

  const top = (extra?: React.ReactNode) => (
    <>
      <RoomTop
        title={facts.title}
        titleLang={facts.titleLang}
        line={[poster, place, trades].filter(Boolean).join(" · ")}
        deadline={tender.deadline}
        days={days}
        closed={closed}
        calendarHref={!closed && tender.deadline ? `/api/bid-room/calendar?bid=${tender.slug}&lang=${lang}` : null}
        noticeHref={noticeHref}
        tenderHref={tenderHref}
        isPublic={isPublic}
      >
        {extra}
      </RoomTop>
      {!closed && changes.length > 0 && <NoticeChanged moved={moved ? { from: moved.oldValue, to: moved.newValue } : null} on={changes[0].at} />}
      {closed && <p className="br-private">{t.room.closed}</p>}
    </>
  );

  if (!loaded) return <div>{top()}{failed}</div>;
  if (!db && !demo) return <div>{top()}<EmptyState title={t.room.offTitle} description={t.room.offBody} /></div>;

  const checklist = checklistFor(check, facts.prepare);
  const past = await pastPrices(tender, facts);

  if (!pro) {
    const gate = await gateKit(session, { returnPath: here, paidHref: "/dashboard/billing" });
    return (
      <div>
        {top(!closed && <SaveButton rfpSlug={tender.slug} rfpId={loaded.page?.rfpId} initialSaved={loaded.page?.saved ?? false} />)}
        {stored ? (
          <KeptRoom room={stored.room} currency={currency} cta={gate.btn("bid_room", t.kept.cta, buttonVariants({ size: "lg" }))} />
        ) : (
          <LockedRoom
            noticeItems={checklist.filter((i) => i.from === "notice").length}
            pastContracts={past.similar?.low != null ? past.similar.valued : 0}
            hasEarlier={past.earlier !== null}
            cta={gate.btn("bid_room", t.locked.cta, buttonVariants({ size: "lg" }))}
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
    insurance: Boolean(org.insurance_status),
    workersComp: country === "US" ? null : Boolean(org.wsib_status),
    projects: company?.projects ?? 0,
    references: company?.references ?? 0,
    frenchDocuments: lang !== "fr" && facts.prepare.some((p) => p.key === "formsQuebec"),
  });

  const items = checklist.map((i) => handInItem(i, isPublic, facts.workType === null || facts.workType === "construction"));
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
  const typed = full?.submissionInstructions?.trim();
  const stated = check?.submission.trim() ? { text: check.submission.trim(), lang: "en" } : typed ? { text: typed } : null;

  return (
    <div>
      {top()}
      <p className="br-private"><Lock aria-hidden /><span>{demo ? t.room.demo : `${t.room.private} ${t.save.idle}.`}</span></p>
      <BidWorkspace
        key={tender.slug}
        owner={session.userId}
        slug={tender.slug}
        lang={lang}
        initial={stored}
        items={items}
        asks={isPublic ? null : full?.requirements?.trim() || null}
        band={band}
        copy={copy}
        signs={signs && <Signs {...signs} trades={trades} area={place} areaAny={national} unread={isPublic && !check} />}
        prices={sim && <SimilarWorkCard view={similarWorkView(sim, true)} cta={null} />}
        earlier={past.earlier && <RetenderCard view={retenderView(past.earlier, true)} cta={null} />}
        side={
          <>
            <Paperwork org={org} country={country} />
            {!closed && (
              <HowToSend
                isPublic={isPublic}
                tenderHref={tenderHref}
                noticeHref={noticeHref}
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
