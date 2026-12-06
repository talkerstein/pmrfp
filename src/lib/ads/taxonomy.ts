/**
 * Supplier product families and the plain words that show a public
 * opportunity needs them. Versioned: every decision records the version it
 * used, so a change here never silently rewrites past reports.
 *
 * The classifier only ever sees PUBLIC text (title, public summary). It
 * returns the words it matched as evidence, so a reviewer can see why.
 */
export const TAXONOMY_VERSION = "tax-2026-12-02.1";

export interface ProductFamily {
  id: string;
  label: string;
  trades: string[];
  /** Lower-case words or phrases; matched on word boundaries. */
  terms: string[];
}

export const PRODUCT_FAMILIES: ProductFamily[] = [
  { id: "electrical_distribution", label: "Panels, breakers and distribution", trades: ["electrical"], terms: ["panel", "panels", "panelboard", "switchboard", "switchgear", "breaker", "breakers", "transformer", "distribution", "service upgrade", "electrical room"] },
  { id: "wire_cable", label: "Wire, cable and conduit", trades: ["electrical", "security-systems", "building-automation"], terms: ["wire", "wiring", "cable", "cabling", "conduit", "rewire", "rewiring"] },
  { id: "lighting_fixtures", label: "Lighting fixtures and controls", trades: ["electrical", "lighting"], terms: ["lighting", "light fixtures", "led", "retrofit", "luminaire", "luminaires", "exit signs", "emergency lighting"] },
  { id: "ev_equipment", label: "EV chargers", trades: ["electrical", "ev-charging"], terms: ["ev charger", "ev chargers", "ev charging", "charging station", "charging stations", "level 2"] },
  { id: "hvac_equipment", label: "HVAC equipment and parts", trades: ["hvac", "building-automation"], terms: ["hvac", "rooftop unit", "rtu", "boiler", "boilers", "chiller", "furnace", "heat pump", "make-up air", "ventilation", "air handler", "ductwork"] },
  { id: "plumbing_supplies", label: "Plumbing fixtures and pipe", trades: ["plumbing"], terms: ["plumbing", "pipe", "piping", "valve", "valves", "backflow", "water heater", "riser", "drain", "fixtures"] },
  { id: "roofing_materials", label: "Roofing materials", trades: ["roofing", "waterproofing"], terms: ["roof", "roofing", "membrane", "shingles", "flashing", "re-roof", "reroof"] },
  { id: "paint_coatings", label: "Paint and coatings", trades: ["painting", "waterproofing"], terms: ["paint", "painting", "coating", "coatings", "primer", "repaint"] },
  { id: "fire_life_safety", label: "Fire and life safety equipment", trades: ["fire-safety", "electrical"], terms: ["fire alarm", "sprinkler", "sprinklers", "extinguisher", "extinguishers", "smoke detector", "smoke detectors", "fire panel"] },
  { id: "concrete_asphalt", label: "Concrete and asphalt materials", trades: ["concrete-and-asphalt", "parking-lot-maintenance"], terms: ["concrete", "asphalt", "paving", "sealcoat", "curb", "sidewalk"] },
  { id: "glazing", label: "Glass, windows and doors", trades: ["glass-and-windows", "garage-doors"], terms: ["window", "windows", "glazing", "glass", "curtain wall", "door", "doors", "overhead door"] },
  { id: "cleaning_supplies", label: "Janitorial supplies", trades: ["cleaning-janitorial", "property-maintenance"], terms: ["janitorial", "cleaning", "custodial", "floor care"] },
  { id: "landscape_supplies", label: "Landscape and snow supplies", trades: ["landscaping", "snow-removal"], terms: ["landscaping", "planting", "sod", "mulch", "snow", "salt", "de-icing", "ice control"] },
  { id: "security_hardware", label: "Security and access hardware", trades: ["security-systems"], terms: ["cctv", "camera", "cameras", "access control", "intercom", "card reader"] },
];

/** Trades a supplier can buy an ad for: every trade some product family serves. */
export const AD_TRADES: string[] = [...new Set(PRODUCT_FAMILIES.flatMap((f) => f.trades))].sort();

const FAMILY_BY_ID = new Map(PRODUCT_FAMILIES.map((f) => [f.id, f]));

export function productFamily(id: string): ProductFamily | undefined {
  return FAMILY_BY_ID.get(id);
}

export function familiesForTrade(trade: string): ProductFamily[] {
  return PRODUCT_FAMILIES.filter((f) => f.trades.includes(trade));
}

export interface NeedEvidence {
  family: string;
  term: string;
  /** Up to 80 characters of public text around the match. */
  snippet: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PATTERNS = PRODUCT_FAMILIES.map((f) => ({
  family: f.id,
  terms: f.terms.map((t) => ({ term: t, re: new RegExp(`(^|[^a-z0-9])${escape(t)}(?=$|[^a-z0-9])`, "i") })),
}));

/** Product families the public text shows a need for, with the matched words as evidence. */
export function classifyNeeds(text: string | null | undefined): NeedEvidence[] {
  const src = (text ?? "").slice(0, 6000);
  if (!src.trim()) return [];
  const out: NeedEvidence[] = [];
  for (const p of PATTERNS) {
    for (const { term, re } of p.terms) {
      const m = re.exec(src);
      if (!m) continue;
      const at = m.index + m[1].length;
      const from = Math.max(0, at - 30);
      out.push({ family: p.family, term, snippet: src.slice(from, Math.min(src.length, at + term.length + 40)).replace(/\s+/g, " ").trim().slice(0, 80) });
      break;
    }
  }
  return out;
}
