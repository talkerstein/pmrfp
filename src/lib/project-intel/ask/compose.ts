/**
 * Step 5 of Ask: turn the research into an answer with five parts — direct
 * answer, what it means for this user, evidence, uncertainty, next action.
 * Every organization named is recorded in `mentions` with the evidence that
 * names it, so the verifier can check identity. Verdicts are categories,
 * never probabilities.
 */
import type { Dossier } from "../dossier";
import { recordKey, sentenceKey, changeKey } from "../dossier";
import type { AwardWinner } from "../normalize/toronto";
import { BASIS_LABEL } from "../analysis";
import { longDate, tradeName, valueLine } from "../insights";
import { supplierKey } from "@/lib/data/toronto-awards";
import type { AskContext } from "./context";
import { UNANSWERABLE, type Intent } from "./interpret";
import type { SiteRecordsResult } from "./tools";
import { cad } from "../util";

export type Verdict = "pursue" | "pursue_as_sub" | "watch" | "skip";

export interface AnswerBody {
  direct: string;
  implication: string;
  evidence: { key: string; note: string }[];
  calculations: { label: string; inputs: string; result: string }[];
  uncertainty: string[];
  next: string;
  verdict: Verdict | null;
  mentions: { name: string; evidence: string }[];
  limitations: string[];
  /** True when the public record could not support an answer to this question (not charged). */
  insufficient: boolean;
  /** Live lookups used (site records), keyed for the evidence list. */
  lookups: { key: string; label: string; url?: string; quote?: string }[];
}

const S = (d: Dossier, i: number | undefined) => (i == null ? null : sentenceKey(d.primary.id, i));
const ev = (key: string | null, note: string) => (key ? [{ key, note }] : []);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

function overlap(ctx: AskContext, d: Dossier): string[] {
  const mine = new Set(ctx.trades);
  return d.trades.filter((t) => mine.has(t));
}

function isPrequalified(ctx: AskContext, d: Dossier): boolean {
  if (!ctx.companyName || !d.facts.restrictedTo) return false;
  const me = supplierKey(ctx.companyName);
  return d.facts.restrictedTo.value.some((f) => supplierKey(f) === me);
}

function base(): AnswerBody {
  return { direct: "", implication: "", evidence: [], calculations: [], uncertainty: [], next: "", verdict: null, mentions: [], limitations: [], lookups: [], insufficient: false };
}

function deadlineLine(d: Dossier): string {
  const st = d.stage;
  if (st.daysLeft == null) return "No deadline is published.";
  if (st.daysLeft < 0) return `The deadline (${longDate(d.primary.closesOn)}) has passed.`;
  return `Bids are due ${longDate(d.primary.closesOn)}${d.facts.closingTime ? ` at ${d.facts.closingTime.value}` : ""} — ${st.daysLeft === 0 ? "today" : plural(st.daysLeft, "day") + " from now"}.`;
}

function prequalEvidence(d: Dossier, a: AnswerBody) {
  const f = d.facts;
  if (!f.restrictedTo) return;
  a.evidence.push(...ev(S(d, f.restrictedTo.s), "The text limits bidding to named prequalified firms"));
  for (const firm of f.restrictedTo.value) a.mentions.push({ name: firm, evidence: S(d, f.restrictedTo.s)! });
  for (const l of d.prequalification) a.evidence.push({ key: recordKey(l.record.id), note: `Earlier City document ${l.record.reference} (${l.record.kind === "award" ? "roster award" : "solicitation"})` });
}

export function compose(intent: Intent, d: Dossier, ctx: AskContext, site: SiteRecordsResult | null): AnswerBody {
  const a = base();
  const p = d.primary;
  const f = d.facts;
  const rk = recordKey(p.id);
  const open = d.stage.daysLeft != null && d.stage.daysLeft >= 0 && !["awarded", "cancelled"].includes(d.stage.stage);
  a.evidence.push({ key: rk, note: `City record for document ${p.reference}` });

  const unanswerable = UNANSWERABLE[intent];
  if (unanswerable) a.limitations.push(unanswerable);

  switch (intent) {
    case "deadline": {
      a.direct = deadlineLine(d);
      a.implication = open ? (d.stage.daysLeft! <= 5 ? "Little time left: only bid if your price and paperwork are nearly ready." : "There is time to read the documents and price properly.") : "This one is closed for new bids.";
      if (f.closingTime) a.evidence.push(...ev(S(d, f.closingTime.s), "Time of day stated in the description"));
      else a.uncertainty.push("Open data gives the date only; the time of day is in the City's bidding system.");
      const moves = d.changes.filter((c) => c.field === "closes_on" && c.recordId === p.id);
      for (const c of moves) a.evidence.push({ key: changeKey(c.id), note: `Deadline moved ${c.oldValue} → ${c.newValue}` });
      if (moves.length) a.uncertainty.push(`The deadline has already moved ${plural(moves.length, "time")}; check for addenda before you submit.`);
      a.next = open ? "Open the solicitation in the City's bidding system and set a reminder two days before the deadline." : "Follow the project to see the award when it is published.";
      break;
    }
    case "what_changed": {
      const changes = d.changes.filter((c) => c.recordId === p.id || d.links.some((l) => l.record.id === c.recordId));
      if (!changes.length) {
        a.direct = `Nothing has changed in the City's published record since PMRFP first saw it on ${p.firstSeenAt.slice(0, 10)}.`;
        a.implication = "No amendment to react to. Addenda inside the bidding system are not in open data.";
        a.uncertainty.push("Addenda posted only inside the City's bidding system do not show up here.");
      } else {
        a.direct = `${plural(changes.length, "change")} since ${p.firstSeenAt.slice(0, 10)}: ${changes.slice(0, 4).map((c) => (c.field === "closes_on" ? `deadline ${c.oldValue} → ${c.newValue}` : c.field === "description" ? "the description was rewritten" : `${c.field.replace(/_/g, " ")} changed`)).join("; ")}.`;
        a.implication = changes.some((c) => c.material) ? "At least one change matters for bidding; re-read the scope and dates before pricing." : "The changes are minor (labels and wards), not scope or dates.";
        for (const c of changes.slice(0, 6)) a.evidence.push({ key: changeKey(c.id), note: `${c.field}: ${String(c.oldValue ?? "none").slice(0, 60)} → ${String(c.newValue ?? "none").slice(0, 60)}` });
      }
      a.next = open ? "Check the bidding system for addenda, then follow this project so PMRFP tells you when the record changes." : "Follow the project for the award.";
      break;
    }
    case "disqualifiers": {
      const gates: string[] = [];
      if (f.restrictedTo) gates.push(isPrequalified(ctx, d) ? "Bidding is limited to prequalified firms, and your company is one of them." : `Bidding is limited to ${plural(f.restrictedTo.value.length, "prequalified firm")}${ctx.companyName ? `; ${ctx.companyName} is not on that list` : ""}.`);
      if (f.siteVisit?.value.mandatory) gates.push("A mandatory site visit is mentioned; missing it usually disqualifies.");
      if (f.aribaRegistration || f.ariba) gates.push("You must be registered as a City supplier in SAP Ariba to submit.");
      if (p.fields.rfx_type === "RFSQ") gates.push("This is a qualification call: it gets you on a roster, not a contract.");
      a.direct = gates.length ? gates.join(" ") : "The published description states no eligibility gate beyond registering with the City.";
      a.implication = f.restrictedTo && !isPrequalified(ctx, d) ? "You cannot bid directly. The route in is through one of the listed firms." : "Nothing in the public record rules you out; the bid documents may add requirements.";
      prequalEvidence(d, a);
      a.evidence.push(...ev(S(d, f.siteVisit?.s), "Site visit"), ...ev(S(d, f.ariba?.s), "Submission through SAP Ariba"), ...ev(S(d, f.aribaRegistration?.s), "Supplier registration"));
      if (!f.insurance && !f.bonding && !f.wsib) a.uncertainty.push("Insurance, bonding and WSIB requirements are not in the published description; they are usually in the bid documents.");
      if (!ctx.insured) a.uncertainty.push("Your insurance status is not on your company profile, so it was not checked.");
      a.next = f.restrictedTo && !isPrequalified(ctx, d) ? "Contact the prequalified firms about subcontracting." : "Read the instructions to bidders in the City's bidding system for insurance, bonding and WSIB requirements.";
      break;
    }
    case "questions_before_quoting": {
      const qs: string[] = [];
      if (!f.closingTime) qs.push("What time of day do bids close?");
      if (f.sites.length) qs.push(`Can we see ${f.sites.length > 1 ? "the sites" : "the site"} before pricing (${f.sites.map((x) => x.value.name ?? x.value.address).slice(0, 3).join(", ")})?`);
      if (!f.insurance && !f.bonding) qs.push("What insurance limits and bonding are required?");
      if (f.term) qs.push(`What volume is expected over the term (${f.term.value})?`);
      if (f.nonExclusive || f.asAndWhen) qs.push("Is there a minimum or estimated volume, given the work is non-exclusive or as-needed?");
      if (f.multipleAwards) qs.push("How will work be split between the suppliers awarded?");
      if (f.restrictedTo) qs.push("(To the prequalified firms) Are you bidding, and which trades will you subcontract?");
      if (d.trades.length > 1) qs.push(`Can the ${d.trades.map(tradeName).join(", ")} work be priced separately?`);
      a.direct = qs.length ? qs.map((q, i) => `${i + 1}. ${q}`).join(" ") : "The description is complete enough that the standard questions (timing, access, payment terms) are what remain.";
      a.implication = "Each question targets something the public record leaves open; the answers change your price or your risk.";
      a.evidence.push(...f.sites.slice(0, 3).flatMap((x) => ev(S(d, x.s), "Site named")), ...ev(S(d, f.term?.s), "Term"), ...ev(S(d, f.nonExclusive?.s), "Non-exclusive"), ...ev(S(d, f.multipleAwards?.s), "Multiple awards"));
      prequalEvidence(d, a);
      a.next = open ? "Send questions through the City's bidding system before its question deadline (stated in the bid documents)." : "Keep the list for the next cycle of this work.";
      break;
    }
    case "additional_trades":
    case "scope_fit": {
      const mine = overlap(ctx, d);
      const others = d.trades.filter((t) => !ctx.trades.includes(t));
      a.direct = intent === "scope_fit"
        ? mine.length ? `Yes — the description names ${mine.map(tradeName).join(", ")}, which matches your trades.` : `Not directly: the description names ${d.trades.map(tradeName).join(", ") || "no trade PMRFP recognizes"}, and your profile lists ${ctx.trades.join(", ") || "no trades"}.`
        : d.trades.length ? `The description names ${d.trades.map(tradeName).join(", ")}.${others.length ? ` Outside your trades: ${others.map(tradeName).join(", ")}.` : ""}` : "The description does not name specific trades.";
      a.implication = f.restrictedTo && !isPrequalified(ctx, d) ? "Any fit is as a subcontractor to the prequalified firms." : mine.length ? "Your trades are part of the named work." : "This is outside your trades unless you partner.";
      for (const t of f.trades) a.evidence.push(...ev(S(d, t.s), `Names ${tradeName(t.value)}`));
      prequalEvidence(d, a);
      a.calculations.push({ label: "Trade overlap", inputs: `named: ${d.trades.join(", ") || "none"}; yours: ${ctx.trades.join(", ") || "none"}`, result: mine.join(", ") || "none" });
      a.next = mine.length ? (open ? "Download the documents and confirm the scope split." : "Follow the project for the next cycle.") : "Skip, or find a partner whose trade matches.";
      break;
    }
    case "buyer_history":
    case "competitors": {
      const b = d.buyer;
      if (!b || !b.documents) {
        a.direct = "PMRFP holds no award records for this City division in the last five years.";
        a.insufficient = true;
        a.uncertainty.push("Awards may be published under a different division name.");
      } else {
        a.direct = `${b.division} published ${plural(b.documents, "award document")} from ${b.period.from} to ${b.period.to}.${b.frequentWinners.length ? ` Firms that won more than once: ${b.frequentWinners.slice(0, 5).map((w) => `${w.name} (${w.documents})`).join(", ")}.` : " No firm won more than once."}`;
        for (const w of b.frequentWinners.slice(0, 5)) {
          a.mentions.push({ name: w.name, evidence: recordKey(w.recordIds[0]) });
          a.evidence.push({ key: recordKey(w.recordIds[0]), note: `Award naming ${w.name}` });
        }
        if (b.values.length) a.calculations.push({ label: "Award values, per document", inputs: `${b.documents} documents, ${b.period.from} to ${b.period.to}, City of Toronto`, result: b.values.map(valueLine).join("; ") });
      }
      if (intent === "competitors") {
        a.direct = `${UNANSWERABLE.competitors} What the record does show: ${a.direct.charAt(0).toLowerCase()}${a.direct.slice(1)}`;
        if (f.restrictedTo?.value.length) a.direct += ` For this one, only ${f.restrictedTo.value.join(", ")} may bid.`;
        prequalEvidence(d, a);
      }
      a.implication = "Past winners of this division's work are who you are likely to meet, not a list of who is bidding now.";
      a.uncertainty.push("Award history is not the incumbent for this contract; the City does not publish incumbents.");
      a.next = "Look at the repeat winners as competitors to price against, or as primes to approach for subcontracting.";
      break;
    }
    case "comparable_value":
    case "budget": {
      const c = d.comparables;
      if (c && c.n >= 3 && c.values.length) {
        a.direct = `${intent === "budget" ? `${UNANSWERABLE.budget} For context: ` : ""}${plural(c.n, "past City award")} for similar work went for ${c.values.map(valueLine).join("; ")}.`;
        a.calculations.push({ label: "Comparable awards", inputs: c.method, result: c.values.map(valueLine).join("; ") });
        for (const e of c.examples.slice(0, 5)) {
          a.evidence.push({ key: recordKey(e.id), note: `${e.reference}: ${e.title.slice(0, 70)}${e.value ? ` — ${cad(e.value.amount)} (${BASIS_LABEL[e.value.basis]})` : ""}` });
        }
      } else {
        a.direct = `${intent === "budget" ? `${UNANSWERABLE.budget} ` : ""}PMRFP found ${c ? c.n : 0} comparable City award${c?.n === 1 ? "" : "s"} for this kind of work: too few to state a range.`;
        a.insufficient = true;
      }
      a.implication = "Use the range to sanity-check your price, not as the City's budget for this contract.";
      a.uncertainty.push("Comparable work differs in size and scope; one value basis is never mixed with the other.");
      a.next = "Price from the bid documents; compare your total with the comparable range before submitting.";
      break;
    }
    case "related_projects": {
      const rel = [...d.prequalification, ...d.related];
      a.direct = rel.length
        ? `${plural(rel.length, "linked City record")}: ${rel.map((l) => `${l.record.reference} (${l.role === "prequalification" ? "roster this bid draws on" : "related solicitation"}, ${l.method === "document_number_in_text" ? "named in this description" : "names this document"})`).join("; ")}.`
        : "No other City record is linked to this one by document number.";
      for (const l of rel) a.evidence.push({ key: recordKey(l.record.id), note: `${l.relation} link: ${l.method.replace(/_/g, " ")}` });
      for (const l of rel) for (const w of (l.record.fields.winners as AwardWinner[] | undefined) ?? []) if (w.name) a.mentions.push({ name: w.name, evidence: recordKey(l.record.id) });
      const named = f.referencedDocs.filter((r) => !rel.some((l) => l.record.reference === r.value));
      if (named.length) a.uncertainty.push(`The description names document${named.length === 1 ? "" : "s"} ${named.map((n) => n.value).join(", ")}, which PMRFP has not seen in the City's open data.`);
      a.implication = rel.length ? "Linked records explain who can bid and what came before." : "Treat this as a standalone purchase.";
      a.next = "Follow this project to be told when a linked award or re-issue appears.";
      break;
    }
    case "site_records": {
      if (!f.sites.length) {
        a.direct = "The description does not give a street address, so permits and planning applications cannot be checked by site.";
        a.insufficient = true;
      } else if (!site) {
        a.direct = "The site check did not run within this request's budget.";
        a.insufficient = true;
        a.uncertainty.push("Try again; the City's open-data service may be slow.");
      } else {
        a.direct = site.summary;
        if (!site.sites.some((s) => s.ok)) a.insufficient = true;
        a.lookups.push(...site.lookups);
        a.evidence.push(...site.lookups.map((l) => ({ key: l.key, note: l.label })));
      }
      a.evidence.push(...f.sites.flatMap((x) => ev(S(d, x.s), `Site named: ${x.value.address}`)));
      a.implication = "Permits at the same address are suggestions, not confirmed parts of this project.";
      a.uncertainty.push("An address can host many unrelated jobs; compare dates and descriptions before relying on a link.");
      a.next = "Open the permit history page for the address to read each job.";
      break;
    }
    case "missing_info": {
      const gaps = [
        !f.closingTime && "closing time of day",
        "budget or estimate",
        "bid documents and addenda",
        "who else is bidding",
        !f.insurance && !f.bonding && !f.wsib && "insurance, bonding and WSIB requirements",
        !f.siteVisit && "site visit arrangements",
        !d.awards.length && "the incumbent (never published)",
      ].filter(Boolean) as string[];
      a.direct = `Not in the public record: ${gaps.join("; ")}.`;
      a.implication = "These are the things to get from the bid documents or by asking the City before you price.";
      a.next = "Get the bid documents from the City's bidding system; send the remaining questions through it.";
      break;
    }
    case "decision_maker": {
      a.direct = `${UNANSWERABLE.decision_maker} The buyer is ${p.issuer} (${(p.fields.divisions as string[] | undefined)?.[0] ?? "the division named"}); questions go through the City's bidding system.`;
      a.implication = "Contact goes through the procurement process, not to individuals.";
      a.evidence.push(...ev(S(d, f.ariba?.s), "Submission and questions through SAP Ariba"));
      a.next = "Submit questions through the City's bidding system.";
      break;
    }
    case "win_chance":
    case "worth_pursuing":
    default: {
      const mine = overlap(ctx, d);
      const prequal = isPrequalified(ctx, d);
      const reasons: string[] = [];
      let verdict: Verdict;
      if (!open) {
        verdict = "watch";
        reasons.push(d.stage.stage === "awarded" ? "it has been awarded" : "bidding has closed");
      } else if (p.fields.city_sale) {
        verdict = "skip";
        reasons.push("the City is selling, not buying");
      } else if (f.restrictedTo && !prequal) {
        verdict = mine.length ? "pursue_as_sub" : "skip";
        reasons.push(`only ${plural(f.restrictedTo.value.length, "prequalified firm")} may bid`);
        if (mine.length) reasons.push(`the scope includes your trade${mine.length > 1 ? "s" : ""} (${mine.map(tradeName).join(", ")})`);
      } else if (ctx.trades.length && d.trades.length && !mine.length && !ctx.trades.includes("general-contracting")) {
        verdict = "skip";
        reasons.push(`the work named (${d.trades.map(tradeName).join(", ")}) does not match your trades`);
      } else if (d.stage.daysLeft! < 3) {
        verdict = "watch";
        reasons.push(`only ${plural(d.stage.daysLeft!, "day")} remain`);
      } else {
        verdict = "pursue";
        if (mine.length) reasons.push(`it names your trade${mine.length > 1 ? "s" : ""} (${mine.map(tradeName).join(", ")})`);
        reasons.push(`${plural(d.stage.daysLeft!, "day")} remain`);
      }
      a.verdict = verdict;
      const label = { pursue: "Worth pursuing", pursue_as_sub: "Worth pursuing as a subcontractor", watch: "Watch, don't bid", skip: "Skip" }[verdict];
      a.direct = `${intent === "win_chance" ? `${UNANSWERABLE.win_chance} ` : ""}${label}: ${reasons.join("; ")}.`;
      a.implication = verdict === "pursue_as_sub" ? "Your way in is a prequalified firm's bid, not your own." : verdict === "pursue" ? "It fits on the published facts; the bid documents decide the rest." : verdict === "watch" ? "Use it to learn the buyer and the market for the next round." : "Spend the time on a better-matched opportunity.";
      prequalEvidence(d, a);
      for (const t of f.trades.slice(0, 4)) a.evidence.push(...ev(S(d, t.s), `Names ${tradeName(t.value)}`));
      a.calculations.push({ label: "Days to deadline", inputs: `today ${d.today}, deadline ${p.closesOn ?? "none"}`, result: d.stage.daysLeft == null ? "n/a" : String(d.stage.daysLeft) });
      a.calculations.push({ label: "Trade overlap", inputs: `named: ${d.trades.join(", ") || "none"}; yours: ${ctx.trades.join(", ") || "none"}`, result: mine.join(", ") || "none" });
      if (d.comparables && d.comparables.n >= 3 && d.comparables.values.length) {
        a.calculations.push({ label: "Comparable awards (context, not an estimate)", inputs: d.comparables.method, result: d.comparables.values.map(valueLine).join("; ") });
        for (const e of d.comparables.examples.slice(0, 3)) a.evidence.push({ key: recordKey(e.id), note: `Comparable award ${e.reference}` });
      }
      if (site?.lookups.length) {
        a.lookups.push(...site.lookups);
        a.evidence.push(...site.lookups.slice(0, 2).map((l) => ({ key: l.key, note: l.label })));
      }
      a.uncertainty.push("This is a fit check on the published facts, not a prediction of winning.");
      if (!ctx.role) a.uncertainty.push("You haven't said whether you'd bid directly or as a subcontractor; the answer assumes either.");
      a.next = verdict === "pursue" ? "Register in SAP Ariba if you aren't, download the documents, and price before the deadline."
        : verdict === "pursue_as_sub" ? `Contact ${f.restrictedTo!.value.slice(0, 2).join(" and ") || "the prequalified firms"} now${p.closesOn ? `, well before ${longDate(p.closesOn)}` : ""}.`
        : verdict === "watch" ? "Follow the project to see who wins and at what value." : "Skip this one; set an alert for your trades instead.";
      break;
    }
  }
  return a;
}
