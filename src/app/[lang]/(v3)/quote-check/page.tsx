import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HomeQuoteTools } from "@/components/home-quotes/home-quote-tools";
import { getSession, isAdminRole } from "@/lib/access/access";
import { showHomeQuotes } from "@/lib/home-quotes/config";
import { localizePath } from "@/i18n/config";
import { getLang, setLangFrom } from "@/i18n/server";

/**
 * Homeowner quote check (docs/home-quotes/README.md): compare bathroom or
 * interior painting quotes, or write a request to send out. A test page:
 * on unless PMRFP_HOME_QUOTES is set to "off" (then a 404 for visitors;
 * admins can open it), English only, out of search, and not linked from
 * any menu.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Compare renovation quotes: what's included and what's missing",
  description: "Check a bathroom or interior painting quote, compare two or more side by side, and get the exact questions to send each contractor. Free, no account.",
  robots: { index: false, follow: false },
};

export default async function QuoteCheckPage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const session = await getSession().catch(() => null);
  if (!showHomeQuotes({ isAdmin: !!session && isAdminRole(session.profile.primary_role), lang })) notFound();

  return (
    <section aria-label="Renovation quote check" className="bg-[#FAFAFD]">
      <div className="mx-auto max-w-[1200px] px-4 pb-14 pt-8 sm:px-8">
        <HomeQuoteTools directoryHref={localizePath("/directory", lang)} />
      </div>
    </section>
  );
}
