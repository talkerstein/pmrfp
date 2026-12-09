-- DRAFT for Dev, 2026-12-02. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) only when the
-- supplier advertising launch is approved. Until then the code reads nothing
-- from these tables: delivery is off (PMRFP_ADS_ENABLED unset) and every ads
-- read fails closed (no ad, no crash) when the tables are missing.
--
-- Additive only: new ad_* tables, indexes and triggers. No change to any
-- existing table or row. The existing `sponsors` system keeps running; its
-- holding rows are read as legacy entitlements (a new hold is refused on any
-- key a holding legacy sponsor covers).
--
-- Rollback: DROP every ad_* table and trigger below (nothing else references
-- them). Billing rows (ad_billing_periods, ad_webhook_events) must be exported
-- first if any live payment was taken.
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway, as for every app table.
-- Organization isolation is enforced in every query (advertiser_id comes from
-- the signed-in member's ad_advertiser_members row, never from the request).

-- Advertiser accounts: one per organization; separate from membership plans.
CREATE TABLE IF NOT EXISTS ad_advertisers (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 120),
  approved_domain TEXT CHECK (approved_domain IS NULL OR length(approved_domain) <= 253),
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  billing_customer_ref TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ad_advertiser_members (
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('viewer','editor','billing','admin')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (advertiser_id, user_id)
);
CREATE INDEX IF NOT EXISTS ad_advertiser_members_user_idx ON ad_advertiser_members(user_id);

-- Branches and service coverage. markets = JSON array of city slugs; empty = the whole region.
CREATE TABLE IF NOT EXISTS ad_branches (
  id TEXT PRIMARY KEY NOT NULL,
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  region_code TEXT NOT NULL CHECK (length(region_code) BETWEEN 2 AND 3),
  city TEXT CHECK (city IS NULL OR length(city) <= 80),
  markets TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(markets) AND json_type(markets)='array'),
  delivery_supported INTEGER NOT NULL DEFAULT 1 CHECK (delivery_supported IN (0,1)),
  pickup_supported INTEGER NOT NULL DEFAULT 0 CHECK (pickup_supported IN (0,1)),
  coverage_verified INTEGER NOT NULL DEFAULT 0 CHECK (coverage_verified IN (0,1)),
  inquiry_email TEXT NOT NULL CHECK (length(inquiry_email) BETWEEN 3 AND 200),
  public_phone TEXT CHECK (public_phone IS NULL OR length(public_phone) <= 40),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_branches_advertiser_idx ON ad_branches(advertiser_id);

CREATE TABLE IF NOT EXISTS ad_product_mappings (
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id) ON DELETE CASCADE,
  product_family TEXT NOT NULL CHECK (length(product_family) BETWEEN 1 AND 60),
  trade TEXT NOT NULL CHECK (length(trade) BETWEEN 1 AND 60),
  evidence_status TEXT NOT NULL DEFAULT 'advertiser_declared'
    CHECK (evidence_status IN ('advertiser_declared','verified','rejected')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (advertiser_id, product_family, trade)
);

-- Placement flags (the registry in src/lib/ads/placements.ts holds the defaults).
CREATE TABLE IF NOT EXISTS ad_placement_flags (
  placement_id TEXT PRIMARY KEY NOT NULL CHECK (length(placement_id) <= 60),
  enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ad_campaigns (
  id TEXT PRIMARY KEY NOT NULL,
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  objective TEXT NOT NULL CHECK (objective IN ('materials_quote','supplier_visit','trade_account','awareness')),
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  region_code TEXT NOT NULL CHECK (length(region_code) BETWEEN 1 AND 3),
  trade TEXT NOT NULL CHECK (length(trade) BETWEEN 1 AND 60),
  scope TEXT NOT NULL CHECK (scope IN ('provincial','national')),
  inventory_key TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','fr','es')),
  plan TEXT NOT NULL CHECK (plan IN ('pilot_30d','monthly')),
  start_date TEXT,
  end_date TEXT,
  offer_expires_at TEXT,
  targeting TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(targeting)),
  targeting_version INTEGER NOT NULL DEFAULT 1,
  config_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (config_status IN ('draft','pending_review','changes_requested','approved','archived')),
  approved_creative_version_id TEXT,
  delivery_paused INTEGER NOT NULL DEFAULT 0 CHECK (delivery_paused IN (0,1)),
  emergency_disabled INTEGER NOT NULL DEFAULT 0 CHECK (emergency_disabled IN (0,1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((scope = 'national') = (region_code = '*'))
);
CREATE INDEX IF NOT EXISTS ad_campaigns_advertiser_idx ON ad_campaigns(advertiser_id);
CREATE INDEX IF NOT EXISTS ad_campaigns_key_idx ON ad_campaigns(inventory_key);

-- Creative images and logos uploaded by an advertiser. The file itself lives
-- in object storage under ad-assets/<id> (a normalized WebP, EXIF stripped);
-- this row is the ownership record. Crops for each aspect ratio are made from
-- it on request (src/lib/ads/media.ts), so no per-ratio files are stored.
CREATE TABLE IF NOT EXISTS ad_creative_assets (
  id TEXT PRIMARY KEY NOT NULL,
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('image','logo')),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  width INTEGER NOT NULL CHECK (width BETWEEN 1 AND 4096),
  height INTEGER NOT NULL CHECK (height BETWEEN 1 AND 4096),
  bytes INTEGER NOT NULL CHECK (bytes BETWEEN 1 AND 8388608),
  dominant TEXT NOT NULL DEFAULT '#f5f5fa' CHECK (dominant GLOB '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_creative_assets_advertiser_idx ON ad_creative_assets(advertiser_id, created_at);

-- Immutable creative versions: content columns can never change after insert.
CREATE TABLE IF NOT EXISTS ad_creative_versions (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  headline TEXT NOT NULL CHECK (length(headline) BETWEEN 1 AND 70),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 180),
  cta_type TEXT NOT NULL CHECK (cta_type IN ('materials_quote','supplier_visit','trade_account')),
  cta_label TEXT NOT NULL CHECK (length(cta_label) BETWEEN 1 AND 28),
  destination_url TEXT NOT NULL CHECK (length(destination_url) BETWEEN 9 AND 500),
  branch_id TEXT REFERENCES ad_branches(id) ON DELETE SET NULL,
  language TEXT NOT NULL DEFAULT 'en' CHECK (language IN ('en','fr','es')),
  logo_asset_id TEXT REFERENCES ad_creative_assets(id),
  image_asset_id TEXT REFERENCES ad_creative_assets(id),
  image_focal_x INTEGER NOT NULL DEFAULT 50 CHECK (image_focal_x BETWEEN 0 AND 100),
  image_focal_y INTEGER NOT NULL DEFAULT 50 CHECK (image_focal_y BETWEEN 0 AND 100),
  image_fit TEXT NOT NULL DEFAULT 'cover' CHECK (image_fit IN ('cover','contain')),
  image_alt TEXT CHECK (image_alt IS NULL OR length(image_alt) <= 140),
  -- 'pmrfp' = PMRFP adds utm_source=pmrfp etc.; 'own' = only the advertiser's own tags.
  tracking_mode TEXT NOT NULL DEFAULT 'pmrfp' CHECK (tracking_mode IN ('pmrfp','own')),
  -- [[key, value], ...] added to the link at click time (affiliate ids, sub-ids); see lib/ads/destination.ts.
  link_tags TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(link_tags) AND json_type(link_tags) = 'array' AND json_array_length(link_tags) <= 10),
  claims TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(claims)),
  content_hash TEXT NOT NULL,
  review_status TEXT NOT NULL DEFAULT 'draft'
    CHECK (review_status IN ('draft','pending_review','approved','changes_requested','superseded')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (campaign_id, version)
);
CREATE TRIGGER IF NOT EXISTS ad_creative_versions_immutable
BEFORE UPDATE OF campaign_id, version, headline, body, cta_type, cta_label, destination_url, branch_id, language, logo_asset_id, image_asset_id,
  image_focal_x, image_focal_y, image_fit, image_alt, tracking_mode, link_tags, claims, content_hash
ON ad_creative_versions
BEGIN SELECT RAISE(ABORT, 'ad_creative_versions content is immutable'); END;

CREATE TABLE IF NOT EXISTS ad_reviews (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id) ON DELETE CASCADE,
  creative_version_id TEXT NOT NULL REFERENCES ad_creative_versions(id) ON DELETE CASCADE,
  reviewer_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved','changes_requested')),
  reasons TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(reasons)),
  note TEXT CHECK (note IS NULL OR length(note) <= 2000),
  targeting_snapshot TEXT NOT NULL CHECK (json_valid(targeting_snapshot)),
  created_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS ad_reviews_append_only BEFORE UPDATE ON ad_reviews
BEGIN SELECT RAISE(ABORT, 'ad_reviews is append-only'); END;

-- Inventory ownership. At most ONE active row per inventory key: the unique
-- partial index is the database-level guard against overselling.
CREATE TABLE IF NOT EXISTS ad_reservations (
  id TEXT PRIMARY KEY NOT NULL,
  inventory_key TEXT NOT NULL,
  country TEXT NOT NULL CHECK (country IN ('CA','US')),
  region_code TEXT NOT NULL,
  trade TEXT NOT NULL,
  scope TEXT NOT NULL CHECK (scope IN ('provincial','national')),
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id),
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id),
  status TEXT NOT NULL CHECK (status IN ('held','reserved','release_scheduled','released')),
  hold_expires_at TEXT,
  paid_through TEXT,
  release_at TEXT,
  release_reason TEXT CHECK (release_reason IS NULL OR length(release_reason) <= 200),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ad_reservations_one_active_owner
  ON ad_reservations(inventory_key) WHERE status IN ('held','reserved','release_scheduled');
CREATE INDEX IF NOT EXISTS ad_reservations_campaign_idx ON ad_reservations(campaign_id);

-- One row per paid service interval. A renewal invoice creates its own row,
-- so the same invoice can never extend service twice (unique invoice_ref).
CREATE TABLE IF NOT EXISTS ad_billing_periods (
  id TEXT PRIMARY KEY NOT NULL,
  campaign_id TEXT NOT NULL REFERENCES ad_campaigns(id),
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id),
  reservation_id TEXT REFERENCES ad_reservations(id),
  provider TEXT NOT NULL CHECK (provider IN ('stripe','test_adapter')),
  environment TEXT NOT NULL CHECK (environment IN ('test','live')),
  checkout_ref TEXT UNIQUE,
  subscription_ref TEXT,
  invoice_ref TEXT UNIQUE,
  plan TEXT NOT NULL CHECK (plan IN ('pilot_30d','monthly')),
  renewal TEXT NOT NULL CHECK (renewal IN ('non_renewing','recurring')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (currency IN ('CAD','USD')),
  status TEXT NOT NULL CHECK (status IN ('awaiting_payment','paid','past_due','refunded','disputed','ended')),
  service_start TEXT,
  service_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0,1)),
  exception TEXT CHECK (exception IS NULL OR exception IN ('late_payment_conflict','amount_mismatch')),
  last_provider_event_at INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_billing_periods_campaign_idx ON ad_billing_periods(campaign_id);
CREATE INDEX IF NOT EXISTS ad_billing_periods_subscription_idx ON ad_billing_periods(subscription_ref);

CREATE TABLE IF NOT EXISTS ad_webhook_events (
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  type TEXT NOT NULL,
  received_at TEXT NOT NULL,
  result TEXT NOT NULL CHECK (length(result) <= 200),
  PRIMARY KEY (provider, event_id)
);

-- Served decisions (written after the response, or from the first event).
CREATE TABLE IF NOT EXISTS ad_decisions (
  id TEXT PRIMARY KEY NOT NULL,
  placement TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  creative_version_id TEXT NOT NULL,
  advertiser_id TEXT NOT NULL,
  inventory_key TEXT NOT NULL,
  region_code TEXT NOT NULL DEFAULT '',
  score INTEGER,
  evidence_strength TEXT,
  reason_codes TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(reason_codes)),
  components TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(components)),
  algorithm_version TEXT NOT NULL,
  taxonomy_version TEXT NOT NULL,
  targeting_version INTEGER NOT NULL,
  preview INTEGER NOT NULL DEFAULT 0 CHECK (preview IN (0,1)),
  environment TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_decisions_campaign_idx ON ad_decisions(campaign_id, created_at);

-- Observations. idempotency_key makes rendered/measurable/viewable/click_valid count once per decision.
CREATE TABLE IF NOT EXISTS ad_events (
  id TEXT PRIMARY KEY NOT NULL,
  decision_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('rendered','measurable','viewable','click_candidate','click_valid','hidden')),
  idempotency_key TEXT NOT NULL UNIQUE,
  campaign_id TEXT NOT NULL,
  creative_version_id TEXT NOT NULL,
  advertiser_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  region_code TEXT NOT NULL DEFAULT '',
  valid INTEGER NOT NULL CHECK (valid IN (0,1)),
  filter_reason TEXT,
  filter_version TEXT NOT NULL,
  environment TEXT NOT NULL,
  client_time TEXT,
  received_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_events_campaign_idx ON ad_events(campaign_id, received_at);

-- No-fill and eligibility counts for delivery health (aggregate, no identity).
CREATE TABLE IF NOT EXISTS ad_delivery_health (
  day TEXT NOT NULL,
  placement TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('served','no_fill','legacy','eligible')),
  reason TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (day, placement, outcome, reason)
);

-- Daily rollups, rebuilt idempotently from ad_events / ad_decisions / ad_inquiries.
CREATE TABLE IF NOT EXISTS ad_daily_metrics (
  day TEXT NOT NULL,
  campaign_id TEXT NOT NULL,
  creative_version_id TEXT NOT NULL,
  placement TEXT NOT NULL,
  region_code TEXT NOT NULL DEFAULT '',
  environment TEXT NOT NULL,
  served INTEGER NOT NULL DEFAULT 0,
  rendered INTEGER NOT NULL DEFAULT 0,
  measurable INTEGER NOT NULL DEFAULT 0,
  viewable INTEGER NOT NULL DEFAULT 0,
  clicks_valid INTEGER NOT NULL DEFAULT 0,
  clicks_invalid INTEGER NOT NULL DEFAULT 0,
  events_invalid INTEGER NOT NULL DEFAULT 0,
  computed_at TEXT NOT NULL,
  PRIMARY KEY (day, campaign_id, creative_version_id, placement, region_code, environment)
);

-- Supplier inquiries: persisted before any notification.
CREATE TABLE IF NOT EXISTS ad_inquiries (
  id TEXT PRIMARY KEY NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id),
  branch_id TEXT REFERENCES ad_branches(id),
  recipient_name TEXT NOT NULL,
  campaign_id TEXT,
  decision_id TEXT,
  creative_version_id TEXT,
  placement TEXT,
  attribution TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(attribution)),
  requester_name TEXT NOT NULL CHECK (length(requester_name) BETWEEN 1 AND 120),
  requester_email TEXT NOT NULL CHECK (length(requester_email) BETWEEN 3 AND 200),
  requester_phone TEXT CHECK (requester_phone IS NULL OR length(requester_phone) <= 40),
  company TEXT CHECK (company IS NULL OR length(company) <= 120),
  project_area TEXT NOT NULL CHECK (length(project_area) BETWEEN 1 AND 120),
  project_reference TEXT CHECK (project_reference IS NULL OR length(project_reference) <= 200),
  requirements TEXT NOT NULL CHECK (length(requirements) BETWEEN 10 AND 4000),
  timing TEXT CHECK (timing IS NULL OR length(timing) <= 120),
  contact_method TEXT NOT NULL CHECK (contact_method IN ('email','phone')),
  contact_sharing_consent INTEGER NOT NULL CHECK (contact_sharing_consent = 1),
  consent_text_version TEXT NOT NULL,
  marketing_opt_in INTEGER NOT NULL DEFAULT 0 CHECK (marketing_opt_in IN (0,1)),
  status TEXT NOT NULL CHECK (status IN ('submitted','spam_review','delivered','acknowledged','qualified','quoted','won','lost','closed','delivery_failed')),
  valid INTEGER NOT NULL DEFAULT 0 CHECK (valid IN (0,1)),
  spam_reason TEXT,
  environment TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_inquiries_advertiser_idx ON ad_inquiries(advertiser_id, created_at);

CREATE TABLE IF NOT EXISTS ad_inquiry_history (
  id TEXT PRIMARY KEY NOT NULL,
  inquiry_id TEXT NOT NULL REFERENCES ad_inquiries(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system','supplier','admin')),
  actor_id TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 1000),
  created_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS ad_inquiry_history_append_only BEFORE UPDATE ON ad_inquiry_history
BEGIN SELECT RAISE(ABORT, 'ad_inquiry_history is append-only'); END;

CREATE TABLE IF NOT EXISTS ad_sales_reports (
  id TEXT PRIMARY KEY NOT NULL,
  inquiry_id TEXT NOT NULL REFERENCES ad_inquiries(id),
  advertiser_id TEXT NOT NULL REFERENCES ad_advertisers(id),
  reference TEXT NOT NULL CHECK (length(reference) BETWEEN 1 AND 80),
  outcome_date TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('CAD','USD')),
  net_amount_minor INTEGER CHECK (net_amount_minor IS NULL OR net_amount_minor >= 0),
  verification TEXT NOT NULL DEFAULT 'supplier_reported' CHECK (verification IN ('supplier_reported','verified')),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (advertiser_id, reference)
);

-- Idempotent notification outbox. The supplier inbox (ad_inquiries) is the source of truth.
CREATE TABLE IF NOT EXISTS ad_outbox (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('inquiry_alert')),
  ref_id TEXT NOT NULL,
  recipient TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','dead')),
  adapter TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT NOT NULL,
  last_error TEXT,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS ad_outbox_due_idx ON ad_outbox(status, next_attempt_at);

CREATE TABLE IF NOT EXISTS ad_audit_log (
  id TEXT PRIMARY KEY NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('system','advertiser','admin','provider')),
  actor_id TEXT,
  action TEXT NOT NULL CHECK (length(action) <= 80),
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  reason TEXT CHECK (reason IS NULL OR length(reason) <= 500),
  details TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(details)),
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ad_audit_log_subject_idx ON ad_audit_log(subject_type, subject_id);
CREATE TRIGGER IF NOT EXISTS ad_audit_log_append_only BEFORE UPDATE ON ad_audit_log
BEGIN SELECT RAISE(ABORT, 'ad_audit_log is append-only'); END;

-- Checks after applying:
--   SELECT name FROM sqlite_master WHERE name LIKE 'ad_%' ORDER BY name;
--   SELECT inventory_key, count(*) FROM ad_reservations
--     WHERE status IN ('held','reserved','release_scheduled') GROUP BY 1 HAVING count(*) > 1;  -- must be empty
