/**
 * Where each tender feed covers, which scheduled job reads it, and on what
 * terms. Labels, portals and credits stay in lib/tenders/sources; this adds
 * only what was not written down in one place.
 *
 * Pure data, safe to import from any server page. test/unit/source-registry
 * fails when a source in lib/tenders/sources has no entry here.
 */
import { PERISCOPE_SITES } from "@/lib/tenders/periscope-sites";

/** Why PMRFP may show it. */
export type Approval =
  /** An open-data licence (or public domain) that allows reuse with credit. */
  | "open-licence"
  /** The buyer's own public notice page; no rule against reuse found, credited and linked back. */
  | "public-notice"
  /** The buyer said yes in writing. */
  | "permission"
  /** Not allowed, or no answer yet: never fetched. */
  | "none";

export interface TenderFeed {
  /** The importer's feed key: PublicTenderSource.key and feed_health.feed. */
  key: string;
  country: "CA" | "US";
  /** The one province or state it covers; null = the whole country. */
  province: string | null;
  /** Cron route under /api/cron/. */
  job: string;
  approval: Approval;
  /**
   * on      read on schedule
   * upload  the schedule reads it only when a server setting allows; otherwise an admin uploads the file
   * off     never read
   */
  state: "on" | "upload" | "off";
  note?: string;
}

const CANADABUYS_NOTE =
  "The publisher's robots.txt bars bots. Owner's decision of Dec 7, 2026: one daily download of the open-tender file (CANADABUYS_DIRECT_FETCH=open). Past contracts and the closed archive come from admin uploads.";

const feed = (
  key: string, country: "CA" | "US", province: string | null, job: string, approval: Approval,
  state: TenderFeed["state"] = "on", note?: string,
): TenderFeed => ({ key, country, province, job, approval, state, ...(note ? { note } : {}) });

export const TENDER_FEEDS: readonly TenderFeed[] = [
  // Canada
  feed("canadabuys", "CA", null, "public-tenders", "open-licence", "upload", CANADABUYS_NOTE),
  feed("awards", "CA", null, "public-tenders", "open-licence", "upload", CANADABUYS_NOTE),
  feed("canadabuys-closed", "CA", null, "closed-tenders", "open-licence", "upload", CANADABUYS_NOTE),
  feed("toronto", "CA", "Ontario", "public-tenders", "open-licence"),
  feed("toronto-awards", "CA", "Ontario", "public-tenders", "open-licence"),
  feed("seao", "CA", "Quebec", "public-tenders", "open-licence"),
  feed("ns-awards", "CA", "Nova Scotia", "public-tenders", "open-licence"),
  feed("yukon", "CA", "Yukon", "public-tenders", "open-licence"),
  feed("yukon-closed", "CA", "Yukon", "closed-tenders", "open-licence"),
  feed("ontario-northland", "CA", "Ontario", "canada-local-tenders", "public-notice"),
  feed("guelph-eramosa", "CA", "Ontario", "canada-local-tenders", "public-notice"),
  feed("saanich", "CA", "British Columbia", "canada-local-tenders", "public-notice"),
  feed("fvrd", "CA", "British Columbia", "canada-local-tenders", "public-notice"),
  feed("portage-la-prairie", "CA", "Manitoba", "canada-local-tenders", "public-notice"),
  feed("sasktenders", "CA", "Saskatchewan", "canada-local-tenders", "none", "off", "Permission asked Oct 9, 2026; no answer."),
  feed("nanaimo", "CA", "British Columbia", "canada-local-tenders", "permission", "off",
    "The City said yes (Nov 5, 2026), but its list sits on a platform whose terms bar reuse."),
  feed("muskoka", "CA", "Ontario", "canada-local-tenders", "permission", "off",
    "The District said yes (Nov 5, 2026), but its list sits on a platform whose terms bar reuse."),
  // United States
  feed("sam", "US", null, "us-tenders", "open-licence"),
  feed("nyc", "US", "New York", "us-tenders", "open-licence"),
  feed("scbo", "US", "South Carolina", "sc-tenders", "public-notice"),
  feed("florida-vbs", "US", "Florida", "us-state-tenders", "public-notice"),
  feed("la-county", "US", "California", "us-state-tenders", "public-notice"),
  feed("delaware", "US", "Delaware", "us-state-tenders", "public-notice"),
  feed("wa-webs", "US", "Washington", "us-state-tenders", "public-notice"),
  feed("wa-omwbe", "US", "Washington", "us-state-tenders", "public-notice"),
  feed("nc-evp", "US", "North Carolina", "us-local-tenders", "public-notice"),
  feed("la-city", "US", "California", "us-local-tenders", "open-licence"),
  feed("austin-afo", "US", "Texas", "us-local-tenders", "public-notice"),
  feed("unc-system", "US", "North Carolina", "unc-system-tenders", "public-notice"),
  ...PERISCOPE_SITES.map((site) =>
    site.enabled
      ? feed(site.key, "US", site.state, "periscope-tenders", "permission")
      : feed(site.key, "US", site.state, "periscope-tenders", "none", "off", "No written permission yet.")),
];

const BY_KEY = new Map(TENDER_FEEDS.map((f) => [f.key, f]));

export const tenderFeed = (key: string): TenderFeed | undefined => BY_KEY.get(key);

/**
 * The feeds PMRFP reads that can carry work in a place: the country-wide ones,
 * then the province's or state's own. `province` null = a country page (only
 * the country-wide feeds). Feeds that are switched off are left out, so a page
 * never claims to read them.
 */
export function feedsCovering(country: "CA" | "US", province: string | null): TenderFeed[] {
  return TENDER_FEEDS.filter((f) =>
    f.state !== "off" && f.country === country && (f.province === null || (province !== null && f.province === province)));
}
