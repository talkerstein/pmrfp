/**
 * Council agendas: the row rule. One agenda item becomes one row only when it
 * is about building or facility work (a roof, a boiler, a capital plan, a
 * tender, a new fire station). Everything else on a council agenda (minutes,
 * appointments, delegations, zoning) is dropped.
 *
 * What a row holds: the city, the meeting (date and committee), the item's
 * subject as the city titled it, a work topic, and a link to the item in the
 * city's own HTML agenda. Never a person's name beyond what the city put in
 * an item title, never the staff report's text, never a PDF.
 *
 * Measured Dec 9, 2026 in a live dry run (24 agendas, 14 cities, 629 items):
 * 7 items kept, about 1 for every 3 or 4 agendas, all of them real. The rule
 * favours precision: it reads the item's title only (descriptions matched
 * nearly everything), a facility word alone (library, pool, arena) is not
 * enough without a work word beside it, and "construction" alone is not
 * enough without an object.
 */
import { htmlText } from "@/lib/tenders/local-html";

export interface RawAgendaItem {
  /** eScribe's item number inside the agenda (the "17" in AgendaItem17). */
  n: string;
  /** The printed counter, e.g. "9.1". */
  label: string | null;
  title: string;
  description: string | null;
}

export interface AgendaMeeting {
  portal: string;
  city: string;
  province: string;
  meeting_id: string;
  meeting_date: string;
  meeting_name: string;
  agenda_url: string;
}

export interface AgendaItem {
  id: string;
  portal: string;
  city: string;
  province: string;
  meeting_id: string;
  meeting_date: string;
  meeting_name: string;
  item_no: string;
  item_label: string | null;
  subject: string;
  topic: string;
  item_url: string;
  as_of: string;
}

export type AgendaSkip = "no-subject" | "not-building-work" | "not-work-business";

/* ------------------------------------------------------------------ parse */

const ITEM_START = /<div\s+class=['"]AgendaItem AgendaItem(\d+)['"]/gi;
const pick = (block: string, re: RegExp) => {
  const m = block.match(re);
  return m ? htmlText(m[1]).replace(/\s+/g, " ").trim() || null : null;
};

/** Every item of one eScribe HTML agenda, in agenda order. Pure. */
export function parseAgenda(html: string): RawAgendaItem[] {
  const starts = [...html.matchAll(ITEM_START)].map((m) => ({ n: m[1], at: m.index ?? 0 }));
  const items: RawAgendaItem[] = [];
  starts.forEach((s, i) => {
    const block = html.slice(s.at, i + 1 < starts.length ? starts[i + 1].at : undefined);
    const title = pick(block, /class=['"]AgendaItemTitle['"][^>]*>([\s\S]*?)<\/div>/i);
    if (!title) return;
    // The description runs from its own div to the item's next row (motions, attachments) or the block's end.
    const d = block.match(/class=['"]AgendaItemDescription[^'"]*['"][^>]*>([\s\S]*?)(?=class=['"]AgendaItem(?:ContentRow|Motions|Attachment)|$)/i);
    // The capture stops inside the next row's opening tag ("<DIV "): drop that half tag before reading the text.
    const description = d ? htmlText(d[1].replace(/<[^>]*$/, "")).replace(/\s+/g, " ").trim().slice(0, 600) || null : null;
    items.push({ n: s.n, label: pick(block, /class=['"]AgendaItemCounter['"][^>]*>([\s\S]*?)<\/div>/i), title, description });
  });
  return items;
}

/* ------------------------------------------------------------------ subject */

/** eScribe boilerplate that says nothing about the item's subject. */
const BOILERPLATE = [
  /\b(?:replacement|revised|updated) attachments?\b[^.]*\.?/gi,
  /\btime specific:[^.]*\.?/gi,
  /\bitems? [\d.]+(?: and [\d.]+)? to be dealt with together\.?/gi,
  /\boutstanding business list item\b/gi,
  /\bconsidered complete and needing to be removed:?/gi,
  /\badded:\s*\w+ \d{1,2}, \d{4}\b/gi,
];
const cleanDescription = (s: string | null) => BOILERPLATE.reduce((t, re) => t.replace(re, " "), s ?? "").replace(/\s+/g, " ").trim();

/** A title that is only a report number ("HSC26064", "PW-26-12"): the subject then lives in the description. */
const CODE_ONLY = /^[A-Z]{0,8}[-\s]?\d[\w./-]*$|^(?=.*\d)[A-Z0-9][A-Z0-9./-]{2,24}$/;
const LEAD_CODE = /^(?:\(\d+(?:\.\d+)*\)\s*|[A-Z]{2,8}[-\s]?\d[\w-]*\s*[-–:]\s+)/;
const TAIL_CODE = /,\s*[A-Z]{2,8}-\d{2,4}-\d+\s*$/;

const firstSentence = (s: string) => {
  const cut = s.match(/^(.{20,220}?[.!?])(?:\s|$)/);
  return (cut ? cut[1] : s.slice(0, 220)).trim();
};

/** The item's subject as the city wrote it, without report numbers. Null when there is nothing readable. */
export function agendaSubject(raw: Pick<RawAgendaItem, "title" | "description">): string | null {
  let title = raw.title.replace(/\s+/g, " ").trim();
  if (CODE_ONLY.test(title)) {
    const d = cleanDescription(raw.description);
    title = d ? firstSentence(d) : "";
  }
  title = title.replace(LEAD_CODE, "").replace(TAIL_CODE, "").trim();
  return title.length >= 4 ? title.slice(0, 300) : null;
}

/* ------------------------------------------------------------------ topic */

/**
 * Business that is never building work, whatever words it carries: appointments, a lease, naming, a hackathon
 * at city hall, a fee waiver for a parking garage, a road consultation, a planning application, a grant program,
 * an audit. Tuned on the Dec 9, 2026 live dry run (629 items, 14 cities).
 */
const NOT_WORK = /\b(appoint(?:ment|ments|ing)?|minutes|membership|memberships|naming|name change|hours of operation|licen[cs]e agreement|lease agreement|sponsorship|announcement|proclamation|delegation|hackathon|recognition|award(?:s)? (?:ceremony|program|winners?)|(?<!condition )audit|consultations?|traffic|waive|waiving|fees|legacy report|achievements|grant programs?|(?:demolition control|site plan|zoning(?: by-?law)?|official plan|minor variance|heritage permit|plan of subdivision) (?:application|amendment)s?)\b/i;

/** A facility needs a work word beside it: "library board appointments" is not work, "library roof replacement" is. */
const FACILITY = /\b(facilit(?:y|ies)|arenas?|pools?|aquatic|librar(?:y|ies)|fire (?:stations?|halls?)|community (?:centres?|centers?)|recreation (?:centres?|centers?|complex)|city hall|town hall|civic (?:centre|center)|operations (?:centres?|centers?)|works yard|depots?|transit (?:garage|facility|facilities)|garages?|shelters?|stadiums?|fieldhouse|long[- ]term care|police (?:station|headquarters)|water treatment plant|wastewater treatment plant)\b/i;
const FACILITY_WORK = /\b(replace(?:ment)?|repairs?|upgrades?|strategy|plan|options|funding|delivery|design|new|addition|relocation|build(?:ing)?|improvements?|moderni[sz]ation|expansion|renewal|redevelopment|retrofit|construction|condition)\b/i;

/** Ordered: the first matching topic names the row. */
const TOPICS: ReadonlyArray<readonly [string, RegExp]> = [
  ["Tenders and contracts", /\b(tenders?|tendering|RFPs?|RFQs?|RFTs?|requests? for (?:proposals?|tenders?|quotations?|qualifications?)|contract awards?|contracts? awarded|award(?:ing)? of (?:the )?contract|single[- ]source|sole[- ]source|construction management)\b/i],
  ["Capital plan", /\b(capital (?:budgets?|plans?|programs?|programmes?|projects?|works|forecasts?|financing|status|financial (?:updates?|reports?|status))|state of good repair|asset management plans?|long[- ]range financial plan|LRFP|(?:facility|building) condition|condition assessments?)\b/i],
  ["Roofing", /\b(roofs?|roofing|re-?roofing)\b/i],
  ["HVAC and mechanical", /\b(hvac|heating|ventilation|air[- ]condition\w*|boilers?|chillers?|heat pumps?|mechanical systems?)\b/i],
  ["Elevators", /\b(elevators?|escalators?|lifts? (?:replacement|moderni[sz]ation))\b/i],
  ["Paving and parking", /\b(paving|asphalt|resurfac\w*|parking (?:garages?|structures?|lots?|decks?))\b/i],
  ["Electrical", /\b(electrical|generators?|lighting retrofits?|led (?:lighting|streetlight\w*)|streetlight\w*)\b/i],
  ["Fire and life safety", /\b(fire alarms?|sprinklers?|life safety)\b/i],
  ["Snow and winter", /\b(snow (?:removal|clearing|plowing|ploughing)|winter maintenance)\b/i],
  ["Cleaning", /\b(janitorial|custodial|cleaning services?)\b/i],
  ["Grounds", /\b(landscap\w*|grounds maintenance)\b/i],
  ["Building envelope", /\b(windows? replacement|masonry|building envelope|cladding|waterproofing|curtain wall)\b/i],
  ["Demolition", /\b(demolition|demolish\w*)\b/i],
  // "Construction" alone is too loose ("Metrolinx construction activities", "road construction standards"): it needs an object.
  ["Construction and renovation", /\b(construction (?:of|contracts?|tenders?|awards?|projects?|phase|costs?|budget|financing|start)|(?:new|building|facility|station|centre|center|library|arena|pool|hall) construction|renovations?|rehabilitation|refurbish\w*|retrofits?|design[- ]build)\b/i],
];

/**
 * The work topic of an item, or null when it is not building or facility work. Read from the subject only:
 * descriptions carry report summaries and boilerplate that matched nearly everything in the live dry run (a
 * "legacy report", every item of one city). When a title is only a report number the subject already comes from
 * the description (agendaSubject).
 */
export function agendaTopic(subject: string): string | null {
  if (NOT_WORK.test(subject)) return null;
  for (const [topic, re] of TOPICS) if (re.test(subject)) return topic;
  if (FACILITY.test(subject) && FACILITY_WORK.test(subject)) return "Facilities";
  return null;
}

/* ------------------------------------------------------------------ rows */

/** Link to the item itself inside the city's agenda (eScribe heads each item with this id). */
export const itemUrl = (agendaUrl: string, n: string) => `${agendaUrl.split("#")[0]}#AgendaItemAgendaItem${n}TitleHeader`;

export function toAgendaItem(meeting: AgendaMeeting, raw: RawAgendaItem, asOf: string): { item: AgendaItem } | { skip: AgendaSkip } {
  const subject = agendaSubject(raw);
  if (!subject) return { skip: "no-subject" };
  if (NOT_WORK.test(subject)) return { skip: "not-work-business" };
  const topic = agendaTopic(subject);
  if (!topic) return { skip: "not-building-work" };
  return {
    item: {
      id: `${meeting.portal}:${meeting.meeting_id}:${raw.n}`,
      portal: meeting.portal,
      city: meeting.city,
      province: meeting.province,
      meeting_id: meeting.meeting_id,
      meeting_date: meeting.meeting_date,
      meeting_name: meeting.meeting_name,
      item_no: raw.n,
      item_label: raw.label,
      subject,
      topic,
      item_url: itemUrl(meeting.agenda_url, raw.n),
      as_of: asOf,
    },
  };
}

export interface AgendaFold {
  read: number;
  items: AgendaItem[];
  skipped: Partial<Record<AgendaSkip, number>>;
}

/** All kept items of one agenda; an item listed twice keeps its first copy. */
export function foldAgenda(meeting: AgendaMeeting, raws: readonly RawAgendaItem[], asOf: string): AgendaFold {
  const out: AgendaFold = { read: raws.length, items: [], skipped: {} };
  const seen = new Set<string>();
  for (const raw of raws) {
    const r = toAgendaItem(meeting, raw, asOf);
    if ("skip" in r) {
      out.skipped[r.skip] = (out.skipped[r.skip] ?? 0) + 1;
      continue;
    }
    if (seen.has(r.item.id)) continue;
    seen.add(r.item.id);
    out.items.push(r.item);
  }
  return out;
}
