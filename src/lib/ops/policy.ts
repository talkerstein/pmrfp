// Permission rules for agent work. Deny by default.
//
// Three kinds of action:
//   safe    read / draft / test: allowed when the task's scope lists them.
//   gated   anything that touches customers, production, money or data:
//           needs a human approval for this exact task, action and content.
//   never   an agent changing its own permissions or rules: always refused.

import { createHash } from "node:crypto";

export const SAFE_ACTIONS = ["read", "draft", "test"] as const;
export const GATED_ACTIONS = [
  "staging_write",
  "customer_message",
  "publish",
  "production_deploy",
  "production_write",
  "spend",
  "billing_change",
  "delete",
] as const;
export const NEVER_ACTIONS = ["permission_change"] as const;

export type Action =
  | (typeof SAFE_ACTIONS)[number]
  | (typeof GATED_ACTIONS)[number]
  | (typeof NEVER_ACTIONS)[number];

export type Approval = {
  approval_id: string;
  task_id: string;
  action: Action;
  /** Hash of the exact content approved. Changed content needs a new approval. */
  content_hash: string;
  reason: string;
  requested_by: string;
  expires_at: number;
  status: "pending" | "approved" | "rejected";
  decided_by: string | null;
  decided_at: number | null;
};

export type Decision = { allowed: true } | { allowed: false; reason: string };

export function contentHash(content: unknown): string {
  return createHash("sha256").update(JSON.stringify(content ?? null)).digest("hex");
}

/** People are written "human:<name>". Agents can never be the approver. */
export function isHuman(actor: string): boolean {
  return /^human:[\w.-]+$/.test(actor);
}

export function checkAction(input: {
  taskId: string;
  allowedActions: readonly string[];
  action: Action;
  contentHash: string;
  approvals: readonly Approval[];
  now: number;
  killSwitch: boolean;
}): Decision {
  const { action } = input;
  if (input.killSwitch) return { allowed: false, reason: "kill_switch_on" };
  if ((NEVER_ACTIONS as readonly string[]).includes(action)) return { allowed: false, reason: "never_allowed" };

  if ((SAFE_ACTIONS as readonly string[]).includes(action)) {
    return input.allowedActions.includes(action)
      ? { allowed: true }
      : { allowed: false, reason: "outside_task_scope" };
  }

  if (!(GATED_ACTIONS as readonly string[]).includes(action)) return { allowed: false, reason: "unknown_action" };

  const matching = input.approvals.filter((a) => a.task_id === input.taskId && a.action === action);
  if (matching.length === 0) return { allowed: false, reason: "no_approval" };
  const sameContent = matching.filter((a) => a.content_hash === input.contentHash);
  if (sameContent.length === 0) return { allowed: false, reason: "content_changed_since_approval" };
  const approved = sameContent.filter((a) => a.status === "approved" && a.decided_by && isHuman(a.decided_by));
  if (approved.length === 0) return { allowed: false, reason: "approval_not_granted" };
  if (!approved.some((a) => a.expires_at > input.now)) return { allowed: false, reason: "approval_expired" };
  return { allowed: true };
}
