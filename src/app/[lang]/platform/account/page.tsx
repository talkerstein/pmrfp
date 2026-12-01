import type { Metadata } from "next";
import Link from "@/i18n/link";
import { Money, PriceLine } from "@/components/v3-pages/price";
import { TrackedLink } from "@/components/platform/tracked-link";
import { getSession } from "@/lib/access/access";
import { checkoutPath } from "@/lib/billing/checkout-flow";
import { roleKind } from "@/lib/platform/nav";
import { FREE_PROJECT_LIMIT } from "@/lib/projects/limits";
import { PRICING } from "@/lib/site";
import type { UserRole } from "@/types/db";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale, localizePath } from "@/i18n/config";
import { fmt } from "@/i18n/format";

/**
 * Canvas board "Account - multiple roles". An account has one main role today,
 * so the role cards show which one it is; adding extra roles is not built.
 * Editing, billing and passwords stay on the live dashboard pages.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformPeople.account.metaTitle };
}

const ROLE_ORDER = ["trade", "property_manager", "supplier", "real_estate_agent", "public_buyer", "talent", "visitor"] as const;
type ShownRole = (typeof ROLE_ORDER)[number];
const shownRole = (r: UserRole): ShownRole => ((ROLE_ORDER as readonly string[]).includes(r) ? (r as ShownRole) : "visitor");

export default async function PlatformAccountPage({ params }: { params: Promise<object> }) {
  const lang = await setLangFrom(params);
  const t = getT("platformPeople").account;
  const session = await getSession().catch(() => null);
  if (!session) {
    return (
      <div className="pf-card pf-stack" style={{ padding: 32, borderRadius: 20, gap: 12, maxWidth: 640 }}>
        <h1 className="pf-h lg">{t.guestTitle}</h1>
        <a href={localizePath(`/platform/sign-in?next=${encodeURIComponent("/platform/account")}`, lang)} className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.signIn}</a>
      </div>
    );
  }
  const role = shownRole(session.profile.primary_role);
  const org = session.organization;
  const sells = roleKind(session.profile.primary_role) === "work";
  const pro = session.hasTradeAccess;
  const trial = pro && !session.paid;
  const upgrade = checkoutPath("pro", "annual");
  const billing = "/dashboard/billing";

  return (
    <div className="pf-stack" style={{ gap: 24, maxWidth: 1100 }}>
      <h1 className="pf-h" style={{ fontSize: 40, letterSpacing: -1.4 }}>{t.h1a} <span className="pf-hl" style={{ borderRadius: 12, padding: "0 10px" }}>{t.h1b}</span></h1>

      {sells && !pro && (
        <section className="pf-navy pf-wrap" style={{ padding: "16px 20px", gap: 16 }}>
          <div style={{ flex: "1 1 320px" }}>
            <div className="pf-mo">{t.freeTag}</div>
            <strong className="pf-h md">{t.upgradeLine}</strong>
          </div>
          <div style={{ textAlign: "right" }}>
            <span className="pf-h" style={{ fontSize: 22, color: "var(--pf-mint)" }}><Money cad={PRICING.proAnnual} lang={lang} /></span>{" "}
            <span className="pf-mu"><PriceLine tpl={t.perYear} cad={{}} lang={lang} w="6em" /></span>
          </div>
          <TrackedLink href={upgrade} event="upgrade_clicked" props={{ from: "platform_account" }} className="pf-btn mint">{t.upgrade}</TrackedLink>
        </section>
      )}

      <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 14 }}>
        <strong className="pf-h md">{t.rolesTitle}</strong>
        <span className="pf-mu">{t.rolesSub}</span>
        <div className="pf-roles">
          {ROLE_ORDER.filter((r) => r !== "visitor" || role === "visitor").map((r) => (
            <div key={r} className="pf-role" aria-current={r === role ? "true" : undefined} style={r === role ? { borderColor: "var(--pf-card)", background: "var(--pf-mint-soft)", cursor: "default" } : { cursor: "default" }}>
              <span className="pf-grow" style={{ display: "flex", flexDirection: "column" }}><strong>{t.roles[r].label}</strong><span>{t.roles[r].unlocks}</span></span>
              {r === role && <span className="pf-tag navy" style={{ fontSize: 11, alignSelf: "center" }}>{t.main}</span>}
            </div>
          ))}
        </div>
        <div className="pf-tip" style={{ color: "var(--pf-green-ink)", fontSize: 15 }}><strong>{t.feedNow}</strong> {fmt(t.feedFirst, { role: t.roles[role].label })}</div>
      </section>

      <div className="pf-steps" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))", gap: 24, alignItems: "start" }}>
        <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 10 }}>
          <strong className="pf-h md">{t.business}</strong>
          <div><strong>{t.company}</strong><br /><span className="pf-mu">{org?.name ?? t.noCompany}</span></div>
          <div><strong>{t.website}</strong><br /><span className="pf-mu">{org?.website ?? t.notSet}</span></div>
          <div><strong>{t.location}</strong><br /><span className="pf-mu">{[org?.city, org?.province].filter(Boolean).join(", ") || t.notSet}</span></div>
          <Link href={sells ? "/dashboard/company" : "/account/list-business"} className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.editBusiness}</Link>
        </section>

        <div className="pf-stack" style={{ gap: 24 }}>
          {sells && (
            <section className="pf-navy pf-stack" style={{ padding: 24, gap: 8 }}>
              <div className="pf-mo">{t.planTag}</div>
              <strong className="pf-h" style={{ fontSize: 26 }}>{trial ? t.planTrial : pro ? t.planPro : t.planFree}</strong>
              <span className="pf-mu">{pro ? t.planProBody : fmt(t.planFreeBody, { free: FREE_PROJECT_LIMIT })}</span>
              {pro && !trial ? (
                <Link href={billing} className="pf-btn mint" style={{ alignSelf: "flex-start" }}>{t.manage}</Link>
              ) : (
                <TrackedLink href={upgrade} event="upgrade_clicked" props={{ from: "platform_account_plan" }} className="pf-btn mint" style={{ alignSelf: "flex-start" }}>{t.upgrade}</TrackedLink>
              )}
              <Link href="/platform/trade-pro" className="pf-onnavy" style={{ fontWeight: 700 }}>{t.compare}</Link>
            </section>
          )}

          <section className="pf-mint pf-stack" style={{ padding: 24, gap: 8 }}>
            <div className="pf-mo" style={{ color: "var(--pf-card)" }}>{t.adTag}</div>
            <strong className="pf-h" style={{ fontSize: 22, color: "var(--pf-card)" }}>{t.adTitle}</strong>
            <span>{t.adBody}</span>
            <Link href="/platform/advertise" className="pf-btn" style={{ alignSelf: "flex-start" }}>{t.adCta}</Link>
          </section>

          <section className="pf-card pf-stack" style={{ padding: 24, borderRadius: 20, gap: 0 }}>
            <strong className="pf-h md" style={{ paddingBottom: 6 }}>{t.privacy}</strong>
            {sells && <Link href={billing} className="pf-railink" style={{ minHeight: 44, fontWeight: 700 }}>{t.linkBilling}</Link>}
            <Link href="/forgot-password" className="pf-railink" style={{ minHeight: 44, fontWeight: 700 }}>{t.linkPassword}</Link>
            {sells && <Link href="/dashboard/settings" className="pf-railink" style={{ minHeight: 44, fontWeight: 700 }}>{t.linkAlerts}</Link>}
            <Link href="/privacy" className="pf-railink" style={{ minHeight: 44, fontWeight: 700 }}>{t.linkPrivacy}</Link>
            <Link href="/contact" className="pf-railink" style={{ minHeight: 44, fontWeight: 700, color: "var(--pf-red)" }}>{t.linkClose}</Link>
          </section>
        </div>
      </div>
    </div>
  );
}
