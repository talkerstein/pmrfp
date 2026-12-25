-- DRAFT for Dev, 2026-12-15. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate). Safe before or
-- after the release that contains src/lib/referrals, src/lib/collaborators,
-- src/lib/growth/events.ts and src/lib/campaigns/holiday-2026: until these
-- tables exist the app hides the "Refer a friend" and "Collaborators" parts,
-- /r/<code> just goes to sign-up, and the holiday campaign page says it is
-- waiting for this file.
--
-- What it adds (additive only: six new tables, no change to any existing
-- table, trigger or row):
--   referral_codes        one persistent referral code per member
--   referral_clicks       visits to pmrfp.com/r/<code>, counted per day
--   referrals             which account came from which member's link (one
--                         credit per account, never the member themself)
--   project_collaborators businesses tagged on a member's project; shown in
--                         public only after the tagged business confirms
--   member_growth_events  small counters the app writes for the growth pieces
--                         (badge code copied, badge link visits, share
--                         buttons, campaign opens and clicks). Its kind column
--                         has no fixed list, so a new event name never needs
--                         a table rebuild (unlike site_events).
--   email_campaign_sends  one row per person per campaign: the guard that
--                         stops a campaign email going to anyone twice
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway, as for every other app
-- table. Writes run only while _customer_app_authority says native-v1. The
-- Supabase recovery copy gets no matching tables: the live site never reads
-- Supabase.
--
-- No money: referrals.reward_status is there so a reward can be added later
-- without a schema change. Nothing in the app sets it to anything but 'none'.
--
-- Check afterwards:
--   SELECT name FROM sqlite_master WHERE type='table' AND name IN
--     ('referral_codes','referral_clicks','referrals','project_collaborators',
--      'member_growth_events','email_campaign_sends');   -- 6 rows
--
-- Rollback (nothing else references these tables):
--   DROP TABLE email_campaign_sends; DROP TABLE member_growth_events;
--   DROP TABLE project_collaborators; DROP TABLE referrals;
--   DROP TABLE referral_clicks; DROP TABLE referral_codes;

CREATE TABLE IF NOT EXISTS referral_codes (
  user_id TEXT NOT NULL PRIMARY KEY REFERENCES users_profile(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE CHECK (length(code) = 8 AND code NOT GLOB '*[^2-9a-hjkmnp-z]*'),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS referral_clicks (
  day TEXT NOT NULL CHECK (day GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  code TEXT NOT NULL CHECK (length(code) = 8),
  clicks INTEGER NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  PRIMARY KEY (day, code)
);

-- One row per new account that arrived through a member's link. The primary
-- key on referred_user_id is the "no duplicate attribution" rule; the CHECK
-- is the "no self-referral" rule (the app also refuses the same mailbox).
CREATE TABLE IF NOT EXISTS referrals (
  referred_user_id TEXT NOT NULL PRIMARY KEY REFERENCES users_profile(id) ON DELETE CASCADE,
  referrer_user_id TEXT NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  code TEXT NOT NULL CHECK (length(code) = 8),
  source TEXT NOT NULL DEFAULT 'link' CHECK (source IN ('link','collaborator_invite')),
  -- A colleague at the same company email domain: kept, not counted as a success.
  flag TEXT CHECK (flag IS NULL OR flag IN ('same_company_domain')),
  reward_status TEXT NOT NULL DEFAULT 'none' CHECK (reward_status IN ('none','eligible','granted','void')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (referred_user_id <> referrer_user_id)
);
CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON referrals(referrer_user_id, created_at);

-- A business tagged on a member's project (case_studies). Either an existing
-- PMRFP company (collaborator_org_id) or an email invitation to one that has
-- not joined yet (invite_email; collaborator_org_id is filled in when they
-- join and confirm). Public pages read status='confirmed' only. token_hash is
-- the sha256 of the one-time link in the invitation email.
CREATE TABLE IF NOT EXISTS project_collaborators (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  case_study_id TEXT NOT NULL REFERENCES case_studies(id) ON DELETE CASCADE,
  owner_org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  collaborator_org_id TEXT REFERENCES organizations(id) ON DELETE CASCADE,
  invite_name TEXT CHECK (invite_name IS NULL OR length(trim(invite_name)) BETWEEN 1 AND 160),
  invite_email TEXT CHECK (invite_email IS NULL OR length(invite_email) BETWEEN 3 AND 254),
  role TEXT NOT NULL CHECK (length(trim(role)) BETWEEN 1 AND 80),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','removed')),
  token_hash TEXT UNIQUE CHECK (token_hash IS NULL OR length(token_hash) = 64),
  created_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  responded_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  notified_at TEXT,
  responded_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (collaborator_org_id IS NOT NULL OR invite_email IS NOT NULL),
  CHECK (collaborator_org_id IS NULL OR collaborator_org_id <> owner_org_id)
);
CREATE INDEX IF NOT EXISTS project_collaborators_project_idx ON project_collaborators(case_study_id, status);
CREATE INDEX IF NOT EXISTS project_collaborators_org_idx ON project_collaborators(collaborator_org_id, status);
CREATE INDEX IF NOT EXISTS project_collaborators_owner_idx ON project_collaborators(owner_org_id, created_at);
-- The same business once per project (a removed or declined tag can be re-added).
CREATE UNIQUE INDEX IF NOT EXISTS project_collaborators_org_once
  ON project_collaborators(case_study_id, collaborator_org_id)
  WHERE collaborator_org_id IS NOT NULL AND status IN ('pending','confirmed');
CREATE UNIQUE INDEX IF NOT EXISTS project_collaborators_email_once
  ON project_collaborators(case_study_id, invite_email)
  WHERE collaborator_org_id IS NULL AND invite_email IS NOT NULL AND status IN ('pending','confirmed');

CREATE TABLE IF NOT EXISTS member_growth_events (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 3 AND 40 AND kind NOT GLOB '*[^a-z0-9_]*'),
  user_id TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  campaign TEXT CHECK (campaign IS NULL OR (length(campaign) <= 40 AND campaign NOT GLOB '*[^a-z0-9-]*')),
  detail TEXT CHECK (detail IS NULL OR length(detail) <= 120),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS member_growth_events_kind_idx ON member_growth_events(kind, created_at);
CREATE INDEX IF NOT EXISTS member_growth_events_campaign_idx ON member_growth_events(campaign, kind) WHERE campaign IS NOT NULL;
CREATE INDEX IF NOT EXISTS member_growth_events_org_idx ON member_growth_events(organization_id, kind) WHERE organization_id IS NOT NULL;

-- One row per person per campaign, written as 'sending' BEFORE the email goes
-- out (so a crash or a second click can never send twice), then 'sent' or
-- 'failed'. snapshot holds what the email showed (profile %, which tasks were
-- done) so the results page can count what changed after it. ref is a random
-- 22-character token used in the email's links and open image instead of any
-- id or address; opened_at / clicked_at are the first open and first click.
CREATE TABLE IF NOT EXISTS email_campaign_sends (
  campaign TEXT NOT NULL CHECK (length(campaign) BETWEEN 3 AND 40 AND campaign NOT GLOB '*[^a-z0-9-]*'),
  user_id TEXT NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  ref TEXT NOT NULL UNIQUE CHECK (length(ref) = 22 AND ref NOT GLOB '*[^A-Za-z0-9_-]*'),
  status TEXT NOT NULL DEFAULT 'sending' CHECK (status IN ('sending','sent','failed')),
  snapshot TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(snapshot) AND length(snapshot) <= 1000),
  detail TEXT CHECK (detail IS NULL OR length(detail) <= 300),
  sent_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  opened_at TEXT,
  clicked_at TEXT,
  PRIMARY KEY (campaign, user_id)
);
CREATE INDEX IF NOT EXISTS email_campaign_sends_day_idx ON email_campaign_sends(campaign, sent_at);
