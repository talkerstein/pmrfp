import { describe, expect, it } from "vitest";
import { collectSource } from "@/lib/project-intel/collect/run";
import { TORONTO_AWARDS, TORONTO_SOLICITATIONS } from "@/lib/project-intel/sources/registry";
import { intelReady, resetReadyCache } from "@/lib/project-intel/store";
import { AW_ID, SOL_ID, fakeCkan, loadFixture, noSleep, sqliteD1, steppingClock, type Dataset } from "./helpers";

const sol = loadFixture("toronto-solicitations");
const aw = loadFixture("toronto-awards");

function setup(start = "2026-12-02T12:00:00Z") {
  const { sqlite, db } = sqliteD1();
  const ckan = fakeCkan({ [SOL_ID]: { data: sol, version: "2026-12-02T07:00:00" }, [AW_ID]: { data: aw, version: "2026-12-02T07:05:00" } });
  const now = steppingClock(start);
  const deps = { db, fetchImpl: ckan.fetch, sleep: noSleep, now, pageSize: 50 };
  return { sqlite, db, ckan, deps, now };
}

const count = (sqlite: ReturnType<typeof sqliteD1>["sqlite"], sql: string, ...p: (string | number)[]) =>
  Number((sqlite.prepare(sql).get(...p) as { n: number }).n);

function withRow(data: Dataset, doc: string, patch: Record<string, unknown>): Dataset {
  // The newest row for a document wins; patch that one.
  const last = [...data.records].reverse().find((r) => r["Document Number"] === doc);
  return { ...data, records: data.records.map((r) => (r === last ? { ...r, ...patch } : r)) };
}

describe("collector: City of Toronto, real records", () => {
  it("collects both sources end to end, drops staff contacts, and builds projects on document-number evidence only", async () => {
    const { sqlite, deps } = setup();
    const awards = await collectSource(TORONTO_AWARDS, deps);
    const sols = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(awards.outcome).toBe("complete");
    expect(sols.outcome).toBe("complete");

    const solDocs = new Set(sol.records.map((r) => r["Document Number"]).filter((d) => /^\d{10}$/.test(String(d))));
    expect(count(sqlite, "SELECT count(*) n FROM intel_records WHERE kind='opportunity'")).toBe(solDocs.size);
    expect(count(sqlite, "SELECT count(*) n FROM intel_projects")).toBe(solDocs.size);
    // Staff contact columns never reach storage.
    for (const key of ["Buyer Name", "Buyer Email", "Buyer Phone Number", "Supplier Address", "_id"]) {
      expect(count(sqlite, `SELECT count(*) n FROM intel_observations WHERE json_type(payload, '$."${key}"') IS NOT NULL`)).toBe(0);
    }
    expect(count(sqlite, "SELECT count(*) n FROM intel_observations WHERE instr(payload, 'example.test') > 0")).toBe(0);
    expect(count(sqlite, "SELECT count(*) n FROM intel_observations WHERE instr(payload, '\"postalCode\"') > 0 OR instr(payload, '\"street\"') > 0")).toBe(0);

    // The Rennie Park tender names RFSQ Doc4906085019; the City's award for that RFSQ is a confirmed prequalification link.
    const link = sqlite.prepare(`SELECT l.role, l.relation, l.method, r.native_id FROM intel_project_links l
      JOIN intel_projects p ON p.id=l.project_id JOIN intel_records r ON r.id=l.record_id
      WHERE p.slug LIKE '%-5799155325' AND l.role<>'primary'`).all() as { role: string; relation: string; method: string; native_id: string }[];
    expect(link).toContainEqual({ role: "prequalification", relation: "confirmed", method: "document_number_in_text", native_id: "4906085019" });

    // Every award link is by document number; no project gains a link by title similarity.
    const methods = sqlite.prepare("SELECT DISTINCT method FROM intel_project_links").all() as { method: string }[];
    expect(methods.map((m) => m.method).sort()).toEqual(
      expect.arrayContaining(["primary_record", "same_document_number", "document_number_in_text"]),
    );
    expect(methods.every((m) => /primary_record|document_number|later_document/.test(m.method))).toBe(true);
    const awardLinks = count(sqlite, "SELECT count(*) n FROM intel_project_links WHERE role='award'");
    const both = [...solDocs].filter((d) => aw.records.some((a) => a["Document Number"] === d)).length;
    expect(awardLinks).toBe(both);
  });

  it("skips an unchanged resource version without fetching rows, and a re-read of the same data changes nothing", async () => {
    const { sqlite, deps, ckan } = setup();
    await collectSource(TORONTO_SOLICITATIONS, deps);
    const before = ckan.calls.length;
    const again = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(again.outcome).toBe("skipped_unchanged");
    expect(ckan.calls.length - before).toBe(1); // resource_show only

    // Same rows under a new version (publisher reload): duplicate-document rows must not flip-flop.
    ckan.publish(SOL_ID, sol, "2026-12-03T07:00:00");
    const reload = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(reload.outcome).toBe("complete");
    expect(reload.changed).toBe(0);
    expect(reload.supersededVariants).toBeGreaterThan(0);
    expect(count(sqlite, "SELECT count(*) n FROM intel_record_changes WHERE observed_at > ?", "2026-12-02T12:00:30Z")).toBe(0);
  });

  it("turns a deadline amendment into a field change, a new project version, a material event, stale answers and one notice per follower", async () => {
    const { sqlite, db, deps, ckan } = setup();
    await collectSource(TORONTO_AWARDS, deps);
    await collectSource(TORONTO_SOLICITATIONS, deps);
    const project = sqlite.prepare("SELECT id, slug, version FROM intel_projects WHERE slug LIKE '%-5799155325'").get() as { id: string; slug: string; version: number };
    sqlite.exec(`INSERT INTO users_profile VALUES ('u1','u1@example.test','trade','active','Pat');
      INSERT INTO intel_follows VALUES ('u1','org1','${project.id}','2026-12-02T12:00:00Z',${project.version},'2026-12-02T12:00:00Z');
      INSERT INTO intel_answers (id,organization_id,user_id,project_id,project_version,question,intent,interpretation,context,context_hash,cache_key,steps,answer,quality,status,research_depth,created_at)
      VALUES ('a1','org1','u1','${project.id}',${project.version},'Is it worth bidding?','worth_pursuing','{}','{}','h','k','[]','{}','{}','answered','standard','2026-12-02T12:00:00Z');`);

    ckan.publish(SOL_ID, withRow(sol, "5799155325", { "Submission Deadline": "2027-01-08" }), "2026-12-03T07:00:00");
    const run = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(run.changed).toBe(1);
    const change = sqlite.prepare(`SELECT c.field, c.old_value, c.new_value, c.material FROM intel_record_changes c
      JOIN intel_records r ON r.id=c.record_id WHERE r.native_id='5799155325' AND c.field='closes_on'`).get();
    expect(change).toEqual({ field: "closes_on", old_value: "2026-12-16", new_value: "2027-01-08", material: 1 });
    const after = sqlite.prepare("SELECT version FROM intel_projects WHERE id=?").get(project.id) as { version: number };
    expect(after.version).toBe(project.version + 1);
    const event = sqlite.prepare("SELECT kind, material, summary FROM intel_project_events WHERE project_id=? AND version=?").get(project.id, after.version);
    expect(event).toMatchObject({ kind: "deadline_changed", material: 1 });
    expect(String((event as { summary: string }).summary)).toContain("2027-01-08");
    expect(sqlite.prepare("SELECT stale_reason FROM intel_answers WHERE id='a1'").get()).toMatchObject({ stale_reason: expect.stringContaining("Deadline moved") });
    expect(count(sqlite, "SELECT count(*) n FROM notifications WHERE user_id='u1' AND type='project_update'")).toBe(1);

    // The same data again under another version: no new change, no second notice.
    ckan.publish(SOL_ID, withRow(sol, "5799155325", { "Submission Deadline": "2027-01-08" }), "2026-12-04T07:00:00");
    await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(count(sqlite, "SELECT count(*) n FROM notifications WHERE user_id='u1'")).toBe(1);
    expect(await intelReady(db)).toBe(true);
  });

  it("marks a record that left the dataset as missing, never cancelled, and records it as a non-material event", async () => {
    const { sqlite, deps, ckan } = setup();
    await collectSource(TORONTO_SOLICITATIONS, deps);
    const without = { ...sol, records: sol.records.filter((r) => r["Document Number"] !== "5885770515") };
    ckan.publish(SOL_ID, without, "2026-12-03T07:00:00");
    const run = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(run.missing).toBe(1);
    const rec = sqlite.prepare("SELECT stage, missing_since FROM intel_records WHERE native_id='5885770515'").get() as { stage: string; missing_since: string };
    expect(rec.stage).toBe("open_tender");
    expect(rec.missing_since).toBeTruthy();
    const ev = sqlite.prepare(`SELECT e.kind, e.material FROM intel_project_events e JOIN intel_projects p ON p.id=e.project_id
      WHERE p.slug LIKE '%-5885770515' AND e.kind='record_missing'`).get();
    expect(ev).toEqual({ kind: "record_missing", material: 0 });

    ckan.publish(SOL_ID, sol, "2026-12-04T07:00:00");
    await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(sqlite.prepare("SELECT missing_since FROM intel_records WHERE native_id='5885770515'").get()).toEqual({ missing_since: null });
  });

  it("stops at its time budget, saves a checkpoint, and resumes where it stopped", async () => {
    const { sqlite, deps } = setup();
    const first = await collectSource(TORONTO_AWARDS, { ...deps, pageSize: 20, timeBudgetMs: 1 });
    expect(first.outcome).toBe("partial");
    const state = sqlite.prepare("SELECT status, checkpoint FROM intel_source_state WHERE source_id=?").get(TORONTO_AWARDS.id) as { status: string; checkpoint: string };
    expect(state.status).toBe("partial");
    expect(JSON.parse(state.checkpoint).offset).toBe(20);
    let runs = 1;
    let last = first;
    while (last.outcome === "partial" && runs < 50) {
      last = await collectSource(TORONTO_AWARDS, { ...deps, pageSize: 20, timeBudgetMs: 1 });
      runs++;
    }
    expect(last.outcome).toBe("complete");
    const docs = new Set(aw.records.map((r) => r["Document Number"]));
    expect(count(sqlite, "SELECT count(*) n FROM intel_records WHERE kind='award'")).toBe(docs.size);
    expect(last.missing).toBe(0);
  });

  it("pauses for review when a required column disappears, and writes nothing", async () => {
    const { sqlite, deps, ckan } = setup();
    const drifted: Dataset = {
      fields: sol.fields.filter((f) => f.id !== "Submission Deadline"),
      records: sol.records.map(({ ["Submission Deadline"]: _drop, ...rest }) => rest),
    };
    ckan.publish(SOL_ID, drifted, "2026-12-02T08:00:00");
    const run = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(run.outcome).toBe("review");
    expect(count(sqlite, "SELECT count(*) n FROM intel_records")).toBe(0);
    expect(sqlite.prepare("SELECT kind FROM intel_review_queue").get()).toEqual({ kind: "schema_drift" });
  });

  it("blocks the source on an access restriction or a bot wall, files one review item, and stops fetching", async () => {
    for (const fail of [{ status: 403, times: 5 }, { html: "<html><title>Just a moment...</title>captcha</html>", times: 5 }]) {
      const { sqlite, deps, ckan } = setup();
      ckan.fail = fail;
      const run = await collectSource(TORONTO_SOLICITATIONS, deps);
      expect(run.outcome).toBe("blocked");
      expect(sqlite.prepare("SELECT status FROM intel_source_state").get()).toEqual({ status: "blocked" });
      ckan.fail = null;
      const calls = ckan.calls.length;
      const again = await collectSource(TORONTO_SOLICITATIONS, deps);
      expect(again.outcome).toBe("blocked");
      expect(ckan.calls.length).toBe(calls);
      expect(count(sqlite, "SELECT count(*) n FROM intel_review_queue WHERE kind='access_restricted' AND resolved_at IS NULL")).toBe(1);
    }
  });

  it("retries a server error with backoff, then counts persistent failures into the review queue", async () => {
    const { sqlite, deps, ckan } = setup();
    ckan.fail = { status: 503, times: 2 };
    const ok = await collectSource(TORONTO_SOLICITATIONS, deps);
    expect(ok.outcome).toBe("complete");
    ckan.publish(SOL_ID, sol, "2026-12-09T07:00:00");
    for (let i = 0; i < 3; i++) {
      ckan.fail = { status: 500, times: 3 };
      expect((await collectSource(TORONTO_SOLICITATIONS, deps)).outcome).toBe("error");
    }
    expect(count(sqlite, "SELECT count(*) n FROM intel_review_queue WHERE kind='persistent_failure'")).toBe(1);
  });

  it("reports the tables as not ready until the migration is applied", async () => {
    resetReadyCache();
    const { db } = sqliteD1({ schema: false });
    expect(await intelReady(db)).toBe(false);
    resetReadyCache();
  });

  it("refuses to write without the native application authority marker", async () => {
    const { sqlite, db } = sqliteD1({ authority: false });
    const ckan = fakeCkan({ [SOL_ID]: { data: sol, version: "v1" } });
    const run = await collectSource(TORONTO_SOLICITATIONS, { db, fetchImpl: ckan.fetch, sleep: noSleep, now: steppingClock("2026-12-02T12:00:00Z") });
    expect(run.outcome).toBe("error");
    expect(count(sqlite, "SELECT count(*) n FROM intel_records")).toBe(0);
  });
});
