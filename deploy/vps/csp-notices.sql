-- DRAFT for Dev, 2026-12-09. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) before starting the
-- `csp-notices` timer on a release that contains src/lib/csp/.
--
-- What it adds: Ontario Certificates of Substantial Performance (Construction
-- Act s. 32, Form 9) as published in a construction trade newspaper. One row
-- per published notice: the premises, the owner, the general contractor and
-- the publication date, with a link to the notice as published.
--
-- What a row never holds: an owner who may be a person (the importer drops
-- the whole notice, since the premises could be a home), anyone's mailing
-- address, phone or email. Owner and contractor are company or public-body
-- names only (src/lib/csp/notice.ts).
--
-- Additive only: one new table, no change to any existing table or row. The
-- app keeps working without it (the importer reports tables_missing and writes
-- nothing; /new-buildings answers 404), so applying before or after the code
-- deploy is safe.
--
-- Rollback: DROP TABLE csp_notices; (nothing else references it).
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway, as for every other app
-- table. The Supabase recovery copy gets no matching table: the live site
-- never reads Supabase.
--
-- Timer (once applied): GET /api/cron/csp-notices with the usual
-- "Authorization: Bearer $CRON_SECRET", once a day (suggest 13:15 UTC). It
-- writes only when CSP_OCN_ENABLED=1 is set on the app; without it the run
-- records "skipped" in feed_health. A first run with ?days=30 back-fills the
-- last month (about 55 list pages, 3 seconds apart, under 3 minutes).

CREATE TABLE IF NOT EXISTS csp_notices (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 3 AND 170),
  source TEXT NOT NULL CHECK (length(source) BETWEEN 2 AND 40),
  source_key TEXT NOT NULL CHECK (length(source_key) BETWEEN 1 AND 120),
  form TEXT NOT NULL DEFAULT 'form-9' CHECK (form IN ('form-9')),
  published_on TEXT NOT NULL CHECK (published_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  city TEXT CHECK (city IS NULL OR length(city) <= 120),
  province TEXT NOT NULL DEFAULT 'Ontario' CHECK (province IN ('Ontario')),
  premises TEXT CHECK (premises IS NULL OR length(premises) <= 300),
  owner TEXT NOT NULL CHECK (length(owner) BETWEEN 2 AND 300),
  owner_key TEXT CHECK (owner_key IS NULL OR length(owner_key) <= 300),
  contractor TEXT CHECK (contractor IS NULL OR length(contractor) <= 300),
  contractor_key TEXT CHECK (contractor_key IS NULL OR length(contractor_key) <= 300),
  notice_url TEXT NOT NULL CHECK (notice_url LIKE 'https://%' AND length(notice_url) <= 600),
  first_seen TEXT NOT NULL,
  as_of TEXT NOT NULL,
  UNIQUE (source, source_key)
);
CREATE INDEX IF NOT EXISTS csp_notices_published_idx ON csp_notices(published_on DESC);
CREATE INDEX IF NOT EXISTS csp_notices_city_idx ON csp_notices(province, city, published_on DESC);
