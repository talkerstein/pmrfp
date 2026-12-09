-- DRAFT for Dev, 2026-12-09. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) before starting the
-- `council-agendas` timer on a release that contains src/lib/agendas/.
--
-- What it adds: building and facility work on Canadian council agendas (a
-- roof, a boiler, a capital plan, a tender, a new fire station), read from
-- each city's public eScribe meeting portal. One row per agenda item: the
-- city, the meeting date and committee, the item's subject as the city titled
-- it, a work topic, and a link to the item in the city's own agenda. Plus a
-- small log of which agendas were read, so an agenda is not read every day.
--
-- What a row never holds: report text, attachments or PDFs, or anyone's
-- contact details. Canada only (province CHECK below).
--
-- Additive only: two new tables, no change to any existing table or row. The
-- app keeps working without them (the importer reports tables_missing and
-- writes nothing; /council-agendas answers 404), so applying before or after
-- the code deploy is safe.
--
-- Rollback: DROP TABLE council_agenda_items; DROP TABLE council_agenda_meetings;
-- (nothing else references them).
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway, as for every other app
-- table. The Supabase recovery copy gets no matching tables: the live site
-- never reads Supabase.
--
-- Timer (once applied): GET /api/cron/council-agendas with the usual
-- "Authorization: Bearer $CRON_SECRET", once a day (suggest 12:40 UTC). A
-- first run with ?days=60 back-fills two months; it reads at most 70 agendas
-- a run (1.5 seconds apart per city), so the back-fill finishes over two or
-- three days. COUNCIL_AGENDAS_OFF=1 on the app stops the import (the run then
-- records "skipped" in feed_health).

CREATE TABLE IF NOT EXISTS council_agenda_items (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) BETWEEN 10 AND 120),
  portal TEXT NOT NULL CHECK (length(portal) BETWEEN 3 AND 60),
  city TEXT NOT NULL CHECK (length(city) BETWEEN 2 AND 80),
  province TEXT NOT NULL CHECK (province IN (
    'Alberta','British Columbia','Manitoba','New Brunswick','Newfoundland and Labrador','Nova Scotia',
    'Ontario','Prince Edward Island','Quebec','Saskatchewan','Northwest Territories','Nunavut','Yukon')),
  meeting_id TEXT NOT NULL CHECK (length(meeting_id) BETWEEN 8 AND 60),
  meeting_date TEXT NOT NULL CHECK (meeting_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  meeting_name TEXT NOT NULL CHECK (length(meeting_name) BETWEEN 2 AND 200),
  item_no TEXT NOT NULL CHECK (length(item_no) BETWEEN 1 AND 10),
  item_label TEXT CHECK (item_label IS NULL OR length(item_label) <= 20),
  subject TEXT NOT NULL CHECK (length(subject) BETWEEN 4 AND 300),
  topic TEXT NOT NULL CHECK (length(topic) BETWEEN 3 AND 40),
  item_url TEXT NOT NULL CHECK (item_url LIKE 'https://%' AND length(item_url) <= 400),
  first_seen TEXT NOT NULL,
  as_of TEXT NOT NULL,
  UNIQUE (portal, meeting_id, item_no)
);
CREATE INDEX IF NOT EXISTS council_agenda_items_date_idx ON council_agenda_items(meeting_date DESC);
CREATE INDEX IF NOT EXISTS council_agenda_items_place_idx ON council_agenda_items(province, city, meeting_date DESC);

CREATE TABLE IF NOT EXISTS council_agenda_meetings (
  portal TEXT NOT NULL CHECK (length(portal) BETWEEN 3 AND 60),
  meeting_id TEXT NOT NULL CHECK (length(meeting_id) BETWEEN 8 AND 60),
  meeting_date TEXT NOT NULL CHECK (meeting_date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  read_on TEXT NOT NULL CHECK (read_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  items_read INTEGER NOT NULL DEFAULT 0 CHECK (items_read >= 0),
  items_kept INTEGER NOT NULL DEFAULT 0 CHECK (items_kept >= 0),
  PRIMARY KEY (portal, meeting_id)
);
CREATE INDEX IF NOT EXISTS council_agenda_meetings_date_idx ON council_agenda_meetings(meeting_date);
