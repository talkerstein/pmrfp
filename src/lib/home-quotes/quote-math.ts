/**
 * Homeowner quote check: the math for one-time renovation quotes
 * (bathroom refresh, interior painting). Pure and client-safe, so the page
 * and the tests use the same numbers. A sibling of lib/condo-board, which
 * handles recurring contracts; the rules are the same in spirit:
 *
 *   - Tax is never guessed: a quote is "before tax", "includes tax" or
 *     "not stated", and only quotes on the same known basis are compared.
 *   - The quoted price is never changed. "As quoted" and "with your figures"
 *     are two separate numbers.
 *   - An allowance is already inside the contractor's price. It is never
 *     added a second time.
 *   - A scenario total only appears once every item the quotes disagree on
 *     is either in the price or has a figure from the homeowner. It is
 *     always conditional on those figures.
 *   - No winner is named while the quotes cover different work.
 *   - An item the homeowner didn't answer stays "unclear".
 * Amounts are CAD.
 */

import { parseAmount } from "@/lib/vendor-certs/rules";
import { normalizeCompany } from "@/lib/bid-compare/rules";

export const MAX_QUOTES = 6;

export type JobKey = "bathroom" | "painting";
export type TaxBasis = "before_tax" | "includes_tax" | "unknown";
/** What a quote says about one item. */
export type ItemState = "included" | "allowance" | "owner" | "excluded" | "unclear";
export const ITEM_STATES: readonly ItemState[] = ["included", "allowance", "owner", "excluded", "unclear"];

export interface JobItem {
  key: string;
  label: string;
}

export interface Job {
  key: JobKey;
  /** "bathroom renovation": reads after "my" and "a". */
  name: string;
  title: string;
  items: readonly JobItem[];
}

export const JOBS: Record<JobKey, Job> = {
  bathroom: {
    key: "bathroom",
    name: "bathroom renovation",
    title: "Bathroom",
    items: [
      { key: "demolition", label: "Demolition and disposal" },
      { key: "plumbing", label: "Plumbing (rough-in and hook-up)" },
      { key: "electrical", label: "Electrical and exhaust fan" },
      { key: "waterproofing", label: "Waterproofing in wet areas" },
      { key: "tileSupply", label: "Tile supply" },
      { key: "tileInstall", label: "Tile installation" },
      { key: "fixtures", label: "Vanity, toilet and fixtures supply" },
      { key: "glass", label: "Shower glass" },
      { key: "finishing", label: "Painting and finishing" },
      { key: "permits", label: "Permits, if needed" },
    ],
  },
  painting: {
    key: "painting",
    name: "interior painting job",
    title: "Interior painting",
    items: [
      { key: "walls", label: "Walls" },
      { key: "ceilings", label: "Ceilings" },
      { key: "trim", label: "Trim, doors and baseboards" },
      { key: "repairs", label: "Surface repairs (patching and sanding)" },
      { key: "primer", label: "Primer where needed" },
      { key: "twoCoats", label: "Two finish coats" },
      { key: "paintSupply", label: "Paint supply" },
      { key: "protection", label: "Moving furniture and protecting floors" },
      { key: "cleanup", label: "Cleanup and disposal" },
    ],
  },
};

export const JOB_KEYS: readonly JobKey[] = ["bathroom", "painting"];

export function itemLabel(job: Job, key: string): string {
  return job.items.find((i) => i.key === key)?.label ?? key;
}

/** One item as typed. `amount` means: the allowance's size, or what an excluded / owner-supplied item would cost. */
export interface ItemInput {
  state: ItemState;
  amount: string;
}

/** What the homeowner typed for one quote. Text fields stay raw until read. */
export interface HomeQuoteInput {
  id: string;
  /** "Quote A" or a contractor's name; optional, never sent anywhere. */
  label: string;
  price: string;
  taxBasis: TaxBasis;
  /** Working days to finish. */
  days: string;
  warrantyMonths: string;
  deposit: string;
  items: Partial<Record<string, Partial<ItemInput>>>;
}

export function blankHomeQuote(id: string): HomeQuoteInput {
  return { id, label: "", price: "", taxBasis: "unknown", days: "", warrantyMonths: "", deposit: "", items: {} };
}

export type HomeQuoteError =
  | "price_invalid"
  | "price_negative"
  | "price_zero"
  | "deposit_invalid"
  | "days_invalid"
  | "warranty_invalid"
  | "item_amount_invalid";

export interface ItemReading {
  state: ItemState;
  /** Null when nothing valid was typed, and always null for "included" and "unclear". */
  amount: number | null;
}

export interface HomeQuoteReading {
  id: string;
  label: string;
  errors: HomeQuoteError[];
  /** Item keys whose amount could not be read. */
  badAmountKeys: string[];
  /** As quoted. Never adjusted. */
  price: number | null;
  taxBasis: TaxBasis;
  days: number | null;
  warrantyMonths: number | null;
  deposit: number | null;
  items: Record<string, ItemReading>;
  /** Items not plainly inside the price (owner-supplied, excluded or unclear), in job order. */
  gaps: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type Parsed = { value: number | null; error: "invalid" | "negative" | null };

/** "2,400.50", "$2400", "2.4k" → a number; "-5" → negative; junk → invalid; "" → nothing. */
function amount(raw: string | undefined): Parsed {
  const s = (raw ?? "").trim();
  if (!s) return { value: null, error: null };
  if (/^[-−(]/.test(s)) return { value: null, error: "negative" };
  const n = parseAmount(s);
  return n === null ? { value: null, error: "invalid" } : { value: n, error: null };
}

function whole(raw: string, max: number): { value: number | null; ok: boolean } {
  const s = raw.trim();
  if (!s) return { value: null, ok: true };
  if (!/^\d{1,3}$/.test(s)) return { value: null, ok: false };
  const n = Number(s);
  return n >= 1 && n <= max ? { value: n, ok: true } : { value: null, ok: false };
}

const TAKES_AMOUNT: readonly ItemState[] = ["allowance", "owner", "excluded"];

/** One quote, checked: errors, the price as quoted, and what is not plainly inside it. */
export function readHomeQuote(job: Job, input: HomeQuoteInput): HomeQuoteReading {
  const errors: HomeQuoteError[] = [];
  const p = amount(input.price);
  if (p.error === "negative") errors.push("price_negative");
  else if (p.error === "invalid") errors.push("price_invalid");
  else if (p.value === 0) errors.push("price_zero");
  const price = p.error || p.value === 0 ? null : p.value;

  const dep = amount(input.deposit);
  if (dep.error) errors.push("deposit_invalid");
  const days = whole(input.days, 365);
  if (!days.ok) errors.push("days_invalid");
  const warranty = whole(input.warrantyMonths, 240);
  if (!warranty.ok) errors.push("warranty_invalid");

  const badAmountKeys: string[] = [];
  const items: Record<string, ItemReading> = {};
  for (const it of job.items) {
    const raw = input.items[it.key];
    const state = raw?.state && ITEM_STATES.includes(raw.state) ? raw.state : "unclear";
    let value: number | null = null;
    if (TAKES_AMOUNT.includes(state)) {
      const a = amount(raw?.amount);
      if (a.error) badAmountKeys.push(it.key);
      else value = a.value;
    }
    items[it.key] = { state, amount: value };
  }
  if (badAmountKeys.length) errors.push("item_amount_invalid");

  return {
    id: input.id,
    label: input.label.trim().slice(0, 80),
    errors,
    badAmountKeys,
    price,
    taxBasis: input.taxBasis === "before_tax" || input.taxBasis === "includes_tax" ? input.taxBasis : "unknown",
    days: days.value,
    warrantyMonths: warranty.value,
    deposit: dep.error ? null : dep.value,
    items,
    gaps: job.items.map((i) => i.key).filter((k) => items[k].state !== "included" && items[k].state !== "allowance"),
  };
}

/** Inside the contractor's price: nothing to add for it. */
function inPrice(s: ItemState): boolean {
  return s === "included" || s === "allowance";
}

export type NotComparable = "fewer_than_two" | "tax_unknown" | "tax_differs";

export interface HomeComparison {
  job: Job;
  quotes: HomeQuoteReading[];
  /** The quotes the comparison used: a price and no errors. */
  usableIds: string[];
  /** Two or more usable quotes, all on the same known tax basis. */
  comparable: boolean;
  notComparableReasons: NotComparable[];
  basis: Exclude<TaxBasis, "unknown"> | null;
  /** As quoted: each comparable quote's price above the lowest one (the lowest itself left out). */
  statedDifferences: { id: string; aboveLowest: number }[];
  /** Items where the usable quotes don't say the same thing. */
  itemDiffs: { key: string; values: Record<string, ItemState> }[];
  /** Comparable and saying the same about every item. */
  likeForLike: boolean;
  /** Per quote: disagreed items that are unclear, or left out with no figure yet. Empty lists are left out. */
  open: { id: string; keys: string[] }[];
  /**
   * Only when comparable, the quotes disagree, and nothing is open: each
   * quote's price plus the homeowner's figures for the disagreed items it
   * leaves out. Allowances are already in the price and add nothing.
   */
  scenario: { totals: { id: string; total: number; added: number }[]; differences: { id: string; aboveLowest: number }[] } | null;
  /** Only when like-for-like and one quote is lowest outright. Never a recommendation. */
  lowestId: string | null;
  /** Quotes whose contractor name repeats an earlier one (often two revisions of one quote). */
  duplicateIds: string[];
}

function aboveLowest(rows: { id: string; n: number }[]): { id: string; aboveLowest: number }[] {
  const low = Math.min(...rows.map((r) => r.n));
  const first = rows.find((r) => r.n === low)!;
  return rows.filter((r) => r !== first).map((r) => ({ id: r.id, aboveLowest: round2(r.n - low) }));
}

/** Two to six quotes for the same job, side by side. */
export function compareHomeQuotes(job: Job, inputs: readonly HomeQuoteInput[]): HomeComparison {
  if (inputs.length > MAX_QUOTES) throw new Error(`At most ${MAX_QUOTES} quotes`);
  const quotes = inputs.map((q) => readHomeQuote(job, q));
  const usable = quotes.filter((r) => r.errors.length === 0 && r.price != null);

  const reasons: NotComparable[] = [];
  if (usable.length < 2) reasons.push("fewer_than_two");
  if (usable.some((r) => r.taxBasis === "unknown")) reasons.push("tax_unknown");
  const bases = new Set(usable.map((r) => r.taxBasis).filter((b) => b !== "unknown"));
  if (bases.size > 1) reasons.push("tax_differs");
  const comparable = reasons.length === 0;

  const itemDiffs: HomeComparison["itemDiffs"] = [];
  if (usable.length >= 2) {
    for (const it of job.items) {
      if (new Set(usable.map((r) => r.items[it.key].state)).size > 1) {
        itemDiffs.push({ key: it.key, values: Object.fromEntries(usable.map((r) => [r.id, r.items[it.key].state])) });
      }
    }
  }

  const open: HomeComparison["open"] = [];
  for (const r of usable) {
    const keys = itemDiffs.map((d) => d.key).filter((k) => !inPrice(r.items[k].state) && (r.items[k].state === "unclear" || r.items[k].amount == null));
    if (keys.length) open.push({ id: r.id, keys });
  }

  const statedDifferences = comparable ? aboveLowest(usable.map((r) => ({ id: r.id, n: r.price as number }))) : [];
  const likeForLike = comparable && itemDiffs.length === 0;

  let scenario: HomeComparison["scenario"] = null;
  if (comparable && itemDiffs.length > 0 && open.length === 0) {
    const totals = usable.map((r) => {
      const added = round2(itemDiffs.reduce((sum, d) => sum + (inPrice(r.items[d.key].state) ? 0 : (r.items[d.key].amount as number)), 0));
      return { id: r.id, total: round2((r.price as number) + added), added };
    });
    scenario = { totals, differences: aboveLowest(totals.map((t) => ({ id: t.id, n: t.total }))) };
  }

  let lowestId: string | null = null;
  if (likeForLike) {
    const low = Math.min(...usable.map((r) => r.price as number));
    const lows = usable.filter((r) => r.price === low);
    if (lows.length === 1) lowestId = lows[0].id;
  }

  const seen = new Set<string>();
  const duplicateIds: string[] = [];
  for (const r of quotes) {
    const name = normalizeCompany(r.label);
    if (!name) continue;
    if (seen.has(name)) duplicateIds.push(r.id);
    seen.add(name);
  }

  return {
    job,
    quotes,
    usableIds: usable.map((r) => r.id),
    comparable,
    notComparableReasons: reasons,
    basis: comparable ? ([...bases][0] as Exclude<TaxBasis, "unknown">) : null,
    statedDifferences,
    itemDiffs,
    likeForLike,
    open,
    scenario,
    lowestId,
    duplicateIds,
  };
}

function cad(n: number): string {
  const cents = n % 1 !== 0;
  return n.toLocaleString("en-CA", { style: "currency", currency: "CAD", minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
}

/**
 * Questions for one contractor, from that contractor's own quote only:
 * never another contractor's name, price or scope.
 */
export function contractorQuestions(job: Job, r: HomeQuoteReading): string[] {
  const out: string[] = [];
  for (const it of job.items) {
    const { state, amount: a } = r.items[it.key];
    if (state === "unclear") out.push(`${it.label}: is it included in your price? If not, what would it cost?`);
    else if (state === "excluded" && a == null) out.push(`${it.label}: your quote leaves it out. What would it cost to add?`);
    else if (state === "owner") out.push(`${it.label}: you've asked me to supply it. What exactly do I need to buy (quantity and specification), and by when?`);
    else if (state === "allowance")
      out.push(`${it.label}: ${a != null ? `the allowance is ${cad(a)}` : "there is an allowance, but I don't see the amount"}. What does it cover, and what happens if the real cost is higher or lower?`);
  }
  if (r.taxBasis === "unknown") out.push("Does your price include HST, or is HST added on top? Please show it separately.");
  if (r.days == null) out.push("When can you start, and how many working days will it take?");
  if (r.warrantyMonths == null) out.push("What warranty do you give on labour, and what does it exclude?");
  if (r.deposit == null) out.push("What deposit do you need, and when are the other payments due?");
  out.push("Is the price fixed? What could change it once work starts?");
  return out;
}

/** The note to one contractor, ready to paste into the homeowner's own email or text. */
export function contractorMessage(job: Job, r: HomeQuoteReading): string {
  return ["Hello,", "", `Thank you for the quote for my ${job.name}. Before I decide, could you confirm in writing:`, "", ...contractorQuestions(job, r).map((q) => `- ${q}`), "", "Thank you."].join("\n");
}

export type Need = "include" | "optional" | "owner";

/**
 * A one-page request the homeowner can send to any contractor. It carries
 * the work and who supplies what: never a price, a name or an address.
 */
export function jobBrief(job: Job, needs: Partial<Record<string, Need>>, opts: { area?: string; timing?: string; notes?: string } = {}): string {
  const include: string[] = [];
  const optional: string[] = [];
  const owner: string[] = [];
  for (const it of job.items) {
    const n = needs[it.key] ?? "include";
    (n === "optional" ? optional : n === "owner" ? owner : include).push(it.label);
  }
  const area = opts.area?.trim();
  const timing = opts.timing?.trim();
  const notes = opts.notes?.trim();
  return [
    `Request for a quote: ${job.name}${area ? ` in ${area}` : ""}.`,
    ...(timing ? [`Timing: ${timing}.`] : []),
    ...(notes ? ["", notes] : []),
    "",
    "Include in your price:",
    ...include.map((x) => `- ${x}`),
    ...(optional.length ? ["", "Price separately, as options:", ...optional.map((x) => `- ${x}`)] : []),
    ...(owner.length ? ["", "I will supply these myself. Tell me what to buy and by when:", ...owner.map((x) => `- ${x}`)] : []),
    "",
    "In your quote, please show: the price before HST and the HST separately, any allowances and their amounts, what is excluded, the start date and number of working days, the deposit and payment schedule, and the warranty on labour.",
    "Please include proof of liability insurance and WSIB clearance.",
  ].join("\n");
}

/**
 * The worked example on the page: a made-up bathroom, two quotes. As quoted
 * the gap is $4,400. `EXAMPLE_AFTER_REPLY` is the same pair once Quote A has
 * answered (disposal included, glass $1,400 extra) and the homeowner prices
 * the tile they would buy at the same $2,000 as B's allowance: $1,000 apart.
 */
const ALL_INCLUDED = (job: Job): Record<string, ItemInput> => Object.fromEntries(job.items.map((i) => [i.key, { state: "included" as const, amount: "" }]));

export const EXAMPLE_QUOTES: readonly HomeQuoteInput[] = [
  {
    id: "q1",
    label: "Quote A",
    price: "12,400",
    taxBasis: "before_tax",
    days: "10",
    warrantyMonths: "12",
    deposit: "",
    items: { ...ALL_INCLUDED(JOBS.bathroom), demolition: { state: "unclear", amount: "" }, tileSupply: { state: "owner", amount: "" }, glass: { state: "excluded", amount: "" } },
  },
  {
    id: "q2",
    label: "Quote B",
    price: "16,800",
    taxBasis: "before_tax",
    days: "",
    warrantyMonths: "24",
    deposit: "",
    items: { ...ALL_INCLUDED(JOBS.bathroom), tileSupply: { state: "allowance", amount: "2,000" } },
  },
];

export const EXAMPLE_AFTER_REPLY: readonly HomeQuoteInput[] = [
  {
    ...EXAMPLE_QUOTES[0],
    items: { ...EXAMPLE_QUOTES[0].items, demolition: { state: "included", amount: "" }, tileSupply: { state: "owner", amount: "2,000" }, glass: { state: "excluded", amount: "1,400" } },
  },
  EXAMPLE_QUOTES[1],
];
