-- DRAFT for Dev, 2026-12-02. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) before starting the
-- `project-intel` collection timer on a release that contains
-- src/lib/project-intel/.
--
-- What it adds: the project intelligence store.
--   intel_source_state    one row per registered source: checkpoint, health, review flag
--   intel_observations    raw source records as fetched (one row per distinct version)
--   intel_records         the current normalized record per source + native id
--   intel_record_changes  field-level history (amendments) between versions
--   intel_projects        one real project per row; links below say what belongs to it
--   intel_project_links   record -> project, with confirmed / suggested / conflict
--   intel_project_events  material changes per project version (what changed, why it matters)
--   intel_review_queue    persistent failures, schema drift, access restrictions, conflicts
--   intel_answers         every paid answer: question, context used, evidence, cost
--   intel_feedback        user feedback on answers
--   intel_follows         users following a project, with the version they last saw
--
-- Additive only: new tables, no change to any existing table or row. The app
-- keeps working without them (the project pages and the Ask box say
-- "not available yet" until this exists), so applying before or after the code
-- deploy is safe.
--
-- Rollback: DROP the eleven tables (nothing else references them).
--
-- Access: D1 has no role grants. Only the VPS application reaches this database
-- through the private d1-transport gateway, as for every other app table.
-- Organization scoping of private context is enforced in the queries
-- (organization_id on every answer, feedback and follow row).

CREATE TABLE IF NOT EXISTS intel_source_state (
  source_id TEXT NOT NULL PRIMARY KEY CHECK (length(source_id) BETWEEN 1 AND 80),
  status TEXT NOT NULL CHECK (status IN ('idle','running','ok','partial','error','blocked','review')),
  resource_version TEXT,
  schema_hash TEXT,
  parser_version TEXT,
  checkpoint TEXT CHECK (checkpoint IS NULL OR json_valid(checkpoint)),
  etag TEXT,
  last_modified TEXT,
  run_started_at TEXT,
  last_attempt_at TEXT,
  last_success_at TEXT,
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 500),
  last_error_at TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  rows_seen INTEGER NOT NULL DEFAULT 0,
  rows_new INTEGER NOT NULL DEFAULT 0,
  rows_changed INTEGER NOT NULL DEFAULT 0,
  rows_missing INTEGER NOT NULL DEFAULT 0,
  rows_rejected INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS intel_observations (
  id TEXT NOT NULL PRIMARY KEY,
  source_id TEXT NOT NULL,
  native_id TEXT NOT NULL CHECK (length(native_id) BETWEEN 1 AND 200),
  content_hash TEXT NOT NULL CHECK (length(content_hash) = 64),
  resource_version TEXT,
  parser_version TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  source_modified TEXT,
  payload TEXT NOT NULL CHECK (json_valid(payload) AND length(payload) <= 60000),
  UNIQUE (source_id, native_id, content_hash)
);
CREATE INDEX IF NOT EXISTS intel_observations_record_idx ON intel_observations(source_id, native_id, fetched_at);

CREATE TABLE IF NOT EXISTS intel_records (
  id TEXT NOT NULL PRIMARY KEY,
  source_id TEXT NOT NULL,
  native_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('opportunity','award','permit','planning_application','project_signal')),
  stage TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  issuer TEXT,
  issuer_key TEXT,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 400),
  reference TEXT,
  category TEXT,
  published_on TEXT,
  closes_on TEXT,
  awarded_on TEXT,
  fields TEXT NOT NULL CHECK (json_valid(fields) AND length(fields) <= 60000),
  content_hash TEXT NOT NULL,
  observation_id TEXT NOT NULL,
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  last_changed_at TEXT NOT NULL,
  missing_since TEXT,
  UNIQUE (source_id, native_id)
);
CREATE INDEX IF NOT EXISTS intel_records_issuer_idx ON intel_records(issuer_key, kind, awarded_on);
CREATE INDEX IF NOT EXISTS intel_records_reference_idx ON intel_records(reference);
CREATE INDEX IF NOT EXISTS intel_records_closes_idx ON intel_records(kind, closes_on);

CREATE TABLE IF NOT EXISTS intel_record_changes (
  id TEXT NOT NULL PRIMARY KEY,
  record_id TEXT NOT NULL,
  field TEXT NOT NULL CHECK (length(field) BETWEEN 1 AND 80),
  old_value TEXT CHECK (old_value IS NULL OR length(old_value) <= 4000),
  new_value TEXT CHECK (new_value IS NULL OR length(new_value) <= 4000),
  material INTEGER NOT NULL CHECK (material IN (0,1)),
  observed_at TEXT NOT NULL,
  observation_id TEXT NOT NULL,
  UNIQUE (record_id, field, observation_id)
);
CREATE INDEX IF NOT EXISTS intel_record_changes_record_idx ON intel_record_changes(record_id, observed_at);

CREATE TABLE IF NOT EXISTS intel_projects (
  id TEXT NOT NULL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE CHECK (length(slug) BETWEEN 3 AND 160),
  primary_record_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  region TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  version_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_material_change_at TEXT
);

CREATE TABLE IF NOT EXISTS intel_project_links (
  project_id TEXT NOT NULL,
  record_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('primary','award','prequalification','related_solicitation','site_permit','site_planning','buyer_history')),
  relation TEXT NOT NULL CHECK (relation IN ('confirmed','suggested','conflict','rejected')),
  method TEXT NOT NULL CHECK (length(method) BETWEEN 1 AND 80),
  evidence TEXT NOT NULL CHECK (json_valid(evidence) AND length(evidence) <= 4000),
  created_at TEXT NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  PRIMARY KEY (project_id, record_id, role)
);
CREATE INDEX IF NOT EXISTS intel_project_links_record_idx ON intel_project_links(record_id);

CREATE TABLE IF NOT EXISTS intel_project_events (
  id TEXT NOT NULL PRIMARY KEY,
  project_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('created','deadline_changed','scope_changed','status_changed','qualification_changed','award_published','link_added','record_missing','record_returned')),
  material INTEGER NOT NULL CHECK (material IN (0,1)),
  summary TEXT NOT NULL CHECK (length(summary) <= 500),
  detail TEXT NOT NULL CHECK (json_valid(detail) AND length(detail) <= 8000),
  created_at TEXT NOT NULL,
  UNIQUE (project_id, version, kind)
);
CREATE INDEX IF NOT EXISTS intel_project_events_project_idx ON intel_project_events(project_id, version);

CREATE TABLE IF NOT EXISTS intel_review_queue (
  id TEXT NOT NULL PRIMARY KEY,
  source_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('schema_drift','access_restricted','persistent_failure','parse_failures','conflict')),
  detail TEXT NOT NULL CHECK (length(detail) <= 2000),
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  open_key TEXT GENERATED ALWAYS AS (CASE WHEN resolved_at IS NULL THEN source_id || ':' || kind END) VIRTUAL
);
CREATE UNIQUE INDEX IF NOT EXISTS intel_review_queue_open_idx ON intel_review_queue(open_key);

CREATE TABLE IF NOT EXISTS intel_answers (
  id TEXT NOT NULL PRIMARY KEY,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  project_id TEXT NOT NULL,
  project_version INTEGER NOT NULL,
  question TEXT NOT NULL CHECK (length(question) BETWEEN 1 AND 500),
  intent TEXT NOT NULL CHECK (length(intent) BETWEEN 1 AND 40),
  interpretation TEXT NOT NULL CHECK (json_valid(interpretation)),
  context TEXT NOT NULL CHECK (json_valid(context)),
  context_hash TEXT NOT NULL,
  cache_key TEXT NOT NULL,
  steps TEXT NOT NULL CHECK (json_valid(steps)),
  answer TEXT NOT NULL CHECK (json_valid(answer) AND length(answer) <= 60000),
  quality TEXT NOT NULL CHECK (json_valid(quality)),
  status TEXT NOT NULL CHECK (status IN ('answered','limited','insufficient','failed','needs_clarification')),
  research_depth TEXT NOT NULL CHECK (research_depth IN ('cached','standard','deep')),
  charged_units INTEGER NOT NULL DEFAULT 0 CHECK (charged_units >= 0),
  provider_cost_micros INTEGER NOT NULL DEFAULT 0 CHECK (provider_cost_micros >= 0),
  external_calls INTEGER NOT NULL DEFAULT 0 CHECK (external_calls >= 0),
  reused_answer_id TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  verified_at TEXT,
  stale_at TEXT,
  stale_reason TEXT
);
CREATE INDEX IF NOT EXISTS intel_answers_org_created_idx ON intel_answers(organization_id, created_at);
CREATE INDEX IF NOT EXISTS intel_answers_cache_idx ON intel_answers(organization_id, cache_key, created_at);
CREATE INDEX IF NOT EXISTS intel_answers_project_idx ON intel_answers(project_id, project_version);

CREATE TABLE IF NOT EXISTS intel_feedback (
  id TEXT NOT NULL PRIMARY KEY,
  answer_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL CHECK (label IN ('useful','too_generic','incorrect','outdated','missing_evidence','wrong_service_fit','helped_decide','qualified_opportunity')),
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  created_at TEXT NOT NULL,
  UNIQUE (answer_id, user_id, label)
);
CREATE INDEX IF NOT EXISTS intel_feedback_label_idx ON intel_feedback(label, created_at);

CREATE TABLE IF NOT EXISTS intel_follows (
  user_id TEXT NOT NULL,
  organization_id TEXT,
  project_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_version INTEGER NOT NULL DEFAULT 1,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (user_id, project_id)
);
CREATE INDEX IF NOT EXISTS intel_follows_project_idx ON intel_follows(project_id);

-- Check after the first scheduled run (expect two 'ok' rows for the Toronto sources):
--   SELECT source_id, status, resource_version, last_success_at, rows_seen, rows_new, rows_changed,
--          rows_missing, consecutive_failures, last_error FROM intel_source_state;
--   SELECT kind, COUNT(*) FROM intel_records GROUP BY kind;
--   SELECT COUNT(*) FROM intel_projects;
