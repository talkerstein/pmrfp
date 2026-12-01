-- DRAFT for Dev, 2026-11-29. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) BEFORE starting the
-- import timers on a release that contains src/lib/feeds/health.ts.
--
-- One row per data feed (tender, award, permit or project source). Every
-- scheduled import upserts its feeds' rows after each run. The importers keep
-- working without this table (recording is a silent no-op until it exists),
-- so applying it before or after the code deploy is safe.
--
-- Additive only: one new table, no change to any existing table or row.
-- Rollback: DROP TABLE feed_health; (nothing else reads or references it).
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database, through the private d1-transport gateway (secret + egress IP), as
-- for every other app table. The Supabase recovery copy gets no matching
-- table because the live site never reads Supabase.

CREATE TABLE IF NOT EXISTS feed_health (
  feed TEXT NOT NULL PRIMARY KEY CHECK (length(feed) BETWEEN 1 AND 100),
  job TEXT NOT NULL CHECK (length(job) BETWEEN 1 AND 100),
  country TEXT CHECK (country IS NULL OR country IN ('CA','US')),
  last_run_at TEXT NOT NULL,
  last_status TEXT NOT NULL CHECK (last_status IN ('ok','partial','error','skipped')),
  last_success_at TEXT,
  rows_seen INTEGER NOT NULL DEFAULT 0 CHECK (rows_seen >= 0),
  rows_added INTEGER NOT NULL DEFAULT 0 CHECK (rows_added >= 0),
  rows_updated INTEGER NOT NULL DEFAULT 0 CHECK (rows_updated >= 0),
  rows_removed INTEGER NOT NULL DEFAULT 0 CHECK (rows_removed >= 0),
  last_note TEXT CHECK (last_note IS NULL OR length(last_note) <= 500),
  last_error TEXT CHECK (last_error IS NULL OR length(last_error) <= 500),
  last_error_at TEXT,
  consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
  duration_ms INTEGER NOT NULL DEFAULT 0 CHECK (duration_ms >= 0)
);

CREATE INDEX IF NOT EXISTS feed_health_job_idx ON feed_health(job);

-- Check after the first scheduled day (expect one row per enabled feed):
--   SELECT feed, job, last_status, last_success_at, rows_added, rows_updated, rows_removed,
--          consecutive_failures, last_error
--   FROM feed_health ORDER BY country, job, feed;
