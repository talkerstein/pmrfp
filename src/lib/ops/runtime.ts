// The agent work queue: tasks, leases, bounded retries, approvals, a kill
// switch and an append-only audit trail.
//
// This is the dry-run engine. State lives in memory, the clock is passed in,
// and nothing here talks to a database, sends email or calls a model. The
// durable version stores the same records in the tables drafted in
// deploy/vps/ops-queue.sql once those exist.

import { type Action, type Approval, checkAction, contentHash, isHuman } from "./policy";

export const TASK_STATES = [
  "proposed",
  "triaged",
  "approved_for_scope",
  "queued",
  "running",
  "needs_review",
  "accepted",
  "released",
  "measured",
  "closed",
  "blocked",
  "failed",
  "rejected",
  "cancelled",
  "rolled_back",
] as const;
export type TaskState = (typeof TASK_STATES)[number];

const NEXT: Record<TaskState, readonly TaskState[]> = {
  proposed: ["triaged", "rejected", "cancelled"],
  triaged: ["approved_for_scope", "rejected", "cancelled"],
  approved_for_scope: ["queued", "cancelled"],
  queued: ["running", "blocked", "failed", "cancelled"],
  running: ["needs_review", "queued", "blocked", "failed", "closed", "cancelled"],
  needs_review: ["accepted", "queued", "rejected", "cancelled"],
  accepted: ["released", "measured", "closed"],
  released: ["measured", "rolled_back"],
  measured: ["closed"],
  blocked: ["queued", "cancelled"],
  failed: ["queued", "cancelled"],
  rolled_back: ["closed"],
  closed: [],
  rejected: [],
  cancelled: [],
};

const DONE_FOR_DEPENDANTS: readonly TaskState[] = ["accepted", "released", "measured", "closed"];

export type TaskPacket = {
  task_id: string;
  owner: string;
  executor: string;
  reviewers: string[];
  objective: string;
  evidence_refs: string[];
  scope: { environment: "local" | "staging" | "production"; allowed_actions: string[] };
  dependencies: string[];
  acceptance: string[];
  metric: string | null;
  baseline: number | null;
  target: number | null;
  budget: { max_runs: number; max_runtime_seconds: number };
  approval_required_for: string[];
  idempotency_key: string;
  priority?: number;
};

export type RunOutput = {
  status: "needs_review" | "blocked" | "failed" | "no_op";
  findings?: { claim: string; evidence_refs: string[]; confidence: string }[];
  artifacts?: string[];
  acceptance_results?: { criterion: string; passed: boolean; evidence_ref: string | null }[];
  blockers?: string[];
  cost?: { currency: string; actual: number | null };
};

export type TaskRecord = {
  packet: TaskPacket;
  state: TaskState;
  runs: number;
  lease: { run_id: string; worker: string; expires_at: number } | null;
  last_output: RunOutput | null;
  dead_letter: boolean;
};

export type AuditEntry = {
  at: number;
  actor: string;
  event: string;
  task_id: string | null;
  detail: string;
};

export class OpsError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

export class OpsRuntime {
  private tasks = new Map<string, TaskRecord>();
  private byKey = new Map<string, string>();
  private approvals: Approval[] = [];
  private effects = new Map<string, unknown>();
  private log: AuditEntry[] = [];
  private killed = false;
  private seq = 0;

  constructor(
    private now: () => number,
    private knownAgents?: ReadonlySet<string>,
  ) {}

  // ---- reading ----------------------------------------------------------

  get(taskId: string): TaskRecord {
    const t = this.tasks.get(taskId);
    if (!t) throw new OpsError("unknown_task", taskId);
    return t;
  }
  list(): TaskRecord[] {
    return [...this.tasks.values()];
  }
  audit(): readonly AuditEntry[] {
    return this.log.map((e) => ({ ...e }));
  }
  pendingApprovals(): Approval[] {
    return this.approvals.filter((a) => a.status === "pending" && a.expires_at > this.now());
  }
  killSwitchOn(): boolean {
    return this.killed;
  }

  // ---- tasks ------------------------------------------------------------

  /** Adds a task. The same idempotency key twice returns the first task. */
  enqueue(packet: TaskPacket, actor: string): { task: TaskRecord; duplicate: boolean } {
    const existing = this.byKey.get(packet.idempotency_key);
    if (existing) return { task: this.get(existing), duplicate: true };
    const problems = validatePacket(packet, this.knownAgents);
    if (problems.length) throw new OpsError("invalid_packet", problems.join("; "));
    if (this.tasks.has(packet.task_id)) throw new OpsError("duplicate_task_id", packet.task_id);
    const task: TaskRecord = {
      packet,
      state: "proposed",
      runs: 0,
      lease: null,
      last_output: null,
      dead_letter: false,
    };
    this.tasks.set(packet.task_id, task);
    this.byKey.set(packet.idempotency_key, packet.task_id);
    this.record(actor, "task_proposed", packet.task_id, packet.objective);
    return { task, duplicate: false };
  }

  /** Moves a task along the state machine. Illegal moves throw. */
  transition(taskId: string, to: TaskState, actor: string, note = ""): TaskRecord {
    const task = this.get(taskId);
    if (!NEXT[task.state].includes(to)) {
      throw new OpsError("illegal_transition", `${task.state} -> ${to}`);
    }
    if (to === "approved_for_scope" && !isHuman(actor)) {
      throw new OpsError("human_required", "only a person can approve a task's scope");
    }
    if (to === "accepted") throw new OpsError("use_review", "accept through review()");
    if (to === "running") throw new OpsError("use_lease", "start work through lease()");
    task.state = to;
    task.lease = null;
    this.record(actor, `task_${to}`, taskId, note);
    return task;
  }

  /**
   * Hands the next ready task to a worker. One worker holds a task at a time;
   * a lease that runs past its time limit is taken back and counts as a run.
   */
  lease(worker: string): { task: TaskRecord; run_id: string } | null {
    if (this.killed) return null;
    this.reclaimExpired();
    const ready = this.list()
      .filter((t) => t.state === "queued")
      .filter((t) => t.packet.dependencies.every((d) => DONE_FOR_DEPENDANTS.includes(this.get(d).state)))
      .sort((a, b) => (b.packet.priority ?? 0) - (a.packet.priority ?? 0));
    const task = ready[0];
    if (!task) return null;
    if (task.runs >= task.packet.budget.max_runs) {
      this.deadLetter(task, "run_budget_spent");
      return this.lease(worker);
    }
    task.runs += 1;
    const run_id = `RUN-${++this.seq}`;
    task.lease = { run_id, worker, expires_at: this.now() + task.packet.budget.max_runtime_seconds * 1000 };
    task.state = "running";
    this.record(worker, "run_started", task.packet.task_id, run_id);
    return { task, run_id };
  }

  /** Records what a run produced. Only the current lease holder may report. */
  completeRun(taskId: string, runId: string, output: RunOutput): TaskRecord {
    const task = this.get(taskId);
    const lease = task.lease;
    if (task.state !== "running" || !lease || lease.run_id !== runId) throw new OpsError("no_lease", runId);
    if (lease.expires_at <= this.now()) {
      this.reclaimExpired();
      throw new OpsError("lease_expired", runId);
    }
    task.last_output = output;
    task.lease = null;
    const actor = task.packet.executor;
    if (output.status === "needs_review") task.state = "needs_review";
    else if (output.status === "no_op") task.state = "closed";
    else if (output.status === "blocked") task.state = "blocked";
    else if (task.runs >= task.packet.budget.max_runs) this.deadLetter(task, "retries_spent");
    else task.state = "queued";
    this.record(actor, `run_${output.status}`, taskId, runId);
    return task;
  }

  /**
   * A reviewer accepts or sends back finished work. The reviewer cannot be the
   * agent that did the work, and acceptance needs every criterion passed with
   * evidence attached. A plan or a draft alone is not acceptance.
   */
  review(taskId: string, reviewer: string, verdict: "accept" | "rework" | "reject"): TaskRecord {
    const task = this.get(taskId);
    if (task.state !== "needs_review") throw new OpsError("not_in_review", task.state);
    if (reviewer === task.packet.executor) throw new OpsError("self_review", reviewer);
    if (!task.packet.reviewers.includes(reviewer) && !isHuman(reviewer)) {
      throw new OpsError("not_a_reviewer", reviewer);
    }
    if (verdict === "accept") {
      const results = task.last_output?.acceptance_results ?? [];
      const missing = task.packet.acceptance.filter(
        (c) => !results.some((r) => r.criterion === c && r.passed && r.evidence_ref),
      );
      if (missing.length) throw new OpsError("acceptance_not_met", missing.join("; "));
      task.state = "accepted";
    } else if (verdict === "rework") {
      if (task.runs >= task.packet.budget.max_runs) this.deadLetter(task, "retries_spent");
      else task.state = "queued";
    } else {
      task.state = "rejected";
    }
    this.record(reviewer, `review_${verdict}`, taskId, "");
    return task;
  }

  // ---- approvals and side effects --------------------------------------

  requestApproval(input: {
    taskId: string;
    action: Action;
    content: unknown;
    reason: string;
    requestedBy: string;
    ttlSeconds: number;
  }): Approval {
    this.get(input.taskId);
    const approval: Approval = {
      approval_id: `APR-${++this.seq}`,
      task_id: input.taskId,
      action: input.action,
      content_hash: contentHash(input.content),
      reason: input.reason,
      requested_by: input.requestedBy,
      expires_at: this.now() + input.ttlSeconds * 1000,
      status: "pending",
      decided_by: null,
      decided_at: null,
    };
    this.approvals.push(approval);
    this.record(input.requestedBy, "approval_requested", input.taskId, `${approval.approval_id} ${input.action}`);
    return approval;
  }

  /** Only a person can decide, and only while the request is still open. */
  decideApproval(approvalId: string, decider: string, decision: "approved" | "rejected"): Approval {
    const approval = this.approvals.find((a) => a.approval_id === approvalId);
    if (!approval) throw new OpsError("unknown_approval", approvalId);
    if (!isHuman(decider)) throw new OpsError("human_required", decider);
    if (approval.status !== "pending") throw new OpsError("already_decided", approvalId);
    if (approval.expires_at <= this.now()) throw new OpsError("approval_expired", approvalId);
    approval.status = decision;
    approval.decided_by = decider;
    approval.decided_at = this.now();
    this.record(decider, `approval_${decision}`, approval.task_id, approvalId);
    return approval;
  }

  /**
   * The only door for doing something. Checks the rules, then runs `effect`
   * at most once per task + action + content, however many times it is asked.
   * A refused action is logged and throws; `effect` is never called.
   */
  perform<T>(input: { taskId: string; actor: string; action: Action; content: unknown; effect: () => T }): {
    result: T;
    replayed: boolean;
  } {
    const task = this.get(input.taskId);
    const hash = contentHash(input.content);
    const decision = checkAction({
      taskId: input.taskId,
      allowedActions: task.packet.scope.allowed_actions,
      action: input.action,
      contentHash: hash,
      approvals: this.approvals,
      now: this.now(),
      killSwitch: this.killed,
    });
    if (!decision.allowed) {
      this.record(input.actor, "action_blocked", input.taskId, `${input.action}: ${decision.reason}`);
      throw new OpsError(decision.reason, `${input.action} blocked: ${decision.reason}`);
    }
    const key = `${task.packet.idempotency_key}|${input.action}|${hash}`;
    if (this.effects.has(key)) {
      this.record(input.actor, "action_replayed", input.taskId, input.action);
      return { result: this.effects.get(key) as T, replayed: true };
    }
    const result = input.effect();
    this.effects.set(key, result);
    this.record(input.actor, "action_done", input.taskId, input.action);
    return { result, replayed: false };
  }

  /** Stops all leasing and all actions. Only a person can flip it. */
  setKillSwitch(on: boolean, actor: string): void {
    if (!isHuman(actor)) throw new OpsError("human_required", actor);
    this.killed = on;
    this.record(actor, on ? "kill_switch_on" : "kill_switch_off", null, "");
  }

  // ---- internals --------------------------------------------------------

  private reclaimExpired(): void {
    for (const task of this.tasks.values()) {
      if (task.state === "running" && task.lease && task.lease.expires_at <= this.now()) {
        const run = task.lease.run_id;
        task.lease = null;
        if (task.runs >= task.packet.budget.max_runs) this.deadLetter(task, "timed_out");
        else task.state = "queued";
        this.record("system", "run_timed_out", task.packet.task_id, run);
      }
    }
  }

  private deadLetter(task: TaskRecord, why: string): void {
    task.state = "failed";
    task.dead_letter = true;
    task.lease = null;
    this.record("system", "dead_letter", task.packet.task_id, why);
  }

  private record(actor: string, event: string, taskId: string | null, detail: string): void {
    this.log.push({ at: this.now(), actor, event, task_id: taskId, detail });
  }
}

export function validatePacket(p: TaskPacket, knownAgents?: ReadonlySet<string>): string[] {
  const problems: string[] = [];
  if (!p.task_id) problems.push("task_id missing");
  if (!p.objective) problems.push("objective missing");
  if (!p.idempotency_key) problems.push("idempotency_key missing");
  if (!p.acceptance?.length) problems.push("no acceptance criteria");
  if (!(p.budget?.max_runs >= 1) || !(p.budget?.max_runtime_seconds >= 1)) problems.push("budget not set");
  if (!p.reviewers?.length) problems.push("no reviewer");
  if (p.reviewers?.includes(p.executor)) problems.push("executor cannot review its own work");
  if (!p.scope?.allowed_actions?.length) problems.push("scope has no allowed actions");
  if (knownAgents) {
    for (const id of [p.owner, p.executor, ...(p.reviewers ?? [])]) {
      if (!knownAgents.has(id)) problems.push(`unknown agent ${id}`);
    }
  }
  return problems;
}
