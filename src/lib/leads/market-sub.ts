/**
 * The line under "Your market this month": which trades and which area the
 * numbers cover. It names at most three trades and says how many more there
 * are, and it names one place only when the company serves one province.
 * Pure (test/unit/lead-market-labels.test.tsx).
 */
import type leadsMessages from "@/i18n/messages/leads";
import type { Locale } from "@/i18n/config";
import { fmt, formatNumber, plural } from "@/i18n/format";
import { regionName, tradeName } from "@/i18n/terms";
import type { CountryCode } from "@/lib/visitor-geo";
import type { LeadArea, MarketCounts, MarketScope } from "./match";

type T = (typeof leadsMessages)["en"];

export const HEADING_TRADES = 3;

export function marketTradesLabel(t: T, lang: Locale, tradeNames: readonly string[]): string {
  const shown = tradeNames.slice(0, HEADING_TRADES).map((n) => tradeName(n, lang)).join(", ");
  const more = tradeNames.length - HEADING_TRADES;
  return more > 0 ? plural(more, t.market.tradesMore, { trades: shown, n: formatNumber(more, lang) }) : shown;
}

export function marketAreaLabel(t: T, lang: Locale, country: CountryCode, scope: MarketScope): string | null {
  if (scope.place) return regionName(scope.place, lang);
  if (scope.provinces > 1) {
    return plural(scope.provinces, country === "US" ? t.market.areaStates : t.market.areaProvinces, { n: formatNumber(scope.provinces, lang) });
  }
  return null;
}

export function marketSubLine(t: T, lang: Locale, country: CountryCode, tradeNames: readonly string[], scope: MarketScope): string {
  const trades = marketTradesLabel(t, lang, tradeNames);
  const area = marketAreaLabel(t, lang, country, scope);
  return area ? fmt(t.market.sub, { trades, area }) : fmt(t.market.subNoArea, { trades });
}

/**
 * The count tiles under the heading, without the empty ones: a new account
 * should not read "Sub-trade packages 0". Projects and permits are Canada only.
 */
export function marketTiles(t: T, counts: MarketCounts, country: CountryCode): { label: string; n: number; hint: string; href?: string }[] {
  const c = t.market.counts;
  return [
    { label: c.bids, n: counts.openBids, hint: c.bidsHint, href: "/dashboard/rfps" },
    { label: c.projects, n: country === "CA" ? counts.projects : 0, hint: c.projectsHint },
    { label: c.winners, n: counts.winners, hint: c.winnersHint },
    { label: c.packages, n: counts.packages, hint: c.packagesHint },
  ].filter((x) => x.n > 0);
}

const lc = (s: string | null | undefined) => (s ?? "").trim().toLowerCase();

/**
 * The place chip on a lead. "Your city" and "Your province" only where the
 * company is based; a place it merely picked as a service area says so.
 * Without `home` (older callers) the labels are unchanged.
 */
export function leadAreaLabel(
  t: T,
  lead: { area: LeadArea; city: string | null; province: string | null },
  home?: { city?: string | null; province?: string | null },
): string {
  if (!home) return t.areas[lead.area];
  const based = lead.area === "city"
    ? lc(home.city) !== "" && lc(home.city) === lc(lead.city)
    : lc(home.province) !== "" && lc(home.province) === lc(lead.province);
  return based ? t.areas[lead.area] : t.served[lead.area];
}
