-- DRAFT for Dev, 2026-12-01. Not applied. Nothing in the app reads or writes
-- these tables yet: src/lib/ops/runtime.ts runs in memory only. Apply by hand
-- to the production application D1 database only after Rishon says to turn
-- the agent queue on.
--
-- Four tables for the internal agent work queue: tasks, approvals, the
-- append-only activity log, and a one-row settings table for the kill switch.
-- They hold internal work records only. Do not store customer personal data,
-- message bodies or secrets in them; store references (ids, file paths).
--
-- Additive only: four new tables, no change to any existing table or row.
-- Rollback: DROP TABLE ops_audit; DROP TABLE ops_approvals; DROP TABLE ops_tasks;
--           DROP TABLE ops_settings;
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway. The Supabase recovery
-- copy gets no matching tables.

CREATE TABLE IF NOT EXISTS ops_tasks (
  task_id TEXT NOT NULL PRIMARY KEY CHECK (length(task_id) BETWEEN 1 AND 64),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  owner TEXT NOT NULL,
  executor TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'proposed' CHECK (state IN (
    'proposed','triaged','approved_for_scope','queued','running','needs_review',
    'accepted','released','measured','closed','blocked','failed','rejected',
    'cancelled','rolled_back')),
  priority INTEGER NOT NULL DEFAULT 0,
  packet TEXT NOT NULL CHECK (json_valid(packet)),
  runs INTEGER NOT NULL DEFAULT 0 CHECK (runs >= 0),
  max_runs INTEGER NOT NULL CHECK (max_runs >= 1),
  lease_run_id TEXT,
  lease_worker TEXT,
  lease_expires_at TEXT,
  last_output TEXT CHECK (last_output IS NULL OR json_valid(last_output)),
  dead_letter INTEGER NOT NULL DEFAULT 0 CHECK (dead_letter IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ops_tasks_state_idx ON ops_tasks(state, priority DESC);

CREATE TABLE IF NOT EXISTS ops_approvals (
  approval_id TEXT NOT NULL PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES ops_tasks(task_id),
  action TEXT NOT NULL,
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 64),
  reason TEXT NOT NULL CHECK (length(reason) <= 1000),
  requested_by TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by TEXT CHECK (decided_by IS NULL OR decided_by LIKE 'human:%'),
  decided_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ops_approvals_task_idx ON ops_approvals(task_id, action);

-- Append-only: the application must never UPDATE or DELETE rows here.
CREATE TABLE IF NOT EXISTS ops_audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  event TEXT NOT NULL,
  task_id TEXT,
  detail TEXT NOT NULL DEFAULT '' CHECK (length(detail) <= 1000)
);
CREATE INDEX IF NOT EXISTS ops_audit_task_idx ON ops_audit(task_id, id);

CREATE TABLE IF NOT EXISTS ops_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  kill_switch INTEGER NOT NULL DEFAULT 1 CHECK (kill_switch IN (0,1)),
  updated_by TEXT CHECK (updated_by IS NULL OR updated_by LIKE 'human:%'),
  updated_at TEXT
);
-- Starts with the kill switch ON: nothing runs until a person turns it off.
INSERT OR IGNORE INTO ops_settings (id, kill_switch) VALUES (1, 1);
