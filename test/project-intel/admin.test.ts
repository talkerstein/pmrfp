import { describe, expect, it } from "vitest";
import { collectSource } from "@/lib/project-intel/collect/run";
import { TORONTO_AWARDS, TORONTO_SOLICITATIONS, SOURCE_REGISTRY, registryCounts } from "@/lib/project-intel/sources/registry";
import { ask } from "@/lib/project-intel/ask/engine";
import { recordFeedback } from "@/lib/project-intel/ask/feedback";
import { intelAdminSummary } from "@/lib/project-intel/admin";
import { lastCheckedAt } from "@/lib/project-intel/store";
import { AW_ID, SOL_ID, fakeCkan, loadFixture, noSleep, seedOrg, sqliteD1, steppingClock } from "./helpers";

describe("admin read-out", () => {
  it("counts records, links, usage and cost per useful answer from real activity", async () => {
    const { sqlite, db } = sqliteD1();
    const ckan = fakeCkan({ [SOL_ID]: { data: loadFixture("toronto-solicitations"), version: "2026-12-02T07:00:00" }, [AW_ID]: { data: loadFixture("toronto-awards"), version: "2026-12-02T07:05:00" } });
    const deps = { db, fetchImpl: ckan.fetch, sleep: noSleep, now: steppingClock("2026-12-02T12:00:00Z"), pageSize: 50 };
    await collectSource(TORONTO_AWARDS, deps);
    await collectSource(TORONTO_SOLICITATIONS, deps);
    seedOrg(sqlite, "org-a", { name: "Alpha", trades: ["electrical"] });
    const slug = (sqlite.prepare("SELECT p.slug FROM intel_projects p JOIN intel_records r ON r.id=p.primary_record_id WHERE r.reference='5799155325'").get() as { slug: string }).slug;
    const now = () => new Date("2026-12-02T15:00:00Z");
    const a = await ask(db, { slug, question: "When is it due?", userId: "u", organizationId: "org-a", plan: "paid", now });
    await ask(db, { slug, question: "What's the budget?", userId: "u", organizationId: "org-a", plan: "paid", now });
    if (a.kind !== "result") throw new Error(a.kind);
    await recordFeedback(db, { answerId: a.answerId, userId: "u", organizationId: "org-a", label: "useful", now: now() });
    const s = await intelAdminSummary(db, "2026-11-01T00:00:00Z");
    expect(s.projects).toBeGreaterThan(50);
    expect(s.records.find((r) => r.kind === "award")?.n).toBeGreaterThan(50);
    expect(s.usage).toEqual([expect.objectContaining({ organizationId: "org-a", questions: 2, answered: 1, limited: 1, units: 1, useful: 1 })]);
    expect(s.totals.costPerUseful).toBe(1);
  });

  it("calls only the two Toronto sources integrated, the ones with a production run (Dec 3)", () => {
    // Adding a source here needs real rows in production intel_source_state first.
    expect(SOURCE_REGISTRY.filter((s) => s.status === "integrated").map((s) => s.id).sort()).toEqual(["toronto-bids-awards", "toronto-bids-solicitations"]);
    expect(registryCounts().integrated).toBe(2);
    expect(SOURCE_REGISTRY.filter((s) => s.status === "tested").map((s) => s.id)).not.toContain("toronto-bids-solicitations");
    for (const s of SOURCE_REGISTRY.filter((x) => x.status === "blocked")) expect(s.note ?? s.gaps.join(" ")).toBeTruthy();
  });
});

describe("last checked date", () => {
  const base = { lastSuccessAt: "2026-12-04T23:26:00Z", lastAttemptAt: "2026-12-05T23:25:00Z" };
  it("uses the latest clean check when the publisher's data was unchanged", () => {
    expect(lastCheckedAt({ status: "ok", ...base })).toBe("2026-12-05T23:25:00Z");
  });
  it("falls back to the last success when the latest attempt did not finish cleanly", () => {
    for (const status of ["error", "partial", "review", "running", "blocked"] as const) expect(lastCheckedAt({ status, ...base })).toBe("2026-12-04T23:26:00Z");
  });
  it("shows nothing before a first success", () => {
    expect(lastCheckedAt({ status: "ok", lastSuccessAt: null, lastAttemptAt: "2026-12-05T23:25:00Z" })).toBeNull();
    expect(lastCheckedAt(undefined)).toBeNull();
  });
});
