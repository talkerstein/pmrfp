/**
 * Evaluation set for "Ask about this project", on real City of Toronto records
 * (fixtures cut from the live open-data API, buyer contacts scrubbed).
 *
 * Covers: grounded answers, a deadline amendment, conflicting sources, a
 * missing budget, a wrong company association, different trades on the same
 * project, unanswerable questions, private-data isolation between
 * organizations, clarification, caching, allowances and the live site lookup.
 */
import { describe, expect, it } from "vitest";
import { collectSource } from "@/lib/project-intel/collect/run";
import { TORONTO_AWARDS, TORONTO_SOLICITATIONS } from "@/lib/project-intel/sources/registry";
import { loadDossier, projectBySlug, recordKey, stageOf } from "@/lib/project-intel/dossier";
import { ask, answersForProject, type AskRequest } from "@/lib/project-intel/ask/engine";
import { compose } from "@/lib/project-intel/ask/compose";
import { verifyAnswer } from "@/lib/project-intel/ask/verify";
import { loadOrgContext } from "@/lib/project-intel/ask/context";
import { UNANSWERABLE, interpret } from "@/lib/project-intel/ask/interpret";
import { ASK_ALLOWANCE, askPlanOf, monthStart } from "@/lib/project-intel/ask/usage";
import { recordFeedback } from "@/lib/project-intel/ask/feedback";
import { longDate } from "@/lib/project-intel/insights";
import type { PropertyReport } from "@/lib/property-intel/report";
import { AW_ID, SOL_ID, fakeCkan, loadFixture, noSleep, seedOrg, sqliteD1, steppingClock, type Dataset } from "./helpers";

const sol = loadFixture("toronto-solicitations");
const aw = loadFixture("toronto-awards");
const NOW = () => new Date("2026-12-02T15:00:00Z");
const RENNIE = "5799155325"; // RFT restricted to firms prequalified under RFSQ 4906085019, closes 2026-12-16
const DUNDAS = "5885770515"; // renovation at 674 Dundas St, closes 2026-12-03
const CITY_SALE = "5980821729"; // offer to purchase: the City is selling

async function collected() {
  const { sqlite, db } = sqliteD1();
  const ckan = fakeCkan({ [SOL_ID]: { data: sol, version: "2026-12-02T07:00:00" }, [AW_ID]: { data: aw, version: "2026-12-02T07:05:00" } });
  const deps = { db, fetchImpl: ckan.fetch, sleep: noSleep, now: steppingClock("2026-12-02T12:00:00Z"), pageSize: 50 };
  await collectSource(TORONTO_AWARDS, deps);
  await collectSource(TORONTO_SOLICITATIONS, deps);
  const slugOf = (ref: string) =>
    String((sqlite.prepare("SELECT p.slug FROM intel_projects p JOIN intel_records r ON r.id=p.primary_record_id WHERE r.reference=?").get(ref) as { slug: string }).slug);
  return { sqlite, db, ckan, deps, slugOf };
}

const req = (slug: string, question: string, extra: Partial<AskRequest> = {}): AskRequest => ({
  slug, question, userId: "user-a", organizationId: "org-a", plan: "paid", now: NOW, lookup: async () => { throw new Error("no live calls in tests"); }, ...extra,
});

function result<T extends { kind: string }>(o: T) {
  if (o.kind !== "result") throw new Error(`expected a result, got ${o.kind}`);
  return o as Extract<T, { kind: "result" }>;
}

describe("Ask: grounded answers on real records", () => {
  it("restricted tender: answers as a subcontractor route, names only the prequalified firms, cites the sentence, charges 1 unit", async () => {
    const { sqlite, db, slugOf } = await collected();
    const project = (await projectBySlug(db, slugOf(RENNIE)))!;
    const d = (await loadDossier(db, project, "2026-12-02"))!;
    expect(d.facts.restrictedTo?.value.length).toBeGreaterThan(0);
    expect(d.trades.length).toBeGreaterThan(0);
    seedOrg(sqlite, "org-a", { name: "Alpha Mechanical Ltd", trades: [d.trades[0]] });

    const r = result(await ask(db, req(slugOf(RENNIE), "Should we bid on this?")));
    expect(r.status).toBe("answered");
    expect(r.units).toBe(1);
    expect(r.answer?.body.verdict).toBe("pursue_as_sub");
    expect(r.verification?.ok).toBe(true);
    // Every firm it names is one the solicitation itself names.
    const allowed = new Set(d.facts.restrictedTo!.value);
    for (const m of r.answer!.body.mentions) expect(allowed.has(m.name)).toBe(true);
    // Evidence resolves to real records and real sentences, with quotes.
    const keys = r.answer!.evidence.map((e) => e.key);
    expect(keys).toContain(recordKey(d.primary.id));
    expect(keys.some((k) => k === `S:${d.primary.id}:${d.facts.restrictedTo!.s}`)).toBe(true);
    expect(r.answer!.evidence.every((e) => e.label && (e.kind !== "sentence" || e.quote))).toBe(true);
    // Five parts are present; no probability anywhere.
    const b = r.answer!.body;
    expect(b.direct && b.implication && b.next).toBeTruthy();
    expect(b.uncertainty.length).toBeGreaterThan(0);
    expect(JSON.stringify(b)).not.toMatch(/\d\s?%/);
    expect(r.answer!.basis).toMatch(/not exclusive/);
    // Recorded with its steps and cost.
    const row = sqlite.prepare("SELECT status, charged_units, research_depth, steps, verified_at FROM intel_answers WHERE id=?").get(r.answerId) as Record<string, string | number>;
    expect(row).toMatchObject({ status: "answered", charged_units: 1, research_depth: "standard" });
    expect(row.verified_at).toBeTruthy();
    expect(JSON.parse(String(row.steps)).map((s: { tool: string }) => s.tool)).toEqual(
      expect.arrayContaining(["interpret", "dossier", "company_context", "cache", "answer", "verify"]),
    );
  });

  it("the same company named on the prequalified list is told it can bid directly", async () => {
    const { sqlite, db, slugOf } = await collected();
    const d = (await loadDossier(db, (await projectBySlug(db, slugOf(RENNIE)))!, "2026-12-02"))!;
    seedOrg(sqlite, "org-a", { name: d.facts.restrictedTo!.value[0], trades: [d.trades[0]] });
    const r = result(await ask(db, req(slugOf(RENNIE), "Should we bid on this?")));
    expect(r.answer?.body.verdict).toBe("pursue");
  });

  it("the City selling something is a skip, not an opportunity", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["general-contracting"] });
    const r = result(await ask(db, req(slugOf(CITY_SALE), "Is this worth pursuing?")));
    expect(r.answer?.body.verdict).toBe("skip");
    expect(r.answer?.body.direct).toMatch(/selling/);
  });
});

describe("Ask: deadline amendment", () => {
  it("answers with the published deadline, then after the City moves it: old answer goes stale, new answer gives the new date and the change", async () => {
    const { sqlite, db, ckan, deps, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const slug = slugOf(RENNIE);
    const first = result(await ask(db, req(slug, "When is the deadline?")));
    expect(first.answer?.body.direct).toContain(longDate("2026-12-16"));

    // The City extends the deadline by a week.
    const last = [...sol.records].reverse().find((r) => r["Document Number"] === RENNIE)!;
    const amended: Dataset = { ...sol, records: sol.records.map((r) => (r === last ? { ...r, "Submission Deadline": "2026-12-23T00:00:00" } : r)) };
    ckan.publish(SOL_ID, amended, "2026-12-02T09:00:00");
    await collectSource(TORONTO_SOLICITATIONS, deps);

    const stale = sqlite.prepare("SELECT stale_at, stale_reason FROM intel_answers WHERE id=?").get(first.answerId) as { stale_at: string | null };
    expect(stale.stale_at).toBeTruthy();

    const second = result(await ask(db, req(slug, "When is the deadline?")));
    expect(second.cached).toBe(false);
    expect(second.projectVersion).toBeGreaterThan(first.projectVersion);
    expect(second.answer?.body.direct).toContain(longDate("2026-12-23"));
    expect(second.answer?.body.evidence.some((e) => e.key.startsWith("C:") && /2026-12-16.*2026-12-23/.test(e.note))).toBe(true);
    expect(second.answer?.body.uncertainty.join(" ")).toMatch(/already moved/);
  });
});

describe("Ask: conflicting sources", () => {
  it("an award held as a conflict never makes the project 'awarded' and its winners are never named as this project's winners", async () => {
    const { sqlite, db, slugOf } = await collected();
    const row = sqlite.prepare(`SELECT p.slug, l.record_id FROM intel_project_links l JOIN intel_projects p ON p.id=l.project_id
      WHERE l.role='award' AND l.relation='confirmed' LIMIT 1`).get() as { slug: string; record_id: string } | undefined;
    expect(row).toBeTruthy();
    sqlite.prepare("UPDATE intel_project_links SET relation='conflict' WHERE record_id=? AND role='award'").run(row!.record_id);
    const d = (await loadDossier(db, (await projectBySlug(db, row!.slug))!, "2026-12-02"))!;
    expect(d.awards.every((a) => a.relation === "conflict")).toBe(true);
    expect(stageOf(d.primary, d.awards, "2026-12-02").stage).not.toBe("awarded");
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["general-contracting"] });
    const r = result(await ask(db, req(row!.slug, "Is this worth pursuing?")));
    expect(r.answer?.body.direct).not.toMatch(/has been awarded/);
    void slugOf;
  });
});

describe("Ask: what the public record cannot answer", () => {
  it("missing budget: says so, gives comparables only as context, charges nothing", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const r = result(await ask(db, req(slugOf(RENNIE), "What's the budget for this job?")));
    expect(r.interpretation.intent).toBe("budget");
    expect(r.status).toBe("limited");
    expect(r.units).toBe(0);
    expect(r.answer?.body.direct).toContain(UNANSWERABLE.budget!);
    expect(r.verification?.ok).toBe(true);
  });

  it("odds of winning: no probability, not charged", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const r = result(await ask(db, req(slugOf(DUNDAS), "What are our chances of winning?")));
    expect(r.interpretation.intent).toBe("win_chance");
    expect(r.status).toBe("limited");
    expect(r.units).toBe(0);
    expect(JSON.stringify(r.answer?.body)).not.toMatch(/\d\s?%/);
  });

  it("who is bidding: says the City doesn't publish it, and offers buyer history instead", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const r = result(await ask(db, req(slugOf(RENNIE), "Who else is bidding on this?")));
    expect(r.interpretation.intent).toBe("competitors");
    expect(r.answer?.body.direct).toContain("does not publish who is bidding");
    expect(r.status).toBe("limited");
  });
});

describe("Ask: verification catches what it must", () => {
  it("wrong company association: a firm not named by its evidence fails verification", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const d = (await loadDossier(db, (await projectBySlug(db, slugOf(RENNIE)))!, "2026-12-02"))!;
    const ctx = await loadOrgContext(db, "org-a");
    const body = compose("worth_pursuing", d, ctx, null);
    expect(verifyAnswer(body, d).ok).toBe(true);
    const wrong = { ...body, mentions: [...body.mentions, { name: "Acme Paving Ltd", evidence: recordKey(d.primary.id) }] };
    const v = verifyAnswer(wrong, d);
    expect(v.ok).toBe(false);
    expect(v.problems.join(" ")).toMatch(/Acme Paving/);
  });

  it("an invented amount, an unknown date, a dangling citation and a pursue-after-deadline all fail", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const d = (await loadDossier(db, (await projectBySlug(db, slugOf(RENNIE)))!, "2026-12-02"))!;
    const body = compose("deadline", d, await loadOrgContext(db, "org-a"), null);
    expect(verifyAnswer({ ...body, direct: `${body.direct} Budget about $1,250,000.` }, d).problems.join(" ")).toMatch(/\$1,250,000/);
    expect(verifyAnswer({ ...body, direct: "Due 2031-01-01." }, d).ok).toBe(false);
    expect(verifyAnswer({ ...body, evidence: [...body.evidence, { key: "R:not-a-record", note: "x" }] }, d).ok).toBe(false);
    const late = { ...d, stage: { ...d.stage, daysLeft: -2 } };
    expect(verifyAnswer({ ...body, verdict: "pursue" }, late).problems.join(" ")).toMatch(/after the deadline/);
  });
});

describe("Ask: personalization", () => {
  it("different trades on the same project get different answers and never share a cached answer", async () => {
    const { sqlite, db, slugOf } = await collected();
    const d = (await loadDossier(db, (await projectBySlug(db, slugOf(RENNIE)))!, "2026-12-02"))!;
    const named = d.trades[0];
    const other = ["landscaping", "pest-control", "signage"].find((t) => !d.trades.includes(t))!;
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: [named] });
    seedOrg(sqlite, "org-b", { name: "Bravo", trades: [other] });
    const a = result(await ask(db, req(slugOf(RENNIE), "Is this a fit for our trade?")));
    const b = result(await ask(db, req(slugOf(RENNIE), "Is this a fit for our trade?", { userId: "user-b", organizationId: "org-b" })));
    expect(a.answer?.body.direct).toMatch(/^Yes/);
    expect(b.answer?.body.direct).toMatch(/^Not directly/);
    expect(b.cached).toBe(false);
    expect(a.assumptions.find((x) => x.label === "Your trades")?.source).toBe("from your company profile");
  });

  it("asks which trade when the profile has none, charges nothing, then answers with the trade the user gives", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: [] });
    const q = result(await ask(db, req(slugOf(RENNIE), "Is this a fit for us?")));
    expect(q.status).toBe("needs_clarification");
    expect(q.units).toBe(0);
    expect(q.clarification?.options.length).toBeGreaterThan(0);
    const pick = q.clarification!.options[0].value;
    const r = result(await ask(db, req(slugOf(RENNIE), "Is this a fit for us?", { override: { trades: [pick] } })));
    expect(r.status).toBe("answered");
    expect(r.assumptions.find((x) => x.label === "Your trades")).toMatchObject({ value: pick, source: "you set this" });
  });

  it("a trade named in the question overrides the profile for that question", () => {
    const i = interpret("Is this a fit for an electrical subcontractor?");
    expect(i.trades).toContain("electrical");
    expect(i.role).toBe("sub");
  });
});

describe("Ask: organization isolation, cache, allowance", () => {
  it("one company's context, answers and feedback never reach another company", async () => {
    const { sqlite, db, slugOf } = await collected();
    const d = (await loadDossier(db, (await projectBySlug(db, slugOf(RENNIE)))!, "2026-12-02"))!;
    seedOrg(sqlite, "org-a", { name: "Alpha Secret Mechanical", trades: [d.trades[0]] });
    seedOrg(sqlite, "org-b", { name: "Bravo Builders", trades: [d.trades[0]] });
    const a = result(await ask(db, req(slugOf(RENNIE), "Should we bid?")));
    const b = result(await ask(db, req(slugOf(RENNIE), "Should we bid?", { userId: "user-b", organizationId: "org-b" })));
    expect(b.cached).toBe(false);
    const bRows = sqlite.prepare("SELECT answer, context FROM intel_answers WHERE organization_id='org-b'").all() as { answer: string; context: string }[];
    expect(bRows.length).toBe(1);
    expect(JSON.stringify(bRows)).not.toContain("Alpha Secret");
    const listed = await answersForProject(db, "org-b", d.project.id);
    expect(listed.map((x) => x.id)).toEqual([b.answerId]);
    expect(await recordFeedback(db, { answerId: a.answerId, userId: "user-b", organizationId: "org-b", label: "useful" })).toEqual({ ok: false, reason: "not_found" });
    expect(await recordFeedback(db, { answerId: a.answerId, userId: "user-a", organizationId: "org-a", label: "helped_decide" })).toEqual({ ok: true });
    expect(await recordFeedback(db, { answerId: a.answerId, userId: "user-a", organizationId: "org-a", label: "nonsense" })).toEqual({ ok: false, reason: "invalid_label" });
  });

  it("the same question from the same company is reused for free until the project changes", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const first = result(await ask(db, req(slugOf(RENNIE), "What changed?")));
    const again = result(await ask(db, req(slugOf(RENNIE), "Has anything been amended?")));
    expect(again.cached).toBe(true);
    expect(again.units).toBe(0);
    const reused = sqlite.prepare("SELECT reused_answer_id, research_depth FROM intel_answers WHERE id=?").get(again.answerId);
    expect(reused).toEqual({ reused_answer_id: first.answerId, research_depth: "cached" });
  });

  it("no plan cannot ask; an exhausted allowance stops before any research", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    expect((await ask(db, req(slugOf(RENNIE), "When is it due?", { plan: "none" }))).kind).toBe("not_entitled");
    const project = (await projectBySlug(db, slugOf(RENNIE)))!;
    sqlite.prepare(`INSERT INTO intel_answers (id, organization_id, user_id, project_id, project_version, question, intent, interpretation, context, context_hash,
      cache_key, steps, answer, quality, status, research_depth, charged_units, created_at) VALUES ('x','org-a','user-a',?,1,'q','deadline','{}','{}','h','k','[]','{}','{}','answered','standard',?,?)`)
      .run(project.id, ASK_ALLOWANCE.trial, NOW().toISOString());
    const r = await ask(db, req(slugOf(RENNIE), "Is this worth pursuing?", { plan: "trial" }));
    expect(r.kind).toBe("limit_reached");
    expect(askPlanOf({ paid: true })).toBe("paid");
    expect(askPlanOf({ hasTradeAccess: true })).toBe("trial");
    expect(askPlanOf({})).toBe("none");
    expect(monthStart(new Date("2026-12-02T15:00:00Z"))).toBe("2026-12-01T05:00:00.000Z");
    expect(monthStart(new Date("2026-07-15T15:00:00Z"))).toBe("2026-07-01T04:00:00.000Z");
  });
});

describe("Ask: live site records (deep)", () => {
  it("looks up the named address, reports permits as 'at the same address', cites them, charges the deep rate", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["general-contracting"] });
    const calls: string[] = [];
    const report = {
      parseError: null,
      resolution: { status: "resolved", street: "DUNDAS ST", points: [] },
      sources: [{ id: "toronto-permits-active", ok: true, rows: 1, total: 1, truncated: false, ms: 10, calls: 3, error: null }],
      projects: [{
        key: "25 111111", open: true, firstDate: "2025-03-01", lastDate: "2026-06-01", permits: [], valueCad: null, unitsCreated: null, trades: [],
        lead: { evidenceId: "toronto-permits-active:42", permitNum: "25 111111 BLD", filedAddress: "674 DUNDAS ST W", statusNative: "Permit Issued", work: "Interior Alterations", description: "Renovate community space" },
      }],
      applications: [],
    } as unknown as PropertyReport;
    const r = result(await ask(db, req(slugOf(DUNDAS), "Are there permits at this site?", {
      lookup: async (q: string) => { calls.push(q); return report; },
    })));
    expect(calls.length).toBeGreaterThan(0);
    expect(calls[0]).toMatch(/674 Dundas/i);
    expect(r.status).toBe("answered");
    expect(r.units).toBe(2);
    expect(r.answer?.body.direct).toMatch(/At 674 Dundas/i);
    expect(r.answer?.evidence.some((e) => e.key === "L:toronto-permits-active:42" && e.kind === "lookup")).toBe(true);
    expect(r.answer?.body.implication).toMatch(/suggestions, not confirmed/);
    const row = sqlite.prepare("SELECT research_depth, external_calls FROM intel_answers WHERE id=?").get(r.answerId);
    expect(row).toEqual({ research_depth: "deep", external_calls: 3 });
  });

  it("a City outage during the lookup is reported, not charged", async () => {
    const { sqlite, db, slugOf } = await collected();
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["general-contracting"] });
    const r = result(await ask(db, req(slugOf(DUNDAS), "Any building permits at this address?", { lookup: async () => { throw new Error("City API down"); } })));
    expect(r.answer?.body.direct).toMatch(/not checked/);
    expect(r.units).toBe(0);
  });
});

describe("Ask: question routing", () => {
  it.each([
    ["Should we bid on this?", "worth_pursuing"],
    ["Is it worth chasing?", "worth_pursuing"],
    ["What are the odds we win?", "win_chance"],
    ["What are our chances?", "win_chance"],
    ["What's the City's budget?", "budget"],
    ["Is there an engineer's estimate?", "budget"],
    ["Who else is bidding?", "competitors"],
    ["Who decides?", "decision_maker"],
    ["Has it been amended?", "what_changed"],
    ["Any addenda since last week?", "what_changed"],
    ["Can we even bid on this?", "disqualifiers"],
    ["What insurance and bonding do they want?", "disqualifiers"],
    ["What questions should I ask before quoting?", "questions_before_quoting"],
    ["Which trades could I partner with?", "additional_trades"],
    ["Who usually wins this division's work?", "buyer_history"],
    ["What did similar contracts go for?", "comparable_value"],
    ["Is this connected to an earlier roster?", "related_projects"],
    ["Are there building permits at this address?", "site_records"],
    ["When is it due?", "deadline"],
    ["What's missing from the posting?", "missing_info"],
    ["Is this a match for my company?", "scope_fit"],
  ])("%s -> %s", (q, intent) => {
    expect(interpret(q).intent).toBe(intent);
  });
});
