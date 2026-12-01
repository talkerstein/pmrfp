/**
 * PROPERTY INTEL: which trades a City of Toronto permit points to, and why.
 * Deterministic rules only (no model), so every tag has a reason a person
 * can check. Pure.
 *
 *   explicit  the City's own structured field says so: PERMIT_TYPE
 *             "Plumbing(PS)", "Mechanical(MS)", "Drain and Site Service",
 *             "Demolition Folder (DM)", "Fire/Security Upgrade", or a WORK
 *             value such as "Electromagnetic Locks".
 *   inferred  a phrase in the scope text ("new roof", "underpin", "pool").
 *             It says the work involves the trade. It does NOT say the
 *             trade's package is open, unawarded or hiring.
 *
 * Negation: "no exterior alterations" / "without ..." / "not including ..."
 * cancels a phrase that follows within 40 characters.
 *
 * Slugs are the site's trade taxonomy (src/lib/leads/trades.ts lists).
 */

export interface TradeSignal {
  slug: string;
  basis: "explicit" | "inferred";
  /** The field or phrase that produced it: "PERMIT_TYPE: Plumbing(PS)" or "“underpinning”". */
  reason: string;
}

const BY_PERMIT_TYPE: Record<string, string[]> = {
  "plumbing(ps)": ["plumbing"],
  "mechanical(ms)": ["hvac"],
  "drain and site service": ["plumbing", "concrete-and-asphalt"],
  "demolition folder (dm)": ["demolition"],
  "fire/security upgrade": ["fire-safety"],
  "new houses": ["general-contracting"],
  "new building": ["general-contracting"],
};

const BY_WORK: [RegExp, string[]][] = [
  [/electromagnetic lock/i, ["access-control"]],
  [/sprinkler|standpipe/i, ["fire-safety"]],
  [/fire alarm/i, ["fire-safety"]],
  [/demolition/i, ["demolition"]],
  [/interior alterations/i, ["general-contracting", "drywall"]],
  [/garage repair|parking garage/i, ["concrete-and-asphalt", "waterproofing"]],
  [/balcony/i, ["concrete-and-asphalt"]],
  [/re-?roof|roof/i, ["roofing"]],
  [/underpinning/i, ["concrete-and-asphalt", "waterproofing"]],
  [/elevator/i, ["elevator-services"]],
];

const PHRASES: [RegExp, string][] = [
  [/\bunderpin\w*/i, "concrete-and-asphalt"],
  [/\bwaterproof\w*/i, "waterproofing"],
  [/\b(?:new|replace\w*|re-?)roof\w*|\broof (?:replacement|repair|deck)/i, "roofing"],
  [/\bwindows?\b|\bglazing\b|curtain ?wall/i, "glass-and-windows"],
  // No pool slug in the taxonomy: a pool is NOT tagged as landscaping (wrong-trade claims cost trust).
  [/\blandscap\w*/i, "landscaping"],
  [/\bfenc\w*/i, "fencing"],
  [/\bdeck\b|\bporch\b|\bpergola\b/i, "carpentry"],
  [/\bkitchen\b|\bmillwork\b|\bcabinet\w*/i, "millwork"],
  [/\bbasement\b/i, "general-contracting"],
  [/\bsecond (?:suite|unit)|\bsecondary suite|\blaneway suite|\bgarden suite|\bdwelling unit/i, "general-contracting"],
  [/\bmasonry\b|\bbrick\w*|\bstone\b/i, "masonry"],
  [/\bsolar\b|\bheat pump\b|\bgeothermal\b/i, "energy-efficiency"],
  [/\bev charg\w*|\belectric vehicle\b/i, "ev-charging"],
  [/\belectrical\b/i, "electrical"],
  [/\bhvac\b|\bmechanical\b|\bfurnace\b|\bductwork\b|\brooftop unit/i, "hvac"],
  [/\bplumbing\b|\bwashroom\w*|\bbathroom\w*/i, "plumbing"],
  [/\bsprinkler\w*|\bfire alarm\b/i, "fire-safety"],
  [/\belevator\w*/i, "elevator-services"],
  [/\bdemoli\w*/i, "demolition"],
  [/\bparking garage\b|\bconcrete\b|\bfoundation\w*/i, "concrete-and-asphalt"],
  [/\bdrywall\b|\binterior alteration\w*/i, "drywall"],
  [/\bpaint\w*/i, "painting"],
  [/\bflooring\b|\bfloor finish\w*/i, "flooring"],
];

const NEGATION = /\b(?:no|not|without|excluding|not including|except)\b[^.;]{0,40}$/i;

/** Trade tags for one permit; explicit first, one tag per slug (explicit wins). */
export function tradeSignals(p: { permitType: string | null; work: string | null; description: string | null }): TradeSignal[] {
  const out = new Map<string, TradeSignal>();
  const add = (slug: string, basis: TradeSignal["basis"], reason: string) => {
    const had = out.get(slug);
    if (!had || (had.basis === "inferred" && basis === "explicit")) out.set(slug, { slug, basis, reason });
  };
  const pt = (p.permitType ?? "").trim();
  for (const slug of BY_PERMIT_TYPE[pt.toLowerCase()] ?? []) add(slug, "explicit", `PERMIT_TYPE: ${pt}`);
  const work = (p.work ?? "").trim();
  if (work) for (const [re, slugs] of BY_WORK) if (re.test(work)) for (const slug of slugs) add(slug, "explicit", `WORK: ${work}`);
  // A demolition permit describes what is coming DOWN ("demolish 2 storey brick house"):
  // its materials are not work for those trades, so it gets explicit tags only.
  const isDemolition = /^demolition/i.test(pt) || /^demolition$/i.test(work);
  const text = isDemolition ? "" : (p.description ?? "");
  for (const [re, slug] of PHRASES) {
    const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : `${re.flags}g`);
    for (const hit of text.matchAll(g)) {
      const before = text.slice(Math.max(0, (hit.index ?? 0) - 60), hit.index ?? 0);
      if (NEGATION.test(before)) continue;
      add(slug, "inferred", `“${hit[0].toLowerCase()}”`);
      break;
    }
  }
  return [...out.values()].sort((a, b) => (a.basis === b.basis ? a.slug.localeCompare(b.slug) : a.basis === "explicit" ? -1 : 1));
}
