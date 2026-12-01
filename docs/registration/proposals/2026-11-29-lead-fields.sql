-- REVIEW ONLY. Draft for Dev. Not applied anywhere, not in any migrations folder.
-- Target: production D1 (SQLite). Additive only: new nullable columns and one new table.
-- No existing row, column, index or constraint is changed or removed.
-- Apply only after Rishon approves (D1 changes go through Dev by hand).

-- 1. Lead fields (BACKLOG item 4). All nullable, so existing accounts stay valid.
ALTER TABLE users_profile ADD COLUMN position TEXT
  CHECK (position IS NULL OR length(position) BETWEEN 2 AND 80);
ALTER TABLE users_profile ADD COLUMN objective TEXT
  CHECK (objective IS NULL OR objective IN ('find_work', 'find_suppliers', 'hire_trades', 'post_tenders', 'sell_products', 'research'));
ALTER TABLE organizations ADD COLUMN supplier_model TEXT
  CHECK (supplier_model IS NULL OR supplier_model IN ('manufacturer', 'distributor', 'dealer', 'rental', 'other'));
-- An existing trade_categories id (NULL default, so SQLite allows the reference
-- on ADD COLUMN). The app also checks it is one of the organization's own categories.
ALTER TABLE organizations ADD COLUMN primary_category_id TEXT
  REFERENCES trade_categories(id) ON DELETE SET NULL;

-- 2. Durable lead outbox (BACKLOG item 5). One row per event key, so the
-- qualified email can be sent at most once per account, across restarts.
CREATE TABLE IF NOT EXISTS lead_events (
  event_key   TEXT PRIMARY KEY,               -- 'lead.qualified:' || user id
  user_id     TEXT NOT NULL REFERENCES users_profile(id) ON DELETE CASCADE,
  stage       TEXT NOT NULL CHECK (stage IN ('qualified', 'review', 'pending')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  sent_at     TEXT,
  attempts    INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error  TEXT CHECK (last_error IS NULL OR length(last_error) <= 200)  -- no personal data
);
CREATE INDEX IF NOT EXISTS lead_events_unsent_idx ON lead_events(created_at) WHERE sent_at IS NULL;

-- Historic accounts get no row, so no historic email can ever be sent from this table.
