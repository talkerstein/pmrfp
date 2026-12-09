/** Region codes for inventory keys. Canada and the U.S. are kept apart (team rule). */
import { US_STATES } from "@/lib/geo";

export type AdCountry = "CA" | "US";

export const CA_REGION_CODES: Record<string, string> = {
  AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador",
  NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island",
  QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

const CA_BY_NAME = new Map(Object.entries(CA_REGION_CODES).map(([code, name]) => [fold(name), code]));
CA_BY_NAME.set("quebec", "QC");
CA_BY_NAME.set("pei", "PE");
CA_BY_NAME.set("newfoundland", "NL");
const US_BY_NAME = new Map(Object.entries(US_STATES).map(([code, name]) => [fold(name), code]));

/** "Ontario" / "ON" / "Québec" → "ON"/"QC"; null when the name is not a region of that country. */
export function regionCode(country: AdCountry, name: string | null | undefined): string | null {
  const raw = (name ?? "").trim();
  if (!raw) return null;
  const upper = raw.toUpperCase();
  if (country === "CA") return CA_REGION_CODES[upper] ? upper : CA_BY_NAME.get(fold(raw)) ?? null;
  return US_STATES[upper] ? upper : US_BY_NAME.get(fold(raw)) ?? null;
}

export function regionName(country: AdCountry, code: string): string {
  if (code === "*") return country === "CA" ? "All of Canada" : "All of the United States";
  return (country === "CA" ? CA_REGION_CODES[code] : US_STATES[code]) ?? code;
}

export function regionCodes(country: AdCountry): string[] {
  return Object.keys(country === "CA" ? CA_REGION_CODES : US_STATES).sort();
}

/** City names compared loosely: "Saint-Jérôme" = "saint jerome". */
export function citySlug(name: string | null | undefined): string | null {
  const s = fold(name ?? "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return s || null;
}
