-- DRAFT for Dev, 2026-12-21. Not applied. Only needed when the new home starts
-- counting its clicks (docs/creative/pmrfp-cinematic/LAUNCH-READINESS.md); the
-- page itself works without it.
--
-- What it does: lets site_events accept 15 more event names: the 9 condo board
-- names from condo-board-events.sql and 6 home names. Run this one INSTEAD of
-- condo-board-events.sql if that one has not run yet; running it after that one
-- is fine too. SQLite cannot change a CHECK constraint in place, so the table is
-- rebuilt with the same columns, the same rows and the same three indexes, and
-- a longer list. No other table changes. Rows keep their ids.
--
-- Why it matters: the app writes events 100 to a statement inside one
-- all-or-nothing batch with page views. A name the CHECK refuses would fail
-- the whole batch, so the app drops the home events until PMRFP_HOME_EVENTS=1
-- is set. Order: run this file, check, then set the env.
--
-- Before running: confirm the live table matches the copy this was written
-- from (d1/production-staging-copy-2026-11-05.sql). If either query below
-- shows a column, event name, trigger or index not listed here, stop and tell
-- Claude.
--   SELECT sql FROM sqlite_master WHERE name = 'site_events';
--   SELECT type, name FROM sqlite_master WHERE tbl_name = 'site_events';
--   Expected: the table, site_events_created_idx,
--   site_events_event_created_idx, site_events_user_idx. No triggers.
--
-- Run the file as one unit (wrangler d1 execute --file runs it as a single
-- batch, so a failure leaves the old table untouched).
--
-- Check afterwards:
--   SELECT count(*) FROM site_events;   -- same as before
--   INSERT INTO site_events(event,props) VALUES ('home_search','{}');  -- accepted
--   DELETE FROM site_events WHERE event = 'home_search' AND path IS NULL AND anon_hash IS NULL;
--
-- Rollback: nothing to undo for the app (unset PMRFP_HOME_EVENTS and the home
-- events stop). The wider CHECK can stay; it only allows more names.

PRAGMA defer_foreign_keys = on;

CREATE TABLE "site_events_home" (
  "id" INTEGER NOT NULL,
  "event" TEXT NOT NULL,
  "path" TEXT,
  "lang" TEXT,
  "country" TEXT,
  "role" TEXT,
  "user_id" TEXT,
  "anon_hash" TEXT,
  "utm_source" TEXT,
  "utm_medium" TEXT,
  "utm_campaign" TEXT,
  "props" TEXT NOT NULL DEFAULT '{}' CHECK ("props" IS NULL OR json_valid("props")),
  "created_at" TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CONSTRAINT "site_events_event_check" CHECK ((event IN ('signup_viewed', 'signup_step', 'signup_started', 'signup_completed', 'email_confirmed', 'onboarding_step', 'onboarding_completed', 'writer_started', 'writer_draft_generated', 'rfp_posted', 'pricing_viewed', 'upgrade_clicked', 'checkout_started', 'checkout_failed', 'checkout_completed', 'trial_started', 'follow_buyer', 'claim_started', 'claim_verified', 'respond_to_job', 'quote_request_posted', 'sealed_opened', 'award_published', 'trial_cta_clicked', 'trial_banner_upgrade_clicked', 'missed_bids_card_viewed', 'board_start', 'check_complete', 'board_qualified', 'report_used', 'manager_handoff', 'quote_request_live', 'quote_received', 'two_quotes_received', 'renewal_saved', 'home_search', 'home_mode_selected', 'home_card_clicked', 'home_cta_clicked', 'home_role_selected', 'home_pro_viewed'))),
  CONSTRAINT "site_events_lang_check" CHECK (((lang IS NULL) OR (lang IN ('en', 'fr', 'es')))),
  CONSTRAINT "site_events_pkey" PRIMARY KEY (id),
  CONSTRAINT "site_events_props_check" CHECK (((json_type(props) = 'object') AND (octet_length((props)) <= 1000))),
  CONSTRAINT "site_events_user_id_fkey" FOREIGN KEY (user_id) REFERENCES users_profile(id) ON DELETE SET NULL,
  CONSTRAINT "site_events_utm_campaign_check" CHECK (((utm_campaign IS NULL) OR (length(utm_campaign) <= 80))),
  CONSTRAINT "site_events_utm_medium_check" CHECK (((utm_medium IS NULL) OR (length(utm_medium) <= 80))),
  CONSTRAINT "site_events_utm_source_check" CHECK (((utm_source IS NULL) OR (length(utm_source) <= 80)))
);

INSERT INTO "site_events_home" (id, event, path, lang, country, role, user_id, anon_hash, utm_source, utm_medium, utm_campaign, props, created_at)
  SELECT id, event, path, lang, country, role, user_id, anon_hash, utm_source, utm_medium, utm_campaign, props, created_at FROM "site_events";

DROP TABLE "site_events";
ALTER TABLE "site_events_home" RENAME TO "site_events";

CREATE INDEX site_events_created_idx ON site_events (created_at DESC);
CREATE INDEX site_events_event_created_idx ON site_events (event, created_at DESC);
CREATE INDEX site_events_user_idx ON site_events (user_id) WHERE (user_id IS NOT NULL);
