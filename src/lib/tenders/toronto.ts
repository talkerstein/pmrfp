/**
 * City of Toronto → PMRFP public-tender feed.
 *
 * Toronto publishes every competitive solicitation as open data ("Toronto
 * Bids Solicitations", refreshed daily, Open Government Licence – Toronto:
 * commercial reuse allowed with attribution). PMRFP's core market is the
 * GTA, and a slice of this is exactly building-trade work: rooftop HVAC
 * replacement, fire-alarm upgrades, standby generators, flooring, roll-up
 * doors, building repairs at city facilities.
 *
 * The dataset has no title field — only a long description that usually
 * opens with procurement boilerplate — so titleFromDescription() strips the
 * boilerplate and keeps the actual work. Civil infrastructure (culverts,
 * bridges, sewer mains, roads) and pure supply orders (salt, chemicals,
 * parts) are dropped: not work a building trade bids on.
 */
import { parseCsv } from "./csv";
import { clean, isPublishableWinner, slugify } from "./shared";
import { titleFromDescription, torontoAwardTrades, torontoTitle, torontoWorkTrades } from "./toronto-trades";
import type { TenderInsert } from "./canadabuys";
import { labelTitle } from "./bad-title";
import { fetchTorontoBidSolicitations, type PublicSolicitation } from "./toronto-bids-api";

export const TORONTO_OPEN_URL =
  "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/f676f46c-de76-4e94-bba7-0a3951aa0603";
export const TORONTO_PORTAL_URL =
  "https://www.toronto.ca/business-economy/doing-business-with-the-city/searching-bidding-on-city-contracts/toronto-bids-portal/";
import { OGL_TORONTO_ATTRIBUTION as TORONTO_ATTRIBUTION } from "./sources";
import { isPublishableSupplier, parseAmount, parseAwardCell } from "@/lib/data/toronto-awards";
export { TORONTO_ATTRIBUTION };
export { isTorontoBuildingAward, stripBoilerplate, titleFromDescription, torontoAwardTrades, torontoLead, torontoTitle } from "./toronto-trades";

export type TorontoRow = Record<string, string>;

const COL = {
  doc: "Document Number",
  type: "RFx (Solicitation) Type",
  issued: "Issue Date",
  deadline: "Submission Deadline",
  category: "High Level Category",
  description: "Solicitation Document Description",
  division: "Division",
} as const;

/** PMRFP trade slugs for this Toronto solicitation (max 3), or [] to skip. */
export function classifyToronto(r: TorontoRow, today: string): string[] {
  const deadline = (r[COL.deadline] ?? "").slice(0, 10);
  if (!deadline || deadline < today) return [];
  return torontoWorkTrades({ category: r[COL.category] ?? "", description: r[COL.description] ?? "" });
}

export function torontoToRfpInsert(r: TorontoRow, today: string): TenderInsert | null {
  const doc = (r[COL.doc] ?? "").trim();
  const description = clean(r[COL.description] ?? "");
  const division = clean(r[COL.division] ?? "") || "City of Toronto";
  const type = clean(r[COL.type] ?? "");
  // No sentence names the work (all boilerplate, pointers or fragments): say what it is
  // and who issued it, rather than drop a building tender or show a cut-off line.
  const title = torontoTitle(r[COL.description] ?? "") ?? (doc && description ? labelTitle(type, doc, division) : null);
  if (!doc || !title) return null;
  const issued = (r[COL.issued] ?? "").slice(0, 10);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

  return {
    title,
    slug: `${slugify(title).slice(0, 70)}-tor-${slugify(doc)}`.replace(/-+/g, "-"),
    summary: description.length > 280 ? `${description.slice(0, 277).trimEnd()}…` : description,
    scope: description.slice(0, 8000),
    requirements: null,
    province: "Ontario",
    deadline: (r[COL.deadline] ?? "").slice(0, 10) || null,
    submission_instructions:
      `This is a public City of Toronto ${type || "solicitation"} issued by ${division} (document #${doc}). ` +
      "Bids are submitted directly to the City — search the document number on the City's bid portal for the " +
      "full solicitation, addenda and any site-meeting dates. PMRFP does not manage this bid.",
    // Named buyer contacts are personal information, which OGL – Toronto
    // excludes. Bidders get the buyer from the City's portal instead.
    contact_name: null,
    contact_email: null,
    contact_phone: null,
    contact_visibility: "public_contact",
    source_type: "public_source",
    // The dataset has no per-solicitation link; the portal is the official
    // place to find it, and ?doc= keeps each tender's source_url unique.
    source_url: `${TORONTO_PORTAL_URL}?doc=${encodeURIComponent(doc)}`,
    source_notes: `City of Toronto ${type} #${doc} · ${division}. ${TORONTO_ATTRIBUTION}`,
    status: "published",
    is_demo: false,
    published_at: !issued || issued >= yesterday ? `${today}T00:00:00Z` : `${issued}T00:00:00Z`,
  };
}

export async function fetchTorontoSolicitations(): Promise<TorontoRow[]> {
  const res = await fetch(TORONTO_OPEN_URL, {
    cache: "no-store",
    headers: { "User-Agent": "PMRFP-TenderFeed/1.0 (+https://pmrfp.com)" },
  });
  if (!res.ok) throw new Error(`Toronto open data fetch failed: HTTP ${res.status}`);
  return parseCsv(await res.text());
}

/* ── Past contracts: "Toronto Bids Awarded Contracts" ────────────────────
 * Same portal licence (OGL – Toronto). Winner always present; the dollar
 * value only on a minority of rows, so most read "value not disclosed".
 * Buyer name/email/phone are personal information under the licence's
 * exemptions and are never imported. */
export const TORONTO_AWARDS_URL =
  "https://ckan0.cf.opendata.inter.prod-toronto.ca/datastore/dump/e211f003-5909-4bea-bd96-d75899d8e612";
export const TORONTO_AWARD_WINDOW_DAYS = 365;

export function torontoAwardCutoff(today: string): string {
  return new Date(Date.parse(`${today}T00:00:00Z`) - TORONTO_AWARD_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
}

const AWD = {
  doc: "Document Number",
  type: "RFx (Solicitation) Type",
  category: "High Level Category",
  supplier: "Successful Supplier",
  award: "Award",
  date: "Award Authority Obtained Date",
  division: "Division",
  description: "Solicitation Document Description",
} as const;

export function classifyTorontoAward(r: TorontoRow, today: string): string[] {
  const date = (r[AWD.date] ?? "").slice(0, 10);
  const cutoff = torontoAwardCutoff(today);
  if (!date || date > today || date < cutoff) return [];
  if (!(r[AWD.supplier] ?? "").trim()) return [];
  // Building work only: the same test the Toronto supplier pages use for Google.
  return torontoAwardTrades({ category: r[AWD.category] ?? "", description: r[AWD.description] ?? "" });
}

export function torontoAwardToRfpInsert(r: TorontoRow, _today?: string): TenderInsert | null {
  const doc = (r[AWD.doc] ?? "").trim();
  const title = titleFromDescription(r[AWD.description] ?? "");
  const supplier = clean(r[AWD.supplier] ?? "");
  const date = (r[AWD.date] ?? "").slice(0, 10);
  if (!doc || !title || !supplier || !date) return null;
  const amount = Number(String(r[AWD.award] ?? "").replace(/[^\d.]/g, "")) || 0;
  const value = amount >= 1000 ? `$${Math.round(amount).toLocaleString("en-CA")} CAD` : null;
  const division = clean(r[AWD.division] ?? "") || "City of Toronto";
  const when = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-CA", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const headline = `Awarded ${when} to ${supplier}${value ? ` — ${value}` : " — value not disclosed"}.`;
  return {
    title,
    slug: `${slugify(title).slice(0, 60)}-tora-${slugify(doc)}`.replace(/-+/g, "-"),
    summary: `${headline} Past public contract from the City of Toronto (${division}).`,
    scope: [headline, clean(r[AWD.description] ?? "").slice(0, 6000)].join("\n\n"),
    requirements: null,
    province: "Ontario",
    deadline: date,
    submission_instructions:
      "This contract has already been awarded — it's listed so trades can see who wins this kind of work. " +
      "It did not go through PMRFP.",
    contact_name: null,
    contact_email: null,
    contact_phone: null,
    contact_visibility: "public_contact",
    source_type: "public_source",
    source_url: `${TORONTO_PORTAL_URL}?doc=${encodeURIComponent(doc)}#award`,
    source_notes: `City of Toronto award · ${r[AWD.type] ?? ""} #${doc} · ${division}. ${TORONTO_ATTRIBUTION}`,
    status: "published",
    is_demo: false,
    published_at: `${date}T00:00:00Z`,
  };
}

/**
 * The City's awards CSV now carries its winners as JSON in the "Award" cell
 * (no "Successful Supplier" column; see parseAwardCell). Give each row the
 * columns the classifier reads. Contracts with one business winner become a
 * listing; split awards and individuals' names are left out, as with the
 * Bids API fallback.
 */
export function withAwardWinners(rows: TorontoRow[]): TorontoRow[] {
  return rows.map((r) => {
    if ((r[AWD.supplier] ?? "").trim()) return r;
    const winners = parseAwardCell(r[AWD.award]) ?? [];
    // Same rule as the Bids API fallback: a board listing has one supplier and
    // one canonical URL, so split awards stay on the supplier pages only.
    const only = winners.length === 1 ? winners[0] : null;
    if (!only || !isPublishableSupplier(only.supplier)) return { ...r, [AWD.award]: "" };
    const value = parseAmount(only.amount) ?? 0;
    return {
      ...r,
      [AWD.supplier]: only.supplier,
      [AWD.award]: value > 0 && value < 1_000_000_000 ? String(value) : "",
      [AWD.date]: (r[AWD.date] ?? "").trim() || only.date || "",
    };
  });
}

export async function fetchTorontoAwards(): Promise<TorontoRow[]> {
  const res = await fetch(TORONTO_AWARDS_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
    headers: { "User-Agent": "PMRFP-TenderFeed/1.0 (+https://pmrfp.com)" },
  }).catch(() => null);
  const csv = res?.ok ? await res.text().catch(() => "") : "";
  // Since late 2026 the CSV carries winners as JSON in its "Award" cell.
  const rows = withAwardWinners(parseCsv(csv));
  if (rows.some(row => row[AWD.supplier]?.trim())) return rows;
  const fromApi = boardAwardsFromTorontoBids(await fetchTorontoBidSolicitations());
  if (!fromApi.length) throw new Error("Toronto awards sources contain no usable supplier records");
  return fromApi;
}

export function boardAwardsFromTorontoBids(records: PublicSolicitation[]): TorontoRow[] {
  const byDocument = new Map<string, TorontoRow | null>();
  for (const record of records) {
    const doc = record.Solicitation_Document_Number?.trim();
    const suppliers = record.Awarded_Suppliers;
    // Board records have one supplier and one canonical URL per document.
    // Supplier profiles can represent split awards, so keep those there.
    if (record.Status !== "Awarded" || !doc || !suppliers?.length) continue;
    if (byDocument.has(doc) || suppliers.length !== 1) {
      byDocument.set(doc, null);
      continue;
    }
    const award = suppliers[0];
    const supplier = award.Successful_Bidder?.trim();
    if (!supplier || !isPublishableWinner(supplier) || /^(mr|mrs|ms|miss|dr)\.?\s/i.test(supplier)) continue;
    const date = [award.Date_Awarded, award.AwardedDate, record.Date_Awarded]
      .find(value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value));
    if (!date) continue;
    const amount = String(award.Award_Amount ?? "").trim().match(/^\$?\s*([\d,]+(?:\.\d{2})?)(?:\s+CAD)?$/i)?.[1];
    const value = amount ? Number(amount.replace(/,/g, "")) : 0;
    byDocument.set(doc, {
      [AWD.doc]: doc,
      [AWD.type]: record.Solicitation_Document_Type ?? "",
      [AWD.category]: (record.High_Level_Category ?? "").replace(/&/g, "and").replace(/\s+/g, " ").trim(),
      [AWD.supplier]: supplier,
      [AWD.award]: value > 0 && value < 1_000_000_000 ? String(value) : "",
      [AWD.date]: date.slice(0, 10),
      [AWD.division]: record.Client_Division?.[0] ?? "",
      [AWD.description]: record.Solicitation_Document_Description || record.Posting_Title || "",
    });
  }
  return [...byDocument.values()].filter((row): row is TorontoRow => row !== null);
}
