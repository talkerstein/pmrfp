import type { Metadata } from "next";
import Link from "@/i18n/link";
import { getSession, isDemoMode } from "@/lib/access/access";
import { loadContracts, type ContractRow } from "@/lib/contracts/server";
import { contractStatus, isoDay, type ContractStatus } from "@/lib/contracts/rules";
import { listD1Contracts } from "@/lib/d1/pm-tools";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { getCategories } from "@/lib/data/taxonomy";
import { roleKind } from "@/lib/platform/nav";
import { createClient } from "@/lib/supabase/server";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt, formatDate, plural } from "@/i18n/format";
import { tradeName } from "@/i18n/terms";

/**
 * Canvas board "Properties and Building Passport". PMRFP has no property
 * records, photos or maintenance reminders yet, so a "building" here is a
 * building named on the property manager's own service contracts (the
 * Contract Renewal Calendar), read the same way that page reads them. What is
 * due comes from each contract's real dates. Nothing here is sample data.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformBets.properties.metaTitle };
}

const PATH = "/platform/properties";
const DUE: ReadonlySet<ContractStatus> = new Set(["expired", "ending", "window"]);
const MARK: Record<ContractStatus, string> = { expired: " bad", ending: " warn", window: " warn", active: "", no_dates: " idle" };
const TAG: Record<ContractStatus, string> = { expired: "red", ending: "amber", window: "amber", active: "green", no_dates: "line" };
const key = (r: ContractRow) => (r.building_name ?? "").trim();

async function contractsFor(session: NonNullable<Awaited<ReturnType<typeof getSession>>>): Promise<ContractRow[]> {
  if (isDemoMode() || !session.organization) return [];
  try {
    const loaded = isVpsLiveCustomerAuth() ? await listD1Contracts(session) : await loadContracts(await createClient(), session.organization.id);
    return loaded.ready ? (loaded.rows as ContractRow[]) : [];
  } catch {
    return [];
  }
}

export default async function PlatformPropertiesPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ b?: string }> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformBets").properties;
  const session = await getSession().catch(() => null);
  const free = (
    <div className="pf-mint pf-stack" style={{ borderRadius: 24, padding: 22, gap: 8 }}>
      <h2 className="pf-h" style={{ fontSize: 20, color: "inherit" }}>{t.freeT}</h2>
      <span>{t.freeB}</span>
      <Link href="/platform/for-property-managers" style={{ fontWeight: 700, color: "var(--pf-card)" }}>{t.how}</Link>
    </div>
  );

  if (!session || roleKind(session.profile.primary_role) !== "hire") {
    return (
      <div className="pf-stack" style={{ gap: 16, maxWidth: 720 }}>
        <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.signInT}</h1>
        <p className="pf-mu" style={{ margin: 0, fontSize: 17 }}>{t.signInB}</p>
        {!session && <Link href="/platform/sign-in" className="pf-btn" style={{ alignSelf: "flex-start", minHeight: 48 }}>{t.signIn}</Link>}
        {free}
      </div>
    );
  }

  const [rows, categories, sp] = await Promise.all([contractsFor(session), getCategories().catch(() => []), searchParams]);
  if (rows.length === 0) {
    return (
      <div className="pf-stack" style={{ gap: 16, maxWidth: 720 }}>
        <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
        <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.emptyT}</h1>
        <p className="pf-mu" style={{ margin: 0, fontSize: 17 }}>{t.emptyB}</p>
        <div className="pf-wrap" style={{ gap: 10 }}>
          <Link href="/pm-dashboard/contracts" className="pf-btn" style={{ minHeight: 48 }}>{t.addContract}</Link>
          <Link href="/platform/post-job" className="pf-btn mint" style={{ minHeight: 48 }}>{t.post}</Link>
        </div>
        {free}
      </div>
    );
  }

  const today = isoDay(new Date());
  const names = new Map(categories.map((c) => [c.slug, tradeName(c.name, lang)]));
  const buildings = [...new Set(rows.map(key))].sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  const picked = sp.b !== undefined && buildings.includes(sp.b) ? sp.b : null;
  const shown = (picked === null ? rows : rows.filter((r) => key(r) === picked)).map((r) => ({ r, s: contractStatus(r, today) }));
  const order: ContractStatus[] = ["expired", "ending", "window", "active", "no_dates"];
  shown.sort((a, b) => order.indexOf(a.s.status) - order.indexOf(b.s.status) || (a.s.days ?? 1e9) - (b.s.days ?? 1e9));
  const vendors = [...new Map(shown.filter((x) => x.r.vendor_name).map((x) => [x.r.vendor_name as string, x.r])).values()];
  const address = picked === null ? null : rows.find((r) => key(r) === picked && r.building_address)?.building_address ?? null;
  const label = (b: string) => b || t.noBuilding;
  const statusText = (s: { status: ContractStatus; end: string | null; days: number | null }) =>
    s.status === "active" && s.end
      ? fmt(t.status.active, { date: formatDate(`${s.end}T12:00:00Z`, lang) })
      : fmt(t.status[s.status], { days: Math.abs(s.days ?? 0) });

  return (
    <div className="pf-wrap" style={{ gap: 24, alignItems: "flex-start" }}>
      <aside className="pf-stack" style={{ flex: "1 1 260px", maxWidth: 320, gap: 10 }}>
        <span className="pf-tag amber" style={{ alignSelf: "flex-start" }}>{t.tag}</span>
        <Link href={PATH} className={`pf-prow${picked === null ? " hot" : ""}`} aria-current={picked === null ? "true" : undefined}>
          <span className="pf-grow"><strong className="pf-h" style={{ fontSize: 17 }}>{t.all}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{plural(rows.length, t.contracts)}</span></span>
        </Link>
        {buildings.map((b) => (
          <Link key={b || "-"} href={`${PATH}?b=${encodeURIComponent(b)}`} className={`pf-prow${picked === b ? " hot" : ""}`} aria-current={picked === b ? "true" : undefined}>
            <span className="pf-grow"><strong className="pf-h" style={{ fontSize: 17 }}>{label(b)}</strong><br /><span className="pf-mu" style={{ fontSize: 14 }}>{plural(rows.filter((r) => key(r) === b).length, t.contracts)}</span></span>
          </Link>
        ))}
        <Link href="/pm-dashboard/contracts" className="pf-btn out" style={{ minHeight: 48 }}>{t.manage}</Link>
        <Link href="/platform/post-job" className="pf-btn mint" style={{ minHeight: 48 }}>{t.post}</Link>
      </aside>

      <div className="pf-stack" style={{ flex: "999 1 560px", gap: 20 }}>
        <section className="pf-navy pf-wrap" style={{ borderRadius: 24, padding: 26, gap: 24, alignItems: "center" }}>
          <div className="pf-stack" style={{ flex: "1 1 320px", gap: 8 }}>
            <div className="pf-mo">{t.eyebrow}</div>
            <h1 className="pf-h" style={{ fontSize: 40, lineHeight: 1.02, letterSpacing: -1.4 }}>{picked === null ? t.all : label(picked)}</h1>
            <span className="pf-mu">{[address, t.lead].filter(Boolean).join(" - ")}</span>
          </div>
          <div className="pf-row" style={{ gap: 12 }}>
            {[
              { n: shown.filter((x) => DUE.has(x.s.status)).length, l: t.count.due, mint: true },
              { n: shown.length, l: t.count.contracts },
              { n: vendors.length, l: t.count.vendors },
            ].map((c) => (
              <div key={c.l} style={{ padding: "14px 18px", borderRadius: 18, textAlign: "center", background: c.mint ? "var(--pf-mint)" : "var(--pf-card)", color: c.mint ? "var(--pf-card)" : "#fff", border: c.mint ? undefined : "1px solid #5D60A6" }}>
                <div style={{ fontFamily: "var(--pf-fp)", fontWeight: 700, fontSize: 32, lineHeight: 1.1 }}>{c.n}</div>
                <strong style={{ fontSize: 13 }}>{c.l}</strong>
              </div>
            ))}
          </div>
        </section>

        <section className="pf-card" style={{ padding: 24, borderRadius: 24 }}>
          <h2 className="pf-h" style={{ fontSize: 24, marginBottom: 8 }}>{t.nextTitle}</h2>
          {shown.slice(0, 12).map(({ r, s }) => {
            const due = DUE.has(s.status);
            const service = r.service_detail || (r.trade_slug ? names.get(r.trade_slug) ?? r.trade_slug.replace(/-/g, " ") : "—");
            return (
              <div key={r.id} className="pf-lrow">
                <span className={`pf-mark${MARK[s.status]}`} aria-hidden>{due ? "!" : s.status === "no_dates" ? "~" : "✓"}</span>
                <span className="pf-grow">
                  <strong className="pf-h" style={{ fontSize: 17 }}>{service}</strong>
                  <br />
                  <span className="pf-mu" style={{ fontSize: 14 }}>{[picked === null ? label(key(r)) : null, r.vendor_name ?? t.noVendor].filter(Boolean).join(" - ")}</span>
                </span>
                <span className={`pf-tag ${TAG[s.status]}`}>{statusText(s)}</span>
                {due ? (
                  <Link href={`/pm-dashboard/rfps/new?contract=${r.id}`} className="pf-btn">{t.toJob}</Link>
                ) : (
                  <Link href="/pm-dashboard/contracts" className="pf-btn out">{t.openContract}</Link>
                )}
              </div>
            );
          })}
        </section>

        <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(300px, 100%), 1fr))", gap: 16 }}>
          <section className="pf-card pf-stack" style={{ padding: 22, borderRadius: 24, gap: 10 }}>
            <h2 className="pf-h" style={{ fontSize: 20 }}>{t.vendorsTitle}</h2>
            {vendors.length === 0 && <span className="pf-mu">{t.vendorsNone}</span>}
            {vendors.slice(0, 8).map((v) => (
              <span key={v.vendor_name}><strong>{v.vendor_name}</strong>{v.trade_slug ? <span className="pf-mu"> - {names.get(v.trade_slug) ?? v.trade_slug.replace(/-/g, " ")}</span> : null}</span>
            ))}
            <Link href="/pm-dashboard/vendor-insurance" style={{ fontWeight: 700 }}>{t.insurance}</Link>
            <Link href="/platform/invite" style={{ fontWeight: 700 }}>{t.invite}</Link>
          </section>
          {free}
        </div>
        <span className="pf-mu" style={{ fontSize: 13 }}>{t.notYet}</span>
      </div>
    </div>
  );
}
