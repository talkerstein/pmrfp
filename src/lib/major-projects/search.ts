/**
 * Plain-language search for /major-projects (Rishon, Dec 8 2026: "add a better, more
 * elegant, intelligent search engine"). One box reads what it can: a province ("Ontario",
 * "bc", "Québec"), a status ("under construction", "on hold"), a value ("over $100M",
 * "1b+", "under 50 million"). The words left are searched with synonyms (hospital also
 * finds health and medical), accents and plurals ignored, every word required, best
 * match first. Pure: tested in test/unit/major-projects-search.test.ts.
 */
import type { MajorProject } from "./data";
import type { MajorProjectStatus } from "./model";

export type QueryPart = "province" | "status" | "value";

export interface ProjectQuery {
  province: string | null;
  status: MajorProjectStatus | null;
  minValue: number | null;
  maxValue: number | null;
  /** Remaining words, normalized and stemmed. */
  terms: string[];
  /** Where each understood part sits in the original text, to remove it. */
  spans: Partial<Record<QueryPart, [number, number]>>;
}

/** Lowercase, no accents, letters and digits only, "center" spelled "centre". */
export function normalize(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bcenter/g, "centre")
    .trim();
}

/** A small plural strip: "towers" -> "tower", "facilities" -> "facility", "centres" -> "centre". */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us")) return w.slice(0, -1);
  return w;
}

const stemText = (s: string) => normalize(s).split(" ").filter(Boolean).map(stem).join(" ");

/** Words that also mean the searched word. Keys and values are stemmed forms. */
const SYNONYMS: Record<string, string[]> = {
  hospital: ["health", "healthcare", "medical", "clinic", "acute care", "long term care"],
  health: ["hospital", "healthcare", "medical", "clinic"],
  school: ["education", "elementary", "secondary", "high school"],
  university: ["college", "campus", "post secondary"],
  condo: ["condominium", "apartment", "rental", "residential", "housing", "logement", "copropriete", "residentiel", "habitation"],
  apartment: ["condominium", "condo", "rental", "residential"],
  housing: ["residential", "affordable", "apartment", "condominium"],
  transit: ["lrt", "subway", "rail", "metro", "bus", "light rail"],
  subway: ["transit", "metro", "lrt"],
  lrt: ["light rail", "transit"],
  road: ["highway", "interchange", "roadway"],
  highway: ["road", "interchange"],
  water: ["wastewater", "sewer", "water main", "treatment plant"],
  sewer: ["wastewater", "sanitary"],
  power: ["electricity", "generating", "solar", "wind", "hydro", "battery", "transmission"],
  solar: ["photovoltaic", "pv"],
  battery: ["energy storage", "bess"],
  warehouse: ["distribution", "logistic", "fulfillment"],
  plant: ["factory", "manufacturing", "facility"],
  factory: ["plant", "manufacturing"],
  mine: ["mining"],
  pipeline: ["lng", "natural gas"],
  office: ["commercial"],
  mall: ["retail", "shopping"],
  retail: ["mall", "shopping", "store"],
  arena: ["recreation", "sport", "stadium", "community centre"],
  library: ["community centre"],
  airport: ["aviation", "terminal"],
  bridge: ["overpass", "crossing"],
  jail: ["correctional", "detention"],
  police: ["fire station", "emergency service"],
};

/** French and Spanish words for the English ones the data uses (stemmed, no accents). */
const ALIAS: Record<string, string> = {
  hopital: "hospital", sante: "health", salud: "health", ecole: "school", escuela: "school", colegio: "school",
  universite: "university", universidad: "university", logement: "housing", vivienda: "housing",
  donnee: "data", dato: "data", autoroute: "highway", carretera: "highway", pont: "bridge", puente: "bridge",
  eau: "water", agua: "water", usine: "factory", fabrica: "factory", entrepot: "warehouse", almacen: "warehouse",
  mina: "mine", aeroport: "airport", aeropuerto: "airport", bureau: "office", oficina: "office",
  transport: "transit", transporte: "transit", centrale: "power", energie: "power", energia: "power", tour: "tower", torre: "tower", centro: "centre",
};

/** The French and Spanish words that were read as each English word, so their titles still match. */
const ALIAS_FROM: Record<string, string[]> = {};
for (const [from, to] of Object.entries(ALIAS)) (ALIAS_FROM[to] ??= []).push(from);

const STOP = new Set(["project", "the", "a", "an", "and", "of", "in", "on", "at", "to", "for", "with", "near", "new", "all", "de", "la", "le", "du", "des", "et", "en", "commun", "el", "los", "las", "y", "del", "projet", "proyecto"]);

const PROVINCES: [RegExp, string][] = [
  [/\bbritish columbia\b/i, "British Columbia"],
  [/\bnova scotia\b/i, "Nova Scotia"],
  [/\bnew brunswick\b/i, "New Brunswick"],
  [/\bnewfoundland(?: and labrador)?\b/i, "Newfoundland and Labrador"],
  [/\bprince edward island\b/i, "Prince Edward Island"],
  [/\bnorthwest territories\b/i, "Northwest Territories"],
  [/\bcolombie[- ]britannique\b|\bcolumbia brit[aá]nica\b/i, "British Columbia"],
  [/\bnouvelle[- ][eé]cosse\b|\bnueva escocia\b/i, "Nova Scotia"],
  [/\bnouveau[- ]brunswick\b|\bnuevo brunswick\b/i, "New Brunswick"],
  [/\bterre[- ]neuve(?:[- ]et[- ]labrador)?\b/i, "Newfoundland and Labrador"],
  [/(?:^|\s)[iî]le[- ]du[- ]prince[- ][eé]douard\b/i, "Prince Edward Island"],
  [/\bterritoires du nord[- ]ouest\b/i, "Northwest Territories"],
  [/\bontario\b/i, "Ontario"],
  [/\bqu[eé]bec\b/i, "Quebec"],
  [/\balberta\b/i, "Alberta"],
  [/\bsaskatchewan\b/i, "Saskatchewan"],
  [/\bmanitoba\b/i, "Manitoba"],
  [/\byukon\b/i, "Yukon"],
  [/\bnunavut\b/i, "Nunavut"],
  [/\b(?:bc|b\.c\.)(?=\s|$)/i, "British Columbia"],
  [/\bab\b/i, "Alberta"],
  [/\bsk\b/i, "Saskatchewan"],
  [/\bmb\b/i, "Manitoba"],
  [/\bqc\b/i, "Quebec"],
  [/\bns\b/i, "Nova Scotia"],
  [/\bnb\b/i, "New Brunswick"],
  [/\bnl\b/i, "Newfoundland and Labrador"],
  [/\bpei?\b/i, "Prince Edward Island"],
  // "on" is an English word: only the capitals ON stand for Ontario.
  [/\bON\b/, "Ontario"],
];

const STATUSES: [RegExp, MajorProjectStatus][] = [
  [/\b(?:under|in|en) construction\b|\ben construcci[oó]n(?=$|[\s,.;])|\bbeing built\b/i, "under_construction"],
  [/\bon hold\b|\bpaused\b|\ben (?:pause|suspens)\b|\ben espera\b/i, "on_hold"],
  [/\bapproved\b|\bapprouv[ée]e?s?(?=$|[\s,.;])|\baprobad[oa]s?\b/i, "approved"],
  [/\bproposed\b|\bplanned\b|\bpropos[ée]e?s?(?=$|[\s,.;])|\bpropuest[oa]s?\b/i, "proposed"],
  [/\bcompleted?\b|\bfinished\b/i, "completed"],
  [/\bcancell?ed\b/i, "cancelled"],
  [/\b(?:development )?applications?\b/i, "application"],
];

const UNIT: Record<string, number> = {
  k: 1e3, m: 1e6, mm: 1e6, million: 1e6, millions: 1e6, millones: 1e6, "mil millones": 1e9,
  b: 1e9, bn: 1e9, billion: 1e9, billions: 1e9, milliard: 1e9, milliards: 1e9,
};
const VALUE_RE =
  /(?:(?<![\p{L}])(over|above|more than|at least|min(?:imum)?|under|below|less than|max(?:imum)?|plus de|moins de|m[aá]s de|menos de)\s+|([<>])\s*)?\$?\s?(\d+(?:[.,]\d+)?)\s?(mil millones|milliards?|millions?|millones|billions?|million|mm|bn|k|m|b)(?![\p{L}])\s?\$?(\s?\+)?/iu;

function cut(text: string, span: [number, number]): string {
  return `${text.slice(0, span[0])} ${text.slice(span[1])}`;
}

/** Read a search box: the parts it understands, and the words left to search. */
export function parseProjectQuery(raw: string): ProjectQuery {
  const q: ProjectQuery = { province: null, status: null, minValue: null, maxValue: null, terms: [], spans: {} };
  // Blank out each understood part (same length), so later spans keep their positions.
  let rest = (raw ?? "").slice(0, 120);
  const blank = (m: RegExpExecArray, part: QueryPart) => {
    q.spans[part] = [m.index, m.index + m[0].length];
    rest = rest.slice(0, m.index) + " ".repeat(m[0].length) + rest.slice(m.index + m[0].length);
  };

  const v = VALUE_RE.exec(rest);
  if (v) {
    const amount = Number(v[3].replace(",", ".")) * UNIT[v[4].toLowerCase()];
    const word = (v[1] ?? "").toLowerCase();
    const below = v[2] === "<" || /^(under|below|less than|max|moins|menos)/.test(word);
    if (below) q.maxValue = amount;
    else q.minValue = amount;
    blank(v, "value");
  }
  for (const [re, status] of STATUSES) {
    const m = re.exec(rest);
    if (m) {
      q.status = status;
      blank(m, "status");
      break;
    }
  }
  for (const [re, province] of PROVINCES) {
    const m = re.exec(rest);
    if (m) {
      q.province = province;
      blank(m, "province");
      break;
    }
  }
  q.terms = [...new Set(normalize(rest).split(" ").filter((w) => w && !STOP.has(w)).map(stem).map((w) => ALIAS[w] ?? w))];
  return q;
}

/** The query text with one understood part taken out (the "x" on its chip). */
export function withoutPart(raw: string, part: QueryPart): string {
  const span = parseProjectQuery(raw).spans[part];
  return span ? cut(raw, span).replace(/\s+/g, " ").trim() : raw.trim();
}

const FIELDS: [keyof Pick<MajorProject, "name" | "owner" | "city" | "description">, number][] = [
  ["name", 5],
  ["owner", 3],
  ["city", 3],
  ["description", 1],
];

const hasWord = (hay: string, word: string) => ` ${hay}`.includes(` ${word}`);

/** How well one project matches each term (0 = a term has no match: not a hit). */
export function scoreProject(p: MajorProject, terms: readonly string[]): number {
  const hay = FIELDS.map(([f, w]) => [stemText(p[f] ?? ""), w] as const);
  let total = 0;
  for (const term of terms) {
    const alts = [...(SYNONYMS[term] ?? []), ...(ALIAS_FROM[term] ?? [])].map(stemText);
    let best = 0;
    for (const [text, weight] of hay) {
      if (!text) continue;
      if (hasWord(text, term)) best = Math.max(best, weight);
      else if (alts.some((a) => hasWord(text, a))) best = Math.max(best, weight * 0.6);
    }
    if (!best) return 0;
    total += best;
  }
  return total;
}

/**
 * The structured parts filter; the words rank. Rows without words come back in
 * their given order (the caller's sort); with words, best match first, then the
 * bigger project.
 */
export function searchProjects<T extends MajorProject>(rows: readonly T[], q: ProjectQuery): T[] {
  const kept = rows.filter(
    (p) =>
      (!q.province || p.province === q.province) &&
      (!q.status || p.status === q.status) &&
      (q.minValue == null || (p.estValueCad ?? -1) >= q.minValue) &&
      (q.maxValue == null || (p.estValueCad != null && p.estValueCad < q.maxValue)),
  );
  if (!q.terms.length) return kept;
  return kept
    .map((p) => ({ p, s: scoreProject(p, q.terms) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || (b.p.estValueCad ?? -1) - (a.p.estValueCad ?? -1))
    .map((x) => x.p);
}
