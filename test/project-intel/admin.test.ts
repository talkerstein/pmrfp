import { describe, expect, it } from "vitest";
import { collectSource } from "@/lib/project-intel/collect/run";
import { TORONTO_AWARDS, TORONTO_SOLICITATIONS, SOURCE_REGISTRY, registryCounts } from "@/lib/project-intel/sources/registry";
import { ask } from "@/lib/project-intel/ask/engine";
import { recordFeedback } from "@/lib/project-intel/ask/feedback";
import { intelAdminSummary } from "@/lib/project-intel/admin";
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

  it("the registry never calls a source integrated without production evidence", () => {
    expect(registryCounts().integrated ?? 0).toBe(0);
    expect(SOURCE_REGISTRY.filter((s) => s.status === "tested").map((s) => s.id)).toEqual(
      expect.arrayContaining(["toronto-bids-solicitations", "toronto-bids-awards"]),
    );
    for (const s of SOURCE_REGISTRY.filter((x) => x.status === "blocked")) expect(s.note ?? s.gaps.join(" ")).toBeTruthy();
  });
});
