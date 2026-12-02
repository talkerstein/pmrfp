import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { agentsByWorkflow, parseRegistry, validateRegistry, WORKFLOWS } from "./registry";
import { OpsError, OpsRuntime, type TaskPacket, validatePacket } from "./runtime";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const registry = parseRegistry(readFileSync(`${root}ops/agents/registry.yaml`, "utf8"));
const agentIds = new Set(registry.agents.map((a) => a.id));
const p0: TaskPacket[] = JSON.parse(readFileSync(`${root}ops/tasks/p0.json`, "utf8")).tasks;

const FOUNDER = "human:founder";

function packet(over: Partial<TaskPacket> = {}): TaskPacket {
  return {
    task_id: "T-1",
    owner: "CXO-00",
    executor: "CX-01",
    reviewers: ["ENG-02"],
    objective: "Test task",
    evidence_refs: [],
    scope: { environment: "staging", allowed_actions: ["read", "draft", "test"] },
    dependencies: [],
    acceptance: ["It works"],
    metric: null,
    baseline: null,
    target: null,
    budget: { max_runs: 2, max_runtime_seconds: 600 },
    approval_required_for: ["customer_message"],
    idempotency_key: "t-1",
    ...over,
  };
}

function setup(over: Partial<TaskPacket> = {}) {
  const clock = { t: 1_000_000 };
  const rt = new OpsRuntime(() => clock.t, agentIds);
  const p = packet(over);
  rt.enqueue(p, "CEO-00");
  rt.transition(p.task_id, "triaged", "CEO-00");
  rt.transition(p.task_id, "approved_for_scope", FOUNDER);
  rt.transition(p.task_id, "queued", "CEO-00");
  return { rt, clock, p };
}

function code(fn: () => unknown): string {
  try {
    fn();
  } catch (e) {
    return e instanceof OpsError ? e.code : `other:${String(e)}`;
  }
  return "no_error";
}

describe("agent registry", () => {
  it("holds 50 sound roles: 10 executives and 40 specialists, off by default", () => {
    expect(validateRegistry(registry)).toEqual([]);
    expect(registry.agents).toHaveLength(50);
    expect(registry.agents.filter((a) => a.kind === "executive")).toHaveLength(10);
    expect(registry.status).toBe("proposed_not_deployed");
    expect(registry.defaults.enabled).toBe("false");
  });

  it("places every role in exactly one of the five workflows", () => {
    const groups = agentsByWorkflow(registry);
    expect(Object.keys(groups)).toEqual([...WORKFLOWS]);
    expect(Object.values(groups).reduce((n, g) => n + g.length, 0)).toBe(50);
    for (const w of WORKFLOWS) expect(groups[w].length).toBeGreaterThan(0);
  });
});

describe("the ten P0 tasks", () => {
  it("are valid packets owned by real roles, in read or draft mode only", () => {
    expect(p0).toHaveLength(10);
    const ids = new Set(p0.map((t) => t.task_id));
    for (const t of p0) {
      expect(validatePacket(t, agentIds), t.task_id).toEqual([]);
      const safe = t.scope.environment === "production" ? ["read", "draft"] : ["read", "draft", "test"];
      for (const a of t.scope.allowed_actions) expect(safe, t.task_id).toContain(a);
      for (const d of t.dependencies) expect(ids.has(d), `${t.task_id} -> ${d}`).toBe(true);
    }
    expect(new Set(p0.map((t) => t.idempotency_key)).size).toBe(10);
  });

  it("load into the queue and run in dependency order", () => {
    const rt = new OpsRuntime(() => 0, agentIds);
    for (const t of p0) {
      rt.enqueue(t, "CEO-00");
      rt.transition(t.task_id, "triaged", "CEO-00");
      rt.transition(t.task_id, "approved_for_scope", FOUNDER);
      rt.transition(t.task_id, "queued", "CEO-00");
    }
    const first = rt.lease("w1");
    expect(first).not.toBeNull();
    expect(first!.task.packet.dependencies).toEqual([]);
    const waiting = p0.filter((t) => t.dependencies.length > 0).map((t) => t.task_id);
    let next = rt.lease("w1");
    while (next) {
      expect(waiting).not.toContain(next.task.packet.task_id);
      next = rt.lease("w1");
    }
  });
});

describe("queue", () => {
  it("returns the first task when the same trigger arrives twice", () => {
    const { rt, p } = setup();
    const again = rt.enqueue({ ...p, task_id: "T-other" }, "CEO-00");
    expect(again.duplicate).toBe(true);
    expect(again.task.packet.task_id).toBe("T-1");
    expect(rt.list()).toHaveLength(1);
  });

  it("refuses bad packets and illegal state jumps", () => {
    const rt = new OpsRuntime(() => 0, agentIds);
    expect(code(() => rt.enqueue(packet({ reviewers: ["CX-01"] }), "CEO-00"))).toBe("invalid_packet");
    expect(code(() => rt.enqueue(packet({ executor: "NOPE-99" }), "CEO-00"))).toBe("invalid_packet");
    rt.enqueue(packet(), "CEO-00");
    expect(code(() => rt.transition("T-1", "queued", "CEO-00"))).toBe("illegal_transition");
    rt.transition("T-1", "triaged", "CEO-00");
    expect(code(() => rt.transition("T-1", "approved_for_scope", "CEO-00"))).toBe("human_required");
  });

  it("gives a task to one worker at a time", () => {
    const { rt } = setup();
    expect(rt.lease("w1")).not.toBeNull();
    expect(rt.lease("w2")).toBeNull();
  });

  it("holds a task until its dependencies are accepted", () => {
    const { rt } = setup();
    rt.enqueue(packet({ task_id: "T-2", idempotency_key: "t-2", dependencies: ["T-1"], priority: 9 }), "CEO-00");
    rt.transition("T-2", "triaged", "CEO-00");
    rt.transition("T-2", "approved_for_scope", FOUNDER);
    rt.transition("T-2", "queued", "CEO-00");
    const run = rt.lease("w1")!;
    expect(run.task.packet.task_id).toBe("T-1");
    rt.completeRun("T-1", run.run_id, {
      status: "needs_review",
      acceptance_results: [{ criterion: "It works", passed: true, evidence_ref: "test/log-1" }],
    });
    expect(rt.lease("w1")).toBeNull();
    rt.review("T-1", "ENG-02", "accept");
    expect(rt.lease("w1")!.task.packet.task_id).toBe("T-2");
  });

  it("stops retrying after the run budget and parks the task for a person", () => {
    const { rt } = setup();
    const a = rt.lease("w1")!;
    expect(rt.completeRun("T-1", a.run_id, { status: "failed" }).state).toBe("queued");
    const b = rt.lease("w1")!;
    const done = rt.completeRun("T-1", b.run_id, { status: "failed" });
    expect(done.state).toBe("failed");
    expect(done.dead_letter).toBe(true);
    expect(rt.lease("w1")).toBeNull();
  });

  it("takes back a run that goes past its time limit and rejects its late report", () => {
    const { rt, clock } = setup();
    const a = rt.lease("w1")!;
    clock.t += 601_000;
    expect(code(() => rt.completeRun("T-1", a.run_id, { status: "needs_review" }))).toBe("lease_expired");
    expect(rt.get("T-1").state).toBe("queued");
    expect(rt.get("T-1").runs).toBe(1);
  });

  it("closes a task with nothing to do", () => {
    const { rt } = setup();
    const a = rt.lease("w1")!;
    expect(rt.completeRun("T-1", a.run_id, { status: "no_op" }).state).toBe("closed");
  });
});

describe("review", () => {
  it("never lets work be accepted by its own author or without evidence", () => {
    const { rt } = setup();
    const a = rt.lease("w1")!;
    rt.completeRun("T-1", a.run_id, { status: "needs_review", artifacts: ["a plan"] });
    expect(code(() => rt.transition("T-1", "accepted", "CEO-00"))).toBe("use_review");
    expect(code(() => rt.review("T-1", "CX-01", "accept"))).toBe("self_review");
    expect(code(() => rt.review("T-1", "MKT-01", "accept"))).toBe("not_a_reviewer");
    expect(code(() => rt.review("T-1", "ENG-02", "accept"))).toBe("acceptance_not_met");
    expect(rt.get("T-1").state).toBe("needs_review");
  });
});

describe("actions and approvals", () => {
  const email = { to: "someone@example.com", body: "Hello" };

  it("runs a repeated action once", () => {
    const { rt } = setup();
    let calls = 0;
    const act = () =>
      rt.perform({ taskId: "T-1", actor: "CX-01", action: "draft", content: { doc: 1 }, effect: () => ++calls });
    expect(act().replayed).toBe(false);
    expect(act().replayed).toBe(true);
    expect(act().result).toBe(1);
    expect(calls).toBe(1);
  });

  it("blocks an unapproved customer message and never runs it", () => {
    const { rt } = setup();
    let sent = 0;
    const send = (content: unknown) =>
      rt.perform({ taskId: "T-1", actor: "CX-01", action: "customer_message", content, effect: () => ++sent });
    expect(code(() => send(email))).toBe("no_approval");

    const apr = rt.requestApproval({
      taskId: "T-1",
      action: "customer_message",
      content: email,
      reason: "Recovery pilot",
      requestedBy: "CS-01",
      ttlSeconds: 3600,
    });
    expect(code(() => send(email))).toBe("approval_not_granted");
    expect(code(() => rt.decideApproval(apr.approval_id, "CEO-00", "approved"))).toBe("human_required");
    expect(code(() => rt.decideApproval(apr.approval_id, "CX-01", "approved"))).toBe("human_required");
    expect(sent).toBe(0);

    rt.decideApproval(apr.approval_id, FOUNDER, "approved");
    expect(code(() => send({ ...email, body: "Changed after approval" }))).toBe("content_changed_since_approval");
    expect(send(email).result).toBe(1);
    expect(send(email).replayed).toBe(true);
    expect(sent).toBe(1);
    expect(rt.audit().filter((e) => e.event === "action_blocked").length).toBe(3);
  });

  it("lets an approval run out", () => {
    const { rt, clock } = setup();
    const apr = rt.requestApproval({
      taskId: "T-1",
      action: "publish",
      content: "post",
      reason: "r",
      requestedBy: "MKT-02",
      ttlSeconds: 60,
    });
    rt.decideApproval(apr.approval_id, FOUNDER, "approved");
    clock.t += 61_000;
    const run = () => rt.perform({ taskId: "T-1", actor: "MKT-02", action: "publish", content: "post", effect: () => 1 });
    expect(code(run)).toBe("approval_expired");
  });

  it("never lets an agent change permissions, approved or not", () => {
    const { rt } = setup({ scope: { environment: "staging", allowed_actions: ["read", "permission_change"] } });
    const apr = rt.requestApproval({
      taskId: "T-1",
      action: "permission_change",
      content: "more access",
      reason: "r",
      requestedBy: "ENG-04",
      ttlSeconds: 60,
    });
    rt.decideApproval(apr.approval_id, FOUNDER, "approved");
    const run = () =>
      rt.perform({ taskId: "T-1", actor: "ENG-04", action: "permission_change", content: "more access", effect: () => 1 });
    expect(code(run)).toBe("never_allowed");
  });

  it("keeps safe actions inside the task's scope", () => {
    const { rt } = setup({ scope: { environment: "staging", allowed_actions: ["read"] } });
    const run = () => rt.perform({ taskId: "T-1", actor: "CX-01", action: "draft", content: 1, effect: () => 1 });
    expect(code(run)).toBe("outside_task_scope");
  });
});

describe("kill switch", () => {
  it("stops leasing and every action, and only a person can flip it", () => {
    const { rt } = setup();
    expect(code(() => rt.setKillSwitch(true, "CEO-00"))).toBe("human_required");
    rt.setKillSwitch(true, FOUNDER);
    expect(rt.lease("w1")).toBeNull();
    const read = () => rt.perform({ taskId: "T-1", actor: "CX-01", action: "read", content: 1, effect: () => 1 });
    expect(code(read)).toBe("kill_switch_on");
    rt.setKillSwitch(false, FOUNDER);
    expect(rt.lease("w1")).not.toBeNull();
  });
});
