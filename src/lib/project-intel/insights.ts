/**
 * The standard insights on a project page, in the three classes the platform
 * keeps apart:
 *   fact        what the City published, quoted and cited
 *   derived     arithmetic over published records, with inputs and method
 *   hypothesis  a reasonable reading that is NOT established, with how to
 *               confirm or rule it out
 * No budgets, decision makers, bidders, incumbents or intent are invented,
 * and nothing is expressed as a win probability.
 */
import type { Insight } from "./types";
import type { Dossier } from "./dossier";
import { recordKey, sentenceKey } from "./dossier";
import { BASIS_LABEL, type ValueStats } from "./analysis";
import type { AwardWinner } from "./normalize/toronto";
import { cad } from "./util";

const TRADE_NAME: Record<string, string> = {
  "snow-removal": "snow removal", "cleaning-janitorial": "cleaning", landscaping: "landscaping", hvac: "HVAC / refrigeration",
  roofing: "roofing", electrical: "electrical", plumbing: "plumbing", painting: "painting", "pest-control": "pest control",
  "elevator-services": "elevators", "fire-safety": "fire protection", "security-systems": "security systems", flooring: "flooring",
  "garage-doors": "overhead doors", signage: "signage", "waste-removal": "waste removal", "concrete-and-asphalt": "concrete and asphalt",
  "glass-and-windows": "glazing", demolition: "demolition", "environmental-hazardous-materials": "hazardous materials", fencing: "fencing",
  masonry: "masonry", waterproofing: "waterproofing", "general-contracting": "general contracting", "property-maintenance": "facility maintenance",
};
export const tradeName = (slug: string) => TRADE_NAME[slug] ?? slug.replace(/-/g, " ");

const RFX: Record<string, string> = {
  RFT: "request for tenders (lowest compliant price usually wins)",
  RFQ: "request for quotations",
  RFP: "request for proposals (scored on more than price)",
  NRFP: "negotiated request for proposals",
  RFSQ: "request for supplier qualifications (gets you onto a roster, not a contract)",
  RFI: "request for information (no contract)",
  REOI: "request for expressions of interest (no contract)",
  OTP: "offer to purchase (the City is selling)",
};

export function longDate(day: string | null): string {
  if (!day) return "not published";
  return new Intl.DateTimeFormat("en-CA", { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
}

export function valueLine(v: ValueStats): string {
  const range = v.p25 != null && v.p75 != null ? `middle half ${cad(v.p25)}–${cad(v.p75)}` : `range ${cad(v.min)}–${cad(v.max)}`;
  return `median ${cad(v.median)}, ${range} (n=${v.n}, ${BASIS_LABEL[v.basis]})`;
}

export interface OverviewItem {
  text: string;
  evidence: string[];
}

export interface Overview {
  happening: OverviewItem;
  opportunity: OverviewItem;
  involved: { name: string; role: string; evidence: string[] }[];
  watch: OverviewItem[];
  known: { label: string; value: string; evidence: string[] }[];
  missing: { label: string; note: string }[];
}

const s = (d: Dossier, i: number | undefined) => (i == null ? [] : [sentenceKey(d.primary.id, i)]);

export function buildOverview(d: Dossier): Overview {
  const p = d.primary;
  const f = d.facts;
  const rk = recordKey(p.id);
  const rfx = String(p.fields.rfx_type ?? "");
  const division = (p.fields.divisions as string[] | undefined)?.join(", ") ?? "City of Toronto";
  const siteText = f.sites.length
    ? ` at ${f.sites.slice(0, 3).map((x) => (x.value.name ? `${x.value.name} (${x.value.address})` : x.value.address)).join("; ")}${f.sites.length > 3 ? ` and ${f.sites.length - 3} more` : ""}`
    : "";
  const happening: OverviewItem = {
    text: `${p.issuer ?? "The City"} (${division}) issued a ${RFX[rfx.toUpperCase()] ?? "solicitation"} for ${p.title.charAt(0).toLowerCase()}${p.title.slice(1)}${siteText && !p.title.includes(f.sites[0]?.value.name ?? "\u0000") ? siteText : ""}.`,
    evidence: [rk, ...f.sites.slice(0, 3).flatMap((x) => s(d, x.s))],
  };

  let opportunity: OverviewItem;
  const st = d.stage;
  if (st.stage === "awarded" || st.stage === "cancelled") {
    const winners = d.awards.flatMap((a) => (a.record.fields.winners as AwardWinner[] | undefined) ?? []);
    const named = winners.filter((w) => w.name).map((w) => w.name);
    opportunity = {
      text: st.stage === "cancelled"
        ? "The award was cancelled; watch for a re-issue under a new document number."
        : `Awarded to ${named.slice(0, 3).join(", ")}${named.length > 3 ? ` and ${named.length - 3} more` : ""}${winners.length > named.length ? ` (${winners.length - named.length} name${winners.length - named.length === 1 ? "" : "s"} withheld as personal)` : ""}. The opportunity now is subcontracting or supplying the winner, or preparing for the next cycle.`,
      evidence: [...st.evidence],
    };
  } else if (f.restrictedTo) {
    opportunity = {
      text: `Only ${f.restrictedTo.value.length || "the named"} prequalified firm${f.restrictedTo.value.length === 1 ? "" : "s"} can bid directly. For anyone else the opportunity is as a subcontractor or supplier to them${d.trades.length ? ` (${d.trades.map(tradeName).join(", ")})` : ""}.`,
      evidence: [rk, ...s(d, f.restrictedTo.s)],
    };
  } else if (p.fields.city_sale) {
    opportunity = { text: "The City is selling, not buying: this is an offer to purchase City property or equipment.", evidence: [rk] };
  } else if (st.stage === "presolicitation") {
    opportunity = { text: "Not open yet. Use the lead time to register on the City's bidding system and line up partners.", evidence: [rk, ...s(d, f.postingDateApproximate?.s)] };
  } else if (st.stage === "closed_pending_award") {
    opportunity = { text: "Bidding has closed. Watch for the award to learn who won and at what value.", evidence: [rk] };
  } else {
    opportunity = {
      text: `Open to suppliers registered with the City${f.ariba ? " on SAP Ariba" : ""}${d.trades.length ? `; the work named covers ${d.trades.map(tradeName).join(", ")}` : ""}.`,
      evidence: [rk, ...s(d, f.ariba?.s), ...f.trades.slice(0, 3).flatMap((t) => s(d, t.s))],
    };
  }

  const involved: Overview["involved"] = [{ name: `City of Toronto — ${division}`, role: "Buyer", evidence: [rk] }];
  for (const firm of f.restrictedTo?.value ?? []) involved.push({ name: firm, role: "Prequalified: one of the only firms allowed to bid", evidence: s(d, f.restrictedTo?.s) });
  for (const a of d.awards) {
    for (const w of (a.record.fields.winners as AwardWinner[] | undefined) ?? []) {
      if (w.name) involved.push({ name: w.name, role: w.cancelledOn ? "Award cancelled" : "Awarded", evidence: [recordKey(a.record.id)] });
    }
  }
  for (const pq of d.prequalification) {
    if (pq.record.kind !== "award") continue;
    for (const w of (pq.record.fields.winners as AwardWinner[] | undefined) ?? []) {
      if (w.name && !involved.some((i) => i.name.toLowerCase() === w.name!.toLowerCase())) {
        involved.push({ name: w.name, role: `On the roster from document ${pq.record.reference}`, evidence: [recordKey(pq.record.id)] });
      }
    }
  }

  const watch: OverviewItem[] = [];
  if (st.daysLeft != null && st.daysLeft >= 0 && st.stage !== "awarded") {
    watch.push({ text: `Deadline ${longDate(p.closesOn)} (${st.daysLeft === 0 ? "today" : `${st.daysLeft} day${st.daysLeft === 1 ? "" : "s"} left`}).${f.closingTime ? ` Time stated: ${f.closingTime.value}.` : " Time of day is not in open data; confirm it in the City's bidding system."}`, evidence: [rk, ...s(d, f.closingTime?.s)] });
  }
  const deadlineChanges = d.changes.filter((c) => c.field === "closes_on" && c.recordId === p.id);
  if (deadlineChanges.length) watch.push({ text: `The deadline has changed ${deadlineChanges.length} time${deadlineChanges.length === 1 ? "" : "s"} since PMRFP started watching (latest: ${deadlineChanges[0].oldValue} → ${deadlineChanges[0].newValue}).`, evidence: deadlineChanges.map((c) => `C:${c.id}`) });
  if (f.siteVisit) watch.push({ text: f.siteVisit.value.mandatory ? "A site visit is mandatory." : "A site visit is mentioned.", evidence: s(d, f.siteVisit.s) });
  if (f.multipleAwards) watch.push({ text: `More than one contract may be awarded: "${f.multipleAwards.value}".`, evidence: s(d, f.multipleAwards.s) });
  if (f.nonExclusive) watch.push({ text: "Non-exclusive: winning does not guarantee volume.", evidence: s(d, f.nonExclusive.s) });
  if (d.awards.some((a) => a.relation === "conflict")) watch.push({ text: "The award record names a different division than the solicitation; PMRFP shows both and has not merged them.", evidence: d.awards.filter((a) => a.relation === "conflict").map((a) => recordKey(a.record.id)) });
  if (p.missingSince) watch.push({ text: `The City stopped listing this solicitation in open data on ${p.missingSince.slice(0, 10)}. That usually means it closed; it does not mean it was cancelled.`, evidence: [rk] });

  const known: Overview["known"] = [
    { label: "Document number", value: p.reference ?? p.nativeId, evidence: [rk] },
    { label: "Type", value: rfx ? `${rfx} — ${RFX[rfx.toUpperCase()] ?? ""}`.replace(/ — $/, "") : "not stated", evidence: [rk] },
    { label: "Issued", value: longDate(p.publishedOn), evidence: [rk] },
    { label: "Deadline", value: `${longDate(p.closesOn)}${f.closingTime ? `, ${f.closingTime.value}` : ""}`, evidence: [rk, ...s(d, f.closingTime?.s)] },
    { label: "Category", value: p.category ?? "not stated", evidence: [rk] },
    { label: "Division", value: division, evidence: [rk] },
  ];
  if (f.term) known.push({ label: "Term", value: f.term.value, evidence: s(d, f.term.s) });
  if (f.awardBasis) known.push({ label: "Award basis", value: f.awardBasis.value, evidence: s(d, f.awardBasis.s) });
  if (f.ariba) known.push({ label: "How to bid", value: `Through the City's SAP Ariba sourcing system${f.aribaRegistration ? "; supplier registration required first" : ""}`, evidence: [...s(d, f.ariba.s), ...s(d, f.aribaRegistration?.s)] });
  const wards = (p.fields.wards as number[] | undefined) ?? [];
  if (wards.length) known.push({ label: "Wards", value: p.fields.citywide ? "City-wide (all 25 wards)" : wards.map((w) => `Ward ${w}`).join(", "), evidence: [rk] });

  const missing: Overview["missing"] = [
    { label: "Budget or estimate", note: "The City does not publish one in open data. PMRFP does not estimate it; comparable past awards are shown separately, with their basis." },
    { label: "Bid documents and addenda", note: "Held in the City's bidding system, not in open data." },
    { label: "Who else is bidding", note: "Not published before award. PMRFP never infers it." },
  ];
  if (!f.closingTime) missing.unshift({ label: "Closing time of day", note: "Open data gives the date only." });
  if (!f.insurance && !f.bonding && !f.wsib) missing.push({ label: "Insurance, bonding and WSIB requirements", note: "Not stated in the published description; check the bid documents." });
  if (!f.siteVisit) missing.push({ label: "Site visit", note: "No site meeting is mentioned in the description." });
  if (!d.awards.length && d.stage.stage !== "presolicitation") missing.push({ label: "Incumbent", note: "The City does not name the current or previous contractor for this work. Past winners of similar work (below) are not the same thing." });
  return { happening, opportunity, involved, watch, known, missing };
}

export function buildInsights(d: Dossier): Insight[] {
  const p = d.primary;
  const f = d.facts;
  const rk = recordKey(p.id);
  const out: Insight[] = [];

  out.push({
    id: "fact.stage", cls: "fact", tier: "free", title: "Where it stands",
    body: `${d.stage.reason}${d.stage.daysLeft != null && d.stage.daysLeft >= 0 && d.stage.stage !== "awarded" ? ` ${d.stage.daysLeft} day${d.stage.daysLeft === 1 ? "" : "s"} to the deadline.` : ""}`,
    evidence: d.stage.evidence,
  });
  if (f.restrictedTo) {
    out.push({
      id: "fact.restricted", cls: "fact", tier: "free", title: "Who can bid",
      body: `Bidding is limited to firms prequalified under an earlier City roster${f.restrictedTo.value.length ? `: ${f.restrictedTo.value.join("; ")}` : ""}. Bids from anyone else are rejected.`,
      evidence: [rk, ...s(d, f.restrictedTo.s), ...d.prequalification.map((l) => recordKey(l.record.id))],
    });
  }
  if (f.sites.length) {
    out.push({
      id: "fact.sites", cls: "fact", tier: "free", title: `Site${f.sites.length === 1 ? "" : "s"}`,
      body: f.sites.map((x) => (x.value.name ? `${x.value.name}, ${x.value.address}` : x.value.address)).join("; "),
      evidence: f.sites.flatMap((x) => s(d, x.s)),
    });
  }
  for (const a of d.awards) {
    const winners = (a.record.fields.winners as AwardWinner[] | undefined) ?? [];
    out.push({
      id: `fact.award.${a.record.id}`, cls: "fact", tier: "free", title: a.relation === "conflict" ? "Award (divisions disagree)" : "Award",
      body: winners
        .map((w) => `${w.name ?? "Name withheld (personal)"}${w.amount != null ? `: ${cad(w.amount)} (${BASIS_LABEL[w.basis!]})` : ": value not published"}${w.awardedOn ? `, ${longDate(w.awardedOn)}` : ""}${w.cancelledOn ? ` — cancelled ${w.cancelledOn}` : ""}`)
        .join("; ") || "The award record lists no winners.",
      evidence: [recordKey(a.record.id)],
    });
  }

  if (d.trades.length) {
    out.push({
      id: "derived.trades", cls: "derived", tier: "pro", title: "Trade packages the description names",
      body: f.trades.map((t) => `${tradeName(t.value)} — "${(f.segments[t.s]?.text ?? "").slice(0, 120)}"`).join("; "),
      method: "Each sentence of the City's description is matched against PMRFP's trade vocabulary (the same rules as the tender board). A trade appears only if its words appear in the text.",
      evidence: f.trades.flatMap((t) => s(d, t.s)),
    });
  }
  const w = d.window;
  if (w.days != null && w.peers.n >= 3 && w.peers.median != null) {
    const diff = w.days - w.peers.median;
    out.push({
      id: "derived.window", cls: "derived", tier: "pro", title: "Bidding window",
      body: `${w.days} days from issue to deadline. Other ${w.peers.rfx ?? ""} solicitations from ${w.peers.division} gave a median of ${w.peers.median} days (range ${w.peers.min}–${w.peers.max}), so this one is ${Math.abs(diff) <= 2 ? "about typical" : diff < 0 ? `${Math.abs(diff)} days shorter than usual` : `${diff} days longer than usual`}.`,
      method: "Issue date to submission deadline, compared with the same division's solicitations of the same type in PMRFP's collected City records.",
      sample: { n: w.peers.n, period: "all collected City solicitations", geography: "City of Toronto", basis: "calendar days" },
      evidence: [rk],
    });
  }
  const b = d.buyer;
  if (b && b.documents > 0) {
    out.push({
      id: "derived.buyer", cls: "derived", tier: "pro", title: `${b.division}: award history`,
      body: `${b.documents} award document${b.documents === 1 ? "" : "s"} from ${b.period.from} to ${b.period.to} (${b.byYear.map((y) => `${y.year}: ${y.n}`).join(", ")}). ${b.values.map(valueLine).join("; ") || "No comparable values published."}${b.frequentWinners.length ? ` Repeat winners: ${b.frequentWinners.map((x) => `${x.name} (${x.documents})`).join(", ")}.` : ""}${b.withheldNames ? ` ${b.withheldNames} winner name${b.withheldNames === 1 ? "" : "s"} withheld as personal.` : ""}`,
      method: "All award records PMRFP holds for this City division over the period, counted per document (the City repeats rows). Values are summed per document and reported per value basis; a document whose winners mix bases is left out of the value figures.",
      sample: { n: b.documents, period: `${b.period.from} to ${b.period.to}`, geography: b.geography, basis: b.values.map((v) => BASIS_LABEL[v.basis]).join(" / ") || "no values" },
      evidence: b.recordIds.slice(0, 40).map(recordKey),
    });
  }
  const c = d.comparables;
  if (c) {
    out.push({
      id: "derived.comparables", cls: "derived", tier: "pro", title: "Comparable City awards",
      body: c.n >= 3 && c.values.length
        ? `${c.n} past award${c.n === 1 ? "" : "s"} for similar work: ${c.values.map(valueLine).join("; ")}. This is what similar City work has gone for, not an estimate of this contract.`
        : `Only ${c.n} comparable award${c.n === 1 ? "" : "s"} found${c.n ? "" : ""}: too few to state a range.`,
      method: c.method,
      sample: { n: c.n, period: `${c.period.from} to ${c.period.to}`, geography: c.geography, basis: c.values.map((v) => BASIS_LABEL[v.basis]).join(" / ") || "n/a" },
      evidence: c.recordIds.slice(0, 40).map(recordKey),
    });
  }

  if (f.restrictedTo && f.restrictedTo.value.length && d.trades.length && d.stage.stage !== "awarded") {
    out.push({
      id: "hypothesis.subcontract", cls: "hypothesis", tier: "pro", title: "Subcontract route",
      body: `The ${f.restrictedTo.value.length} prequalified firms will likely need trade partners for ${d.trades.map(tradeName).join(", ")}. That is a reading of the scope, not something the City states.`,
      validate: `Ask each firm's estimator, well before ${longDate(p.closesOn)}, whether they are bidding and which trades they will carry themselves.`,
      evidence: [...s(d, f.restrictedTo.s), ...f.trades.flatMap((t) => s(d, t.s))],
    });
  }
  if (b && d.trades.length) {
    const recurring = b.byYear.length >= 3;
    if (recurring) {
      out.push({
        id: "hypothesis.recurring", cls: "hypothesis", tier: "pro", title: "Recurring buyer",
        body: `${b.division} has awarded work in ${b.byYear.length} calendar years from ${b.byYear[0].year} to ${b.byYear[b.byYear.length - 1].year} (${b.documents} award documents). Similar work may come up again; that is a pattern, not a plan the City has published.`,
        validate: "Check the division's past solicitations for the same work and the City's budget documents for the program.",
        evidence: b.recordIds.slice(0, 10).map(recordKey),
      });
    }
  }
  if (f.sites.length) {
    out.push({
      id: "hypothesis.site_records", cls: "hypothesis", tier: "pro", title: "Other work at the site",
      body: "Building permits or planning applications at these addresses could show related work by others (renovations, equipment, additions). They are linked only as suggestions: an address can host many unrelated jobs.",
      validate: "Ask the project question \"Are there permits at this site?\" to check the City's permit and planning records live, then compare dates and descriptions.",
      evidence: f.sites.flatMap((x) => s(d, x.s)),
    });
  }
  return out;
}
