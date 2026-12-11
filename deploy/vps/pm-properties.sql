-- DRAFT for Dev, 2026-12-11. Not applied. Apply by hand to the production
-- application D1 database (pmrfp-app-production-candidate) once a release
-- that contains src/lib/properties/ is live (before or after: both are safe).
--
-- What it adds: the property manager's Command Centre (/pm-dashboard/properties).
-- A property manager company records its buildings, assigns its vendors to
-- each one, keeps maintenance tasks, and links each building to records it
-- already keeps in the four existing PM tools (service contracts, vendor
-- insurance certificates, bid comparisons, after-hours rosters) and to its
-- own RFPs. Every change is written to a per-property activity history.
--
-- Additive only: five new tables, no change to any existing table or row.
-- The links table points at existing rows by id; the existing tools do not
-- read it, so they behave exactly as before. Until these tables exist the
-- app hides the Properties menu item and the Command Centre card, and
-- /pm-dashboard/properties says the feature is being switched on.
--
-- Access: D1 has no role grants. Only the VPS application reaches this
-- database through the private d1-transport gateway, as for every other app
-- table. Every read and write in src/lib/properties/store.ts is scoped to one
-- organization and checks that the signed-in user is an active member of it
-- (property manager or real estate agent role, company not suspended).
-- Archiving or deleting a property also needs the member's role to be owner
-- or admin. Writes run only while _customer_app_authority says native-v1.
-- The Supabase recovery copy gets no matching tables: the live site never
-- reads Supabase.
--
-- Rollback (nothing else references these tables):
--   DROP TABLE pm_property_activity; DROP TABLE pm_property_links;
--   DROP TABLE pm_property_tasks; DROP TABLE pm_property_vendors;
--   DROP TABLE pm_properties;

CREATE TABLE IF NOT EXISTS pm_properties (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  address TEXT CHECK (address IS NULL OR length(address) <= 240),
  city TEXT CHECK (city IS NULL OR length(city) <= 80),
  province TEXT CHECK (province IS NULL OR length(province) <= 60),
  postal_code TEXT CHECK (postal_code IS NULL OR length(postal_code) <= 12),
  country TEXT NOT NULL DEFAULT 'CA' CHECK (country IN ('CA','US')),
  property_type TEXT CHECK (property_type IS NULL OR property_type IN
    ('condo','rental','office','retail','industrial','mixed_use','other')),
  units INTEGER CHECK (units IS NULL OR units BETWEEN 0 AND 100000),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 2000),
  archived_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (id, organization_id)
);
CREATE INDEX IF NOT EXISTS pm_properties_org_idx ON pm_properties(organization_id, archived_at, name);

-- A vendor assigned to one property (the same company can be assigned to many).
CREATE TABLE IF NOT EXISTS pm_property_vendors (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  property_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  created_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  vendor_name TEXT NOT NULL CHECK (length(trim(vendor_name)) BETWEEN 1 AND 160),
  trade_slug TEXT CHECK (trade_slug IS NULL OR (length(trade_slug) BETWEEN 1 AND 80 AND trade_slug NOT GLOB '*[^a-z0-9-]*')),
  service TEXT CHECK (service IS NULL OR length(service) <= 160),
  contact_name TEXT CHECK (contact_name IS NULL OR length(contact_name) <= 120),
  contact_email TEXT CHECK (contact_email IS NULL OR length(contact_email) BETWEEN 3 AND 254),
  contact_phone TEXT CHECK (contact_phone IS NULL OR length(contact_phone) <= 40),
  -- The vendor's own PMRFP company, when its email matches exactly one.
  vendor_organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (property_id, organization_id) REFERENCES pm_properties(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pm_property_vendors_property_idx ON pm_property_vendors(property_id);
CREATE INDEX IF NOT EXISTS pm_property_vendors_org_idx ON pm_property_vendors(organization_id);

-- Maintenance, inspections and repairs for one property. A repeating task,
-- once done, is followed by the next one (repeat_months after its due date).
CREATE TABLE IF NOT EXISTS pm_property_tasks (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  property_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  created_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  details TEXT CHECK (details IS NULL OR length(details) <= 2000),
  kind TEXT NOT NULL DEFAULT 'maintenance' CHECK (kind IN ('maintenance','inspection','repair','other')),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('urgent','high','normal','low')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  due_on TEXT CHECK (due_on IS NULL OR due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  repeat_months INTEGER NOT NULL DEFAULT 0 CHECK (repeat_months IN (0,1,3,6,12)),
  vendor_id TEXT REFERENCES pm_property_vendors(id) ON DELETE SET NULL,
  completed_at TEXT,
  completed_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (property_id, organization_id) REFERENCES pm_properties(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pm_property_tasks_property_idx ON pm_property_tasks(property_id, status, due_on);
CREATE INDEX IF NOT EXISTS pm_property_tasks_org_idx ON pm_property_tasks(organization_id, status, due_on);

-- Which existing records belong to a property. record_id points at
-- service_contracts, vendor_certificates, bid_comparisons, emergency_rosters
-- or rfp_posts; the app checks the record is the same company's before
-- linking, and ignores a link whose record has since been deleted.
CREATE TABLE IF NOT EXISTS pm_property_links (
  property_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  record_type TEXT NOT NULL CHECK (record_type IN ('contract','certificate','comparison','roster','rfp')),
  record_id TEXT NOT NULL CHECK (length(record_id) BETWEEN 1 AND 64),
  created_by TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (property_id, record_type, record_id),
  FOREIGN KEY (property_id, organization_id) REFERENCES pm_properties(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pm_property_links_org_idx ON pm_property_links(organization_id, record_type, record_id);

-- What happened to a property and who did it. Written by the app in the same
-- batch as the change; never edited. subject is a short label (a task title,
-- a vendor name, a linked record's title), never free notes or contact details.
CREATE TABLE IF NOT EXISTS pm_property_activity (
  id TEXT NOT NULL PRIMARY KEY CHECK (length(id) = 36),
  property_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  user_id TEXT REFERENCES users_profile(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN (
    'property_added','property_updated','property_archived','property_restored',
    'vendor_assigned','vendor_updated','vendor_removed',
    'task_added','task_updated','task_done','task_reopened','task_deleted',
    'record_linked','record_unlinked')),
  subject TEXT CHECK (subject IS NULL OR length(subject) <= 200),
  record_type TEXT CHECK (record_type IS NULL OR record_type IN ('contract','certificate','comparison','roster','rfp')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (property_id, organization_id) REFERENCES pm_properties(id, organization_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS pm_property_activity_property_idx ON pm_property_activity(property_id, created_at DESC);
