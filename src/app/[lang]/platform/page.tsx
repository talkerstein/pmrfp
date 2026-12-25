import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { getSession } from "@/lib/access/access";
import { LogoMark } from "@/components/logo";
import { Journey, WidenButton, type Option } from "@/components/platform/journey";
import { OpportunityCard } from "@/components/platform/opportunity-card";
import { SavePill } from "@/components/platform/save-pill";
import { listVendors } from "@/lib/data/directory";
import { compactDollars } from "@/lib/data/fomo";
import { listWinners, type Winner } from "@/lib/data/winners";
import type { RfpListItem, VendorListItem } from "@/lib/data/types";
import { PHOTOS } from "@/lib/photos";
import { VisitorHome } from "@/components/platform/visitor-home";
import { HomeSponsor } from "@/components/sponsors/home-sponsor";
import { RecentWork } from "@/components/work/recent-work";
import { visitorStats } from "@/lib/platform/visitor-stats";
import { awardsOnRecord } from "@/lib/data/site-counters";
import { listAllRfpsCached } from "@/lib/data/trade-city";
import { loadPermitCityStats } from "@/lib/open-data/permit-pages";
import { frenchLast, openTenders, platformContext } from "@/lib/platform/feed";
import { PLATFORM_HOME } from "@/lib/platform/nav";
import { ALL_REGION, INTEL_TOPICS, ROLE_KIND, ROLE_SIGNUP, isPersonalized, roleFromAccount, splitMatches, type PlatformPrefs } from "@/lib/platform/prefs";
import { getT, setLangFrom } from "@/i18n/server";
import { getVisitorMarket } from "@/lib/visitor-geo.server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";

/** Canvas board "Desktop prototype - visitor to activated member": the home feed. */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformCore.home.metaTitle };
}

const MATCH_LIMIT = 20;
const OTHER_LIMIT = 5;

async function topWinners(country: "CA" | "US", n: number): Promise<Winner[]> {
  try {
    return (await listWinners(country)).sort((a, b) => b.totalValue - a.totalValue).slice(0, n);
  } catch {
    return [];
  }
}

export default async function PlatformHomePage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ setup?: string }> }) {
  const lang = await setLangFrom(params);
  // Every version of this page needs the board, and the signed-out one the directory too. They start
  // together: each trip to the database that waits for another adds about a third of a second.
  const [{ setup }, ctx, open, directory] = await Promise.all([
    searchParams,
    platformContext(),
    getVisitorMarket().then((c) => openTenders(c)),
    getSession().then((s) => (s ? [] : listVendors())).catch(() => [] as VendorListItem[]),
  ]);
  const t = getT("platformCore").home;
  const j = getT("platformCore").journey;
  const g = getT("platformGate").member;
  const errorLabel = getT("platformCore").tender.saveError;
  const { country, session, categories, regions } = ctx;
  const L = (p: string) => localizePath(p, lang);

  // Signed out: the preview and the push to a free account. Nobody is asked what they are here.
  if (!session) {
    // Activity, not size (Rishon, Dec 8 2026): award dollars as /rfps counts them, permits as /building-permits does.
    const [awardsValue, permits] = await Promise.all([
      listAllRfpsCached().then((rows) => awardsOnRecord(rows, country).value).catch(() => 0),
      loadPermitCityStats().then((cities) => cities.filter((c) => c.country === country).reduce((a, c) => a + c.count, 0)).catch(() => 0),
    ]);
    const stats = visitorStats({ open, awardsValue, permits });
    return <VisitorHome countryName={t.country[country]} open={frenchLast(open, lang)} stats={stats} regions={regions.map((r) => ({ slug: r.slug, label: regionName(r.name, lang) }))} sponsor={<HomeSponsor market={country} />} work={<RecentWork vendors={directory} />} />;
  }

  // A member's side comes from their account, so the role question never opens on its own.
  const prefs: PlatformPrefs = ctx.prefs ?? { role: roleFromAccount(session.profile?.primary_role), picks: [], region: "" };

  const personalized = isPersonalized(prefs);
  const kind = ROLE_KIND[prefs.role];
  const countryName = t.country[country];
  const pickNames = new Set(categories.filter((c) => prefs?.picks.includes(c.slug)).map((c) => c.name));
  const pickLabels = kind === "intel"
    ? INTEL_TOPICS.filter((k) => prefs?.picks.includes(k)).map((k) => j.topics[k])
    : [...pickNames].map((n) => tradeName(n, lang));
  const regionRow = regions.find((r) => r.slug === prefs?.region);
  const place = regionRow ? regionName(regionRow.name, lang) : fmt(t.allOf, { country: countryName });
  const join = L(prefs ? ROLE_SIGNUP[prefs.role] : "/sign-up");

  // Each side loads only what it shows.
  let matches: RfpListItem[] = [];
  let others: RfpListItem[] = [];
  let vendors: VendorListItem[] = [];
  let coMatched = false;
  if (kind === "work") {
    if (personalized) {
      const inRegion = prefs.region === ALL_REGION ? open : await openTenders(country, prefs.region);
      ({ matches, others } = splitMatches(open, inRegion, pickNames));
    } else {
      matches = frenchLast(open, lang);
    }
  } else if (kind === "hire") {
    const all = await listVendors({ country }).catch(() => [] as VendorListItem[]);
    const fit = all.filter((v) => v.categories.some((c) => pickNames.has(c)));
    coMatched = fit.length > 0;
    vendors = (coMatched ? fit : all).slice(0, 6);
  }
  const winners = kind === "hire" ? [] : await topWinners(country, kind === "intel" ? 8 : 3);
  const n = matches.length;

  const headline = !personalized
    ? t.headline.default
    : kind === "hire" ? t.headline.hire
    : kind === "intel" ? t.headline.intel
    : n === 0 ? t.headline.none
    : plural(n, { one: t.headline.matchOne, other: t.headline.matchOther }, { n: formatNumber(n, lang) });
  const subline = !personalized ? t.sub.default : kind === "hire" ? t.sub.hire : kind === "intel" ? t.sub.intel : session ? t.sub.member : t.sub.guest;

  const action = (r: RfpListItem) =>
    ctx.canSave ? <SavePill slug={r.slug} initialSaved={ctx.saved.has(r.slug)} label={getT("boardClient").save.save} savedLabel={getT("boardClient").save.saved} errorLabel={errorLabel} /> : undefined;

  const checklist = session
    ? [
        { label: t.checklist.acct, done: true, href: "/dashboard/settings" },
        { label: t.checklist.trades, done: (prefs?.picks.length ?? 0) > 0, href: `${PLATFORM_HOME}?setup=tailor` },
        { label: t.checklist.area, done: !!prefs?.region, href: `${PLATFORM_HOME}?setup=tailor` },
        { label: t.checklist.company, done: !!session.organization?.name, href: "/dashboard/company" },
        { label: t.checklist.publish, done: session.organization?.profile_status === "approved", href: "/dashboard/company" },
      ]
    : [];
  const doneCount = checklist.filter((k) => k.done).length;

  const tradeOptions: Option[] = categories.map((c) => ({ slug: c.slug, label: tradeName(c.name, lang) }));
  const regionOptions: Option[] = [{ slug: ALL_REGION, label: fmt(t.allOf, { country: countryName }) }, ...regions.map((r) => ({ slug: r.slug, label: regionName(r.name, lang) }))];
  // Only when the member asks for it ("Pick trades and area", "Edit").
  const showJourney = setup === "role" || setup === "tailor";

  return (
    <>
      <div className="pf-cols">
        <div className="pf-main" style={{ flex: "999 1 560px" }}>
          <div className="pf-navy pf-homehero">
            <div className="pf-stack" style={{ flex: "1 1 300px", minWidth: 0, gap: 10 }}>
              <div className="pf-mo">{t.eyebrow}</div>
              <h1 className="pf-h" style={{ fontSize: 38, letterSpacing: -1.3 }}>{headline}</h1>
              <p className="pf-mu" style={{ margin: 0, fontSize: 17 }}>{subline}</p>
            </div>
            <div className="pf-heroart">
              <i aria-hidden />
              <Image src={PHOTOS.hvac.src} alt={PHOTOS.hvac.alt} width={136} height={114} className="a" />
              <Image src={PHOTOS.roof.src} alt={PHOTOS.roof.alt} width={150} height={124} className="b" />
              <span className="pf-sticker">{t.sticker}</span>
            </div>
          </div>

          {personalized ? (
            <div className="pf-card pf-wrap" style={{ padding: "10px 14px" }}>
              <strong>{[pickLabels.join(", "), place].filter(Boolean).join(" - ")}</strong>
              <span className="pf-grow" />
              <Link href={`${PLATFORM_HOME}?setup=tailor`} className="pf-textbtn">{t.edit}</Link>
            </div>
          ) : (
            <div className="pf-navy pf-wrap" style={{ borderRadius: 14, padding: "14px 16px", gap: 12 }}>
              <div style={{ flex: "1 1 280px" }}>
                <strong>{g.tailorTitle}</strong>
                <div className="pf-mu" style={{ fontSize: 13 }}>{g.tailorBody}</div>
              </div>
              <Link href={`${PLATFORM_HOME}?setup=tailor`} className="pf-btn mint sm">{g.tailorCta}</Link>
            </div>
          )}

          {kind === "work" && (
            <>
              {personalized && (
                <div className="pf-navy pf-wrap" style={{ borderRadius: 14, padding: "14px 16px", gap: 12 }}>
                  <div style={{ flex: "1 1 280px" }}>
                    <strong>{fmt(t.alert.title, { trades: pickLabels.join(", "), place })}</strong>
                    <div className="pf-mu" style={{ fontSize: 13 }}>{t.alert.sub}</div>
                  </div>
                  <Link href="/weekly-email" className="pf-btn mint sm">{t.alert.cta}</Link>
                </div>
              )}

              {personalized && n === 0 && (
                <div className="pf-card pf-stack" style={{ padding: 24, borderStyle: "dashed", borderColor: "var(--pf-field)", gap: 8 }}>
                  <strong style={{ fontSize: 18 }}>{t.none.title}</strong>
                  <span className="pf-mu">{t.none.body}</span>
                  <div className="pf-wrap" style={{ gap: 8 }}>
                    {prefs.region !== ALL_REGION && <WidenButton prefs={prefs} label={fmt(t.none.widen, { country: countryName })} />}
                    <Link href={`${PLATFORM_HOME}?setup=tailor`} className="pf-btn out sm">{t.none.add}</Link>
                  </div>
                </div>
              )}

              {!personalized && n > 0 && <h2 className="pf-h md">{fmt(t.openTitle, { country: countryName })}</h2>}
              {matches.slice(0, MATCH_LIMIT).map((r) => <OpportunityCard key={r.slug} item={r} action={action(r)} />)}
              {n > MATCH_LIMIT && <Link href="/rfps" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.seeAll}</Link>}

              {!session?.hasTradeAccess && (
                <article className="pf-card strong pf-wrap" style={{ gap: 16 }}>
                  <div className="pf-stack" style={{ flex: "1 1 320px", gap: 6 }}>
                    <div className="pf-tags"><span className="pf-tag navy">{t.pro.tag}</span></div>
                    <strong className="pf-h md" style={{ fontSize: 18 }}>{t.pro.title}</strong>
                    <span className="pf-mu">{t.pro.body}</span>
                  </div>
                  <Link href="/platform/trade-pro" className="pf-btn sm">{t.pro.cta}</Link>
                </article>
              )}

              {personalized && others.length > 0 && (
                <div className="pf-stack" style={{ gap: 8 }}>
                  <h2 className="pf-h md" style={{ fontSize: 18, marginTop: 8 }}>{fmt(t.othersTitle, { country: countryName })}</h2>
                  {others.slice(0, OTHER_LIMIT).map((r) => <OpportunityCard key={r.slug} item={r} action={action(r)} />)}
                  <Link href="/rfps" className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{t.seeAll}</Link>
                </div>
              )}
            </>
          )}

          {kind === "hire" && (
            <>
              <form action={L("/rfp-writer")} className="pf-card strong pf-stack" style={{ padding: 20, gap: 12 }}>
                <label htmlFor="pf-need" className="pf-h md">{t.hire.label}</label>
                <div className="pf-wrap" style={{ gap: 8 }}>
                  <input id="pf-need" name="need" type="text" placeholder={t.hire.placeholder} className="pf-input" style={{ flex: "1 1 320px" }} />
                  <button type="submit" className="pf-btn">{t.hire.cta}</button>
                </div>
                <span className="pf-mu" style={{ fontSize: 13 }}>{t.hire.note}</span>
              </form>
              <h2 className="pf-h md" style={{ fontSize: 18, marginTop: 8 }}>{coMatched ? fmt(t.hire.coMatched, { trades: pickLabels.join(", ") }) : t.hire.coTitle}</h2>
              {vendors.length === 0 && <div className="pf-card pf-mu">{t.hire.empty}</div>}
              {vendors.map((v) => (
                <article key={v.slug} className="pf-card pf-wrap" style={{ gap: 16 }}>
                  <div className="pf-mono">{v.name.charAt(0)}</div>
                  <div style={{ flex: "1 1 280px", minWidth: 0 }}>
                    <div className="pf-h md" style={{ fontSize: 18 }}>{v.name}</div>
                    <div className="pf-mu">
                      {[v.categories.slice(0, 3).map((c) => tradeName(c, lang)).join(", "), [v.city, v.province].filter(Boolean).join(", "), v.yearsInBusiness ? fmt(t.hire.years, { n: v.yearsInBusiness }) : null].filter(Boolean).join(" - ")}
                    </div>
                  </div>
                  <Link href={`/directory/${v.slug}`} className="pf-btn out sm">{t.hire.view}</Link>
                </article>
              ))}
            </>
          )}

          {kind === "intel" && (
            <>
              <div className="pf-card" style={{ padding: 0, overflowX: "auto" }}>
                <table className="pf-table">
                  <caption>{fmt(t.intel.caption, { country: countryName })} <span>{t.intel.captionNote}</span></caption>
                  <thead><tr><th>{t.intel.company}</th><th>{t.intel.awarded}</th><th>{t.intel.contracts}</th></tr></thead>
                  <tbody>
                    {winners.map((w) => (
                      <tr key={w.slug}>
                        <td><Link href={`/contract-winners/${w.slug}`}>{w.name}</Link></td>
                        <td className="v">{w.totalValue > 0 ? compactDollars(w.totalValue, lang) : "—"}</td>
                        <td>{formatNumber(w.awards.length, lang)}</td>
                      </tr>
                    ))}
                    {winners.length === 0 && <tr><td colSpan={3} className="pf-mu">{t.intel.empty}</td></tr>}
                  </tbody>
                </table>
              </div>
              <div className="pf-navy pf-wrap" style={{ borderRadius: 14, padding: "14px 16px", gap: 12 }}>
                <div style={{ flex: "1 1 280px" }}><strong>{t.intel.followTitle}</strong><div className="pf-mu" style={{ fontSize: 13 }}>{t.intel.followSub}</div></div>
                <Link href="/reports/contract-winners" className="pf-btn mint sm">{t.intel.followCta}</Link>
              </div>
            </>
          )}

          <section className="pf-card pf-stack" style={{ padding: 28, borderRadius: 20, gap: 20, marginTop: 8 }}>
            <div className="pf-wrap" style={{ gap: 24 }}>
              <div className="pf-stack" style={{ flex: "1 1 340px", minWidth: 0, gap: 8 }}>
                <div className="pf-mo">{t.badge.eyebrow}</div>
                <h2 className="pf-h" style={{ fontSize: 30, lineHeight: 1.12, letterSpacing: -1 }}>{t.badge.h2a} <span className="pf-hl">{t.badge.h2b}</span></h2>
                <p className="pf-mu" style={{ margin: 0 }}>{t.badge.lead}</p>
              </div>
              <div className="pf-badge-demo">
                <div className="b">
                  <LogoMark className="h-[30px] w-[30px]" />
                  <span><strong>{t.badge.sampleTitle}</strong><span>{t.badge.sampleSub}</span></span>
                </div>
                <span className="pf-mo" style={{ fontSize: 11, letterSpacing: 0 }}>{t.badge.sampleNote}</span>
              </div>
            </div>
            <div className="pf-steps">
              {([["01", t.badge.s1t, t.badge.s1b], ["02", t.badge.s2t, t.badge.s2b], ["03", t.badge.s3t, t.badge.s3b]] as const).map(([num, title, body]) => (
                <div key={num} className="pf-row" style={{ alignItems: "flex-start" }}>
                  <span className="pf-num">{num}</span>
                  <span><strong className="pf-h md" style={{ fontSize: 15 }}>{title}</strong><br /><span className="pf-mu">{body}</span></span>
                </div>
              ))}
            </div>
            <div className="pf-wrap" style={{ gap: 12 }}>
              <Link href="/badge" className="pf-btn">{t.badge.cta}</Link>
              <Link href="/platform/for-trades" style={{ fontWeight: 700 }}>{t.badge.more}</Link>
            </div>
          </section>
        </div>

        <aside className="pf-rail">
          {session ? (
            <section className="pf-card strong pf-stack" style={{ gap: 10 }}>
              <div className="pf-row" style={{ justifyContent: "space-between", alignItems: "baseline" }}>
                <strong className="pf-h md" style={{ fontSize: 17 }}>{t.rail.start}</strong>
                <strong>{fmt(t.rail.of, { done: doneCount, total: checklist.length })}</strong>
              </div>
              <div className="pf-progress"><i style={{ width: `${Math.round((100 * doneCount) / checklist.length)}%` }} /></div>
              {checklist.map((k) => (
                <Link key={k.label} href={k.href} className={`pf-check${k.done ? " done" : ""}`}>
                  <span className="o" aria-hidden>{k.done ? "✓" : ""}</span>
                  <span>{k.label}</span>
                </Link>
              ))}
            </section>
          ) : (
            <section className="pf-card pf-stack" style={{ gap: 8 }}>
              <Image src={PHOTOS.siteCrew.src} alt={PHOTOS.siteCrew.alt} width={308} height={120} style={{ width: "100%", height: 120, objectFit: "cover", borderRadius: 12 }} />
              <strong className="pf-h md" style={{ fontSize: 17 }}>{t.rail.freeTitle}</strong>
              <span>- {t.rail.free1}</span><span>- {t.rail.free2}</span><span>- {t.rail.free3}</span>
              <a href={join} className="pf-btn sm">{t.rail.join}</a>
            </section>
          )}

          {kind === "hire" && (
            <section className="pf-card pf-stack" style={{ gap: 4 }}>
              <strong className="pf-h md" style={{ fontSize: 17 }}>{t.rail.toolsTitle}</strong>
              <Link href="/vendor-insurance-tracker" className="pf-railink">{t.rail.toolInsurance}</Link>
              <Link href="/contract-renewal-calendar" className="pf-railink">{t.rail.toolRenewal}</Link>
              <Link href="/bid-comparison" className="pf-railink">{t.rail.toolBids}</Link>
              <Link href="/after-hours-vendor-roster" className="pf-railink">{t.rail.toolRoster}</Link>
            </section>
          )}

          {kind === "work" && winners.length > 0 && (
            <section className="pf-card pf-stack" style={{ gap: 10 }}>
              <strong className="pf-h md" style={{ fontSize: 17 }}>{t.rail.winnersTitle}</strong>
              {winners.map((w) => (
                <div key={w.slug} className="pf-row" style={{ justifyContent: "space-between" }}>
                  <span>{w.name}</span>
                  <strong style={{ color: "var(--pf-green)" }}>{w.totalValue > 0 ? compactDollars(w.totalValue, lang) : "—"}</strong>
                </div>
              ))}
              <Link href="/platform/winners" className="pf-railink" style={{ fontWeight: 700 }}>{t.rail.winnersAll}</Link>
            </section>
          )}
        </aside>
      </div>

      {showJourney && (
        <Journey
          t={j}
          initial={prefs}
          start={setup === "tailor" ? "tailor" : "role"}
          home={L(PLATFORM_HOME)}
          trades={tradeOptions}
          topics={INTEL_TOPICS.map((k) => ({ slug: k, label: j.topics[k] }))}
          regions={regionOptions}
          photos={[PHOTOS.roof, PHOTOS.electrical, PHOTOS.retailAerial, PHOTOS.keys]}
        />
      )}
    </>
  );
}
