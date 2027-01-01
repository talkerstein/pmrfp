/**
 * The "only got one quote?" record (/resources/only-one-quote): who the board
 * asked, what each company said, and why it went ahead. Pure text and counts;
 * nothing here is saved or sent. It only repeats what the board typed: a blank
 * stays a visible blank, never a guess.
 */

export const ANSWERS = [
  { v: "quoted", t: "Gave a quote" },
  { v: "declined", t: "Said no" },
  { v: "replied", t: "Replied, no price yet" },
  { v: "no_reply", t: "No reply" },
] as const;
export type Answer = (typeof ANSWERS)[number]["v"];

export const REASONS = [
  { v: "urgent", t: "Waiting risks safety, security or more damage" },
  { v: "diagnosed", t: "This contractor already found the fault or knows the equipment" },
  { v: "few", t: "Few companies can do this work" },
  { v: "no_others", t: "We asked other companies and got no other quote" },
  { v: "small", t: "The job is small enough that more quotes would not pay off" },
] as const;
export type Reason = (typeof REASONS)[number]["v"];

export const CHECKS = [
  { v: "rules", t: "We checked our bylaws, any purchasing policy and our management agreement, and nothing requires more quotes for this job" },
  { v: "scope", t: "The work, parts and timeline are in writing" },
  { v: "price", t: "The price says what is included, what is extra, and how tax is handled" },
  { v: "warranty", t: "The warranty on parts and labour is in writing" },
  { v: "permits", t: "We know if a permit is needed, who gets it and who pays" },
  { v: "insurance", t: "We have a current certificate of insurance" },
  { v: "clearance", t: "We looked up the workers' compensation clearance ourselves" },
] as const;
export type Check = (typeof CHECKS)[number]["v"];

export type Asked = { id: number; company: string; date: string; answer: Answer | ""; note: string };

export type OneQuoteRecord = {
  building: string;
  job: string;
  asked: Asked[];
  reasons: Reason[];
  reasonNote: string;
  checks: Check[];
};

export const MAX_ASKED = 12;
export const BLANK = "[not filled in]";

export const blankAsked = (id: number): Asked => ({ id, company: "", date: "", answer: "", note: "" });

/** Rows the board has put something in. */
export function usedRows(asked: Asked[]): Asked[] {
  return asked.filter((a) => a.company.trim() || a.date || a.answer || a.note.trim());
}

const answerWord = (a: Asked) => ANSWERS.find((x) => x.v === a.answer)?.t ?? "Answer not recorded";

const companies = (n: number) => `${n} ${n === 1 ? "company" : "companies"}`;

/** "We asked 3 companies: 1 gave a quote, 1 said no, 1 did not reply." */
export function askedSummary(asked: Asked[]): string {
  const rows = usedRows(asked);
  if (!rows.length) return "No companies listed yet.";
  const n = (v: Asked["answer"]) => rows.filter((r) => r.answer === v).length;
  const parts = [
    [n("quoted"), "gave a quote"],
    [n("declined"), "said no"],
    [n("replied"), "replied with no price yet"],
    [n("no_reply"), "did not reply"],
    [n(""), "with no answer recorded"],
  ]
    .filter(([c]) => c)
    .map(([c, t]) => `${c} ${t}`);
  return `We asked ${companies(rows.length)}: ${parts.join(", ")}.`;
}

export const quoteCount = (asked: Asked[]) => usedRows(asked).filter((a) => a.answer === "quoted").length;

/** With a second quote in hand, the record is no longer about having only one. */
export const reasonHeading = (asked: Asked[]) => (quoteCount(asked) > 1 ? "Notes on the decision" : "Why the board is considering one quote");

/** What is still missing, or does not add up, before this goes in the minutes. */
export function gaps(r: OneQuoteRecord): string[] {
  const rows = usedRows(r.asked);
  const quoted = rows.filter((a) => a.answer === "quoted");
  const out: string[] = [];
  if (!r.job.trim()) out.push("Say what the job is.");
  if (!rows.length) out.push("List the companies you asked, including the one that quoted.");
  else {
    if (rows.some((a) => !a.company.trim())) out.push("Name every company on the list.");
    if (rows.some((a) => !a.date)) out.push("Add the date you asked each company.");
    if (rows.some((a) => !a.answer)) out.push("Add an answer for every company.");
    if (!quoted.length) out.push("Mark which company gave the quote.");
  }
  if (quoted.some((a) => !a.note.trim())) out.push("Add the price quoted.");
  if (quoted.length > 1) {
    if (r.reasons.includes("no_others")) out.push("You ticked that no other company quoted, but more than one is marked as \"Gave a quote\".");
    return out;
  }
  if (!r.reasons.length && !r.reasonNote.trim()) out.push("Give the reason for going ahead with one quote.");
  if (r.reasons.includes("no_others") && !rows.some((a) => a.answer && a.answer !== "quoted"))
    out.push("You ticked that other companies did not quote, but none of them is on the list.");
  if (!r.checks.includes("rules")) out.push("Check your bylaws, any purchasing policy and your management agreement for a minimum number of quotes.");
  return out;
}

export function rowLine(a: Asked): string {
  const bits = [a.company.trim() || BLANK, `asked ${a.date || BLANK}`, answerWord(a), a.note.trim()];
  return bits.filter(Boolean).join(" | ");
}

/** Plain text for the minutes or an email to the board. */
export function recordText(r: OneQuoteRecord): string {
  const rows = usedRows(r.asked);
  const reasons = REASONS.filter((x) => r.reasons.includes(x.v)).map((x) => `- ${x.t}`);
  if (r.reasonNote.trim()) reasons.push(`- ${r.reasonNote.trim()}`);
  return [
    "Record of quotes requested",
    `Building: ${r.building.trim() || BLANK}`,
    `Job: ${r.job.trim() || BLANK}`,
    "",
    askedSummary(r.asked),
    ...rows.map((a) => `- ${rowLine(a)}`),
    "",
    `${reasonHeading(r.asked)}:`,
    ...(reasons.length ? reasons : [`- ${BLANK}`]),
    "",
    "Checked before deciding:",
    ...CHECKS.map((c) => `- [${r.checks.includes(c.v) ? "x" : " "}] ${c.t}`),
    "",
    "Decision, date and vote: ____________________",
  ].join("\n");
}
