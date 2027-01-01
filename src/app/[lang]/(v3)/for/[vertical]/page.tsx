import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DirectoryCard } from "@/components/public/directory-card";
import { AudienceLanding, type AudienceKey } from "@/components/v3/audience";
import { JsonLd, breadcrumbSchema, faqSchema } from "@/lib/seo/jsonld";
import { getVerticalFor } from "@/lib/seo/verticals.fr";
import { listVendors } from "@/lib/data/directory";
import { PHOTOS, type Photo } from "@/lib/photos";
import { getDictionary } from "@/i18n/dictionaries";
import { getLang, getT, setLangFrom } from "@/i18n/server";
import { hasLocale, localizePath } from "@/i18n/config";
import { alternatesFor } from "@/i18n/metadata";
import { fmt } from "@/i18n/format";
import { getSession, isAdminRole } from "@/lib/access/access";
import { showCondoPilot } from "@/lib/condo-board/config";
import { PilotPanel } from "@/components/condo-board/pilot-panel";
import { BoardTools } from "@/components/condo-board/board-tools";

// Buyer pages show real member companies from the live directory. A page built
// at deploy keeps its empty build-time copy on the VPS, so the showcase never
// showed (see test/unit/vps-live-data-pages.test.ts). Unknown slugs 404 below.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ lang: string; vertical: string }> }): Promise<Metadata> {
  const { lang, vertical } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const v = getVerticalFor(vertical, l);
  if (!v) return { title: getDictionary(l).seo.notFound };
  return { title: v.metaTitle, description: v.metaDescription, alternates: alternatesFor(l, `/for/${v.slug}`) };
}

/** Buyers post work and hire; sellers find work and get found. The page's proof and steps follow that. */
const BUYERS = new Set(["builders", "general-contractors", "real-estate", "condo-boards", "investors"]);

const HERO_PHOTO: Record<string, Photo> = {
  builders: PHOTOS.siteCrew,
  "general-contractors": PHOTOS.scaffolding,
  tradesmen: PHOTOS.electrical,
  "sales-teams": PHOTOS.officeTower,
  investors: PHOTOS.retailAerial,
  "real-estate": PHOTOS.keys,
  "condo-boards": PHOTOS.condo,
  suppliers: PHOTOS.loadingDocks,
};

/** Photo behind feature 01 and the closing band. */
const SECOND_PHOTO: Record<string, Photo> = {
  builders: PHOTOS.framing,
  "general-contractors": PHOTOS.drywall,
  tradesmen: PHOTOS.floorCoating,
  "sales-teams": PHOTOS.lobby,
  investors: PHOTOS.parkingLot,
  "real-estate": PHOTOS.lobbyGates,
  "condo-boards": PHOTOS.elevatorLobby,
  suppliers: PHOTOS.floorCrew,
};

const KEY: Record<string, AudienceKey> = {
  tradesmen: "tradesmen",
  "condo-boards": "condo",
  investors: "investors",
  "real-estate": "realestate",
  suppliers: "suppliers",
  builders: "builders",
  "general-contractors": "gc",
};

/** Audience landing template (Claude Design), one per vertical. */
export default async function VerticalPage({ params }: { params: Promise<{ vertical: string }> }) {
  await setLangFrom(params);
  const seo = getT("seo");
  const t = seo.vertical;
  const lang = getLang();
  const { vertical } = await params;
  const v = getVerticalFor(vertical, lang);
  if (!v) notFound();
  const buyer = BUYERS.has(v.slug);
  const photo = HERO_PHOTO[v.slug] ?? PHOTOS.officeTower;
  const second = SECOND_PHOTO[v.slug] ?? PHOTOS.lobby;
  const vendors = buyer ? await listVendors({ sort: "featured" }).catch(() => []) : [];
  const showcase = vendors.filter((x) => x.logoUrl).slice(0, 3);

  // Condo board pilot (docs/condo-boards): an extra block above the existing
  // page, behind PMRFP_CONDO_PILOT (admins always see it). The page's own H1,
  // title, description, FAQ and JSON-LD stay exactly as they are.
  // data-clarity-mask: Microsoft Clarity (loaded after cookie consent) records
  // none of the block's text, so a board's quote amounts and the walkthrough
  // form never reach a third party (docs/condo-boards/PILOT.md, privacy).
  let condoPilot = false;
  if (v.slug === "condo-boards") {
    const session = await getSession().catch(() => null);
    condoPilot = showCondoPilot({ isAdmin: !!session && isAdminRole(session.profile.primary_role), lang });
  }

  return (
    <>
      {condoPilot && (
        <section aria-label="Condo board quote check" className="bg-[#FAFAFD]" data-clarity-mask="True">
          <div className="mx-auto max-w-[1200px] px-4 pb-14 pt-6 sm:px-8">
            <div className="mb-10">
              <PilotPanel />
            </div>
            <BoardTools writerHref={localizePath("/rfp-writer", lang)} calendarHref={localizePath("/contract-renewal-calendar", lang)} />
            <div className="mt-6 text-[15px] text-[#1B1D3A]">
              Only got one quote?{" "}
              <a className="font-bold text-[#282B59] underline" href={localizePath("/resources/only-one-quote", lang)}>See when that is reasonable, and record who you asked</a>.
            </div>
          </div>
        </section>
      )}
      <JsonLd
        data={breadcrumbSchema([
          { name: seo.crumbs.home, path: localizePath("/", lang) },
          { name: seo.crumbs.solutions, path: localizePath("/for", lang) },
          { name: v.name, path: localizePath(`/for/${v.slug}`, lang) },
        ])}
      />
      <JsonLd data={faqSchema(v.faqs)} />
      <AudienceLanding
        lang={lang}
        c={{
          key: KEY[v.slug] ?? null,
          side: buyer ? "buyer" : "seller",
          label: fmt(t.eyebrow, { who: v.who }),
          h1: v.headline,
          sub: v.positioning,
          cta: v.cta,
          cta2: v.secondaryCta,
          img: photo.src,
          f1Img: second.src,
          getLabel: t.withUs,
          getHead: t.changesTitle,
          tags: v.features,
          today: { head: t.today, items: v.pains },
          features: v.valueProps.map((x) => ({ t: x.title, d: x.desc })),
          steps: t.steps[buyer ? "buyer" : "seller"].map((s) => ({ t: s.title, d: s.desc })),
          sellerSub: getT("sales").forTrades.pricing.body,
          faq: v.faqs,
          disclaimer: getT("common").disclaimer,
          endHead: v.headline,
          endSub: v.positioning,
          endImg: second.src,
          extra:
            buyer && showcase.length === 3 ? (
              <div>
                <div className="a-open-head" style={{ marginTop: 0 }}>
                  <h2 className="h2" style={{ fontSize: 34 }}>{t.proofBuyer}</h2>
                  <a href={localizePath("/directory", lang)} style={{ fontWeight: 700 }}>{seo.browseDirectory} →</a>
                </div>
                <div className="mt-8 grid gap-4 md:grid-cols-3">
                  {showcase.map((x) => <DirectoryCard key={x.slug} vendor={x} />)}
                </div>
              </div>
            ) : undefined,
        }}
      />
    </>
  );
}

