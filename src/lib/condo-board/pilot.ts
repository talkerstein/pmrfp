/**
 * Condo board pilot: the walkthrough request (P0 in the brief). Pure, so
 * the form, the API route and the tests share one list of choices.
 *
 * What is collected: role, municipality, trade, decision window, a reply
 * email, the next step they want, and a separate, optional "yes" to
 * marketing emails. No name, no files, no prices.
 */

import { z } from "zod";

export const PILOT_ROLES = [
  { value: "board_director", label: "Condo board director" },
  { value: "self_managed_board", label: "Director of a self-managed board" },
  { value: "property_manager", label: "Property manager for the building" },
  { value: "owner_resident", label: "Owner or resident" },
  { value: "other", label: "Something else" },
] as const;

/** The GTA: Toronto plus the Durham, York, Peel and Halton municipalities. */
export const GTA_MUNICIPALITIES = [
  "Toronto",
  "Mississauga",
  "Brampton",
  "Caledon",
  "Vaughan",
  "Markham",
  "Richmond Hill",
  "Aurora",
  "Newmarket",
  "King",
  "Whitchurch-Stouffville",
  "East Gwillimbury",
  "Georgina",
  "Oakville",
  "Burlington",
  "Milton",
  "Halton Hills",
  "Pickering",
  "Ajax",
  "Whitby",
  "Oshawa",
  "Clarington",
  "Uxbridge",
  "Scugog",
  "Brock",
] as const;
export const OUTSIDE_GTA = "Outside the GTA";

export const PILOT_TRADES = [
  { value: "cleaning", label: "Common-area cleaning" },
  { value: "security", label: "Security or concierge" },
  { value: "landscaping_snow", label: "Landscaping or snow removal" },
  { value: "hvac", label: "HVAC or mechanical" },
  { value: "other", label: "Another contract" },
] as const;

export const PILOT_WINDOWS = [
  { value: "30", label: "Within 30 days" },
  { value: "60", label: "Within 60 days" },
  { value: "90", label: "Within 90 days" },
  { value: "later", label: "Later than 90 days" },
  { value: "unsure", label: "Not sure yet" },
] as const;

export const PILOT_NEXT = [
  { value: "walkthrough", label: "A 15-minute walkthrough with PMRFP" },
  { value: "check", label: "Check our current quote myself" },
  { value: "compare", label: "Compare quotes we already have" },
  { value: "need", label: "Get quotes from other vendors" },
] as const;

const values = <T extends readonly { value: string }[]>(list: T) => list.map((x) => x.value) as [T[number]["value"], ...T[number]["value"][]];

export const pilotRequestSchema = z.object({
  role: z.enum(values(PILOT_ROLES)),
  municipality: z.enum([...GTA_MUNICIPALITIES, OUTSIDE_GTA] as [string, ...string[]]),
  trade: z.enum(values(PILOT_TRADES)),
  window: z.enum(values(PILOT_WINDOWS)),
  next: z.enum(values(PILOT_NEXT)),
  email: z.string().trim().max(200).email("Enter a valid email"),
  marketing: z.boolean().default(false),
  // Honeypot: must stay empty.
  company_website: z.string().max(0).optional(),
});

export type PilotRequest = z.infer<typeof pilotRequestSchema>;

const labelOf = (list: readonly { value: string; label: string }[], v: string) => list.find((x) => x.value === v)?.label ?? v;

/**
 * Does the request look like the pilot's target: a director or the
 * building's manager, in the GTA, a cleaning contract, deciding within 90
 * days? A hint for ops only: board_qualified is recorded after ops confirms
 * the person and the building.
 */
export function fitsPilot(r: Pick<PilotRequest, "role" | "municipality" | "trade" | "window">): boolean {
  return (
    (r.role === "board_director" || r.role === "self_managed_board" || r.role === "property_manager") &&
    (GTA_MUNICIPALITIES as readonly string[]).includes(r.municipality) &&
    r.trade === "cleaning" &&
    (r.window === "30" || r.window === "60" || r.window === "90")
  );
}

export interface PilotSource {
  source?: string;
  medium?: string;
  campaign?: string;
  content?: string;
  landing?: string;
  referrer?: string;
}

/** The admin inbox line: the choices in words, the pilot fit, and where they came from. */
export function pilotMessage(r: PilotRequest, src: PilotSource = {}): string {
  const source = [
    src.source && `source ${src.source}`,
    src.medium && `medium ${src.medium}`,
    src.campaign && `campaign ${src.campaign}`,
    src.content && `creative ${src.content}`,
    src.landing && `landed on ${src.landing}`,
    src.referrer && `from ${src.referrer}`,
  ].filter(Boolean);
  return [
    "[Condo board pilot] Walkthrough request",
    `Role: ${labelOf(PILOT_ROLES, r.role)}`,
    `Municipality: ${r.municipality}`,
    `Contract: ${labelOf(PILOT_TRADES, r.trade)}`,
    `Decision: ${labelOf(PILOT_WINDOWS, r.window)}`,
    `Next step they picked: ${labelOf(PILOT_NEXT, r.next)}`,
    `Marketing emails: ${r.marketing ? "yes" : "no"}`,
    `Fits the pilot: ${fitsPilot(r) ? "yes" : "no"} (ops confirms the person, their authority and the building before a live request)`,
    `Pilot source: ${source.length ? source.join(", ") : "direct"}`,
  ].join("\n");
}

/** How the inbox row is named (no name is collected). */
export function pilotRequesterName(r: Pick<PilotRequest, "role">): string {
  return `${labelOf(PILOT_ROLES, r.role)} (condo pilot)`;
}
