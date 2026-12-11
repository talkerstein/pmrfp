-- Add Gold Star Appliance Repair to the trade directory (requested 2026-12-08 by Rishon).
-- Source: goldstarappliancerepair.ca (home page, read 2026-12-08). Logo:
-- public/logos/goldstar-appliance-repair.png (their published logo, 400x400).
-- Phone and email are the ones the site itself publishes.
-- Run once against the production application D1 database. Idempotent: a
-- re-run updates the same row and skips trades, areas and property types it
-- already has. Same shape as the Orbit Landscaping listing.

insert into organizations (
  id, name, slug, organization_type, website, phone, email, logo_url,
  city, province, country,
  short_description, full_description,
  emergency_service, verified, featured, is_demo,
  profile_status, public_contact_visibility, status
) values (
  'd6c656e3-ec9e-43e5-95d7-eb23d982185e',
  'Gold Star Appliance Repair',
  'goldstar-appliance-repair',
  'trade_company',
  'https://www.goldstarappliancerepair.ca',
  '905-218-3567',
  'goldstarappliancerepairca@gmail.com',
  '/logos/goldstar-appliance-repair.png',
  'Toronto',
  'Ontario',
  'Canada',
  'Family-run appliance repair and installation across Toronto and the GTA: fridges, stoves and ovens, dishwashers, washers and dryers. Residential and commercial.',
  'Gold Star Appliance Repair is a family-operated appliance repair company serving Toronto, the Greater Toronto Area and Ottawa, including Scarborough, Etobicoke, Vaughan and the York, Peel, Durham and Halton regions. Its technicians repair and install refrigerators and wine fridges, stoves, ovens and ranges, dishwashers, and washers and dryers, and also service air ducts and vents. They work on major brands including Samsung, LG, Whirlpool, KitchenAid, Frigidaire, Kenmore, Maytag, Bosch, Miele and Jenn-Air, for residential and commercial clients, including commercial refrigeration. Parts and labour come with a warranty, and the service-call fee is deducted from the repair cost.',
  0, 0, 0, 0,
  'approved', 'show_contact', 'active'
)
on conflict (slug) do update set
  name = excluded.name,
  website = excluded.website,
  phone = excluded.phone,
  email = excluded.email,
  logo_url = excluded.logo_url,
  city = excluded.city,
  province = excluded.province,
  short_description = excluded.short_description,
  full_description = excluded.full_description,
  profile_status = excluded.profile_status,
  public_contact_visibility = excluded.public_contact_visibility,
  status = excluded.status,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now');

-- Trade: appliance repair (repairs and installs of household and commercial appliances).
insert into organization_categories (id, organization_id, category_id)
select lower(hex(randomblob(16))), o.id, c.id
  from organizations o, trade_categories c
 where o.slug = 'goldstar-appliance-repair' and c.slug = 'appliance-repair'
on conflict (organization_id, category_id) do nothing;

-- Service area: GTA-wide (the GTA region plus its 9 cities) and Ottawa, as the site states.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'goldstar-appliance-repair'
   and r.slug in ('greater-toronto-area', 'toronto', 'north-york', 'vaughan', 'richmond-hill',
                  'markham', 'mississauga', 'brampton', 'oakville', 'burlington', 'ottawa')
on conflict (organization_id, region_id) do nothing;

-- Property types: residential buildings and rentals, plus mixed-use and offices.
insert into organization_property_types (id, organization_id, property_type_id)
select lower(hex(randomblob(16))), o.id, p.id
  from organizations o, property_types p
 where o.slug = 'goldstar-appliance-repair'
   and p.slug in ('condominium', 'rental-residential', 'townhome-complex',
                  'single-family-rental-portfolio', 'mixed-use-property', 'commercial-office')
on conflict (organization_id, property_type_id) do nothing;
