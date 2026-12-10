-- Fill in missing contact details and service areas on six directory
-- listings (requested 2026-12-10 by Rishon). Every value below is published
-- on the company's own website and was read on 2026-12-10 by the portfolio
-- importer (see /admin/portfolio-imports for the source page of each one):
--
--   waterworks-plumbing      waterworkscanada.com/contact/
--   brickstone-construction  brickstone-construction.com/contact
--   hetz-electrical          hetzelectrical.com/get-a-quote, /about
--   orbit-landscaping        orbitlandscaping.ca, /areas
--   baths-only               bathsonly.ca/contact/, /completed-projects/
--   crystal-ball-windows     crystal-ball.ca/contact
--
-- Run once against the production application D1 database. Safe to re-run.
--
-- Rules this file follows:
--   * A field is written only when it is empty today. Anything the company or
--     an admin already entered is left exactly as it is.
--   * Service areas are only added, never removed, and only for regions the
--     company's website names. A region slug that does not exist is skipped.
--   * public_contact_visibility is not touched: a company whose contact
--     details are hidden today stays hidden.
--   * Nothing is claimed about insurance, WSIB, licences or years in business.
--   * Opening hours are not here: listings have no hours field. (Only Orbit
--     Landscaping publishes hours: Sun to Thu 7 am to 7 pm, Fri 7 am to 5 pm.)
--   * Gold Star Appliance Repair is not here: its listing is created by
--     deploy/vps/listing-goldstar-appliance-repair.sql, phone and areas included.
--
-- Optional look before running (and again after, to see what changed):
--   select slug, phone, email, city, public_contact_visibility from organizations
--    where slug in ('waterworks-plumbing','brickstone-construction','hetz-electrical',
--                   'orbit-landscaping','baths-only','crystal-ball-windows');

-- Part 1: phone numbers (only where the listing has none).

update organizations
   set phone = '416-489-0000', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'waterworks-plumbing' and (phone is null or trim(phone) = '');

update organizations
   set phone = '416-879-7781', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'brickstone-construction' and (phone is null or trim(phone) = '');

update organizations
   set phone = '647-879-4389', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'hetz-electrical' and (phone is null or trim(phone) = '');

update organizations
   set phone = '437-324-6505', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'orbit-landscaping' and (phone is null or trim(phone) = '');

update organizations
   set phone = '416-712-1119', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'baths-only' and (phone is null or trim(phone) = '');

-- crystal-ball.ca shows 416-227-5330 on its contact page. A second number
-- (647-622-3226) appears only in the site's hidden page data and is not used.
update organizations
   set phone = '416-227-5330', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'crystal-ball-windows' and (phone is null or trim(phone) = '');

-- Part 2: email addresses (only where the listing has none). Waterworks,
-- Orbit and Baths Only publish no email address, so they have no line here.

update organizations
   set email = 'info@brickstone-construction.com', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'brickstone-construction' and (email is null or trim(email) = '');

update organizations
   set email = 'info@hetzelectrical.com', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'hetz-electrical' and (email is null or trim(email) = '');

update organizations
   set email = 'info@crystal-ball.ca', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'crystal-ball-windows' and (email is null or trim(email) = '');

-- Part 3: service areas. Only regions the website names, matched to the
-- regions PMRFP has. Places with no PMRFP region are listed in each comment
-- and left out, not rounded up to a bigger region.

-- Waterworks names Etobicoke, Mississauga, North York, York, East York,
-- Toronto, Scarborough and Thornhill. No region for Etobicoke, York,
-- East York, Scarborough or Thornhill.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'waterworks-plumbing'
   and r.slug in ('toronto', 'north-york', 'mississauga')
on conflict (organization_id, region_id) do nothing;

-- Brickstone names Toronto (Downtown, North York, Etobicoke, Scarborough),
-- Mississauga, Brampton, Vaughan, Markham, Richmond Hill, Hamilton, Oshawa
-- and Barrie. No region for Oshawa or Barrie.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'brickstone-construction'
   and r.slug in ('toronto', 'north-york', 'mississauga', 'brampton', 'vaughan',
                  'markham', 'richmond-hill', 'hamilton')
on conflict (organization_id, region_id) do nothing;

-- Hetz names Toronto, North York, Thornhill, Richmond Hill, Maple, Woodbridge,
-- Markham, Aurora, Newmarket, Etobicoke, Mississauga, Oakville and Burlington.
-- Maple and Woodbridge are communities in Vaughan, so Vaughan is included.
-- No region for Thornhill, Aurora, Newmarket or Etobicoke.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'hetz-electrical'
   and r.slug in ('toronto', 'north-york', 'vaughan', 'richmond-hill', 'markham',
                  'mississauga', 'oakville', 'burlington')
on conflict (organization_id, region_id) do nothing;

-- Orbit names Toronto, Vaughan, Richmond Hill and Markham (with their
-- neighbourhoods), plus Scarborough, Etobicoke, East York, Aurora and
-- Newmarket on its home page, which have no region.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'orbit-landscaping'
   and r.slug in ('toronto', 'vaughan', 'richmond-hill', 'markham')
on conflict (organization_id, region_id) do nothing;

-- Baths Only names Thornhill and the Greater Toronto Area. No region for Thornhill.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'baths-only'
   and r.slug in ('greater-toronto-area')
on conflict (organization_id, region_id) do nothing;

-- Crystal Ball says its office is in Ontario and it takes projects across
-- Canada. Only Ontario is added: a Canada-wide area is the company's call.
insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), o.id, r.id
  from organizations o, regions r
 where o.slug = 'crystal-ball-windows'
   and r.slug in ('ontario')
on conflict (organization_id, region_id) do nothing;

-- Part 4: street addresses (only where the listing has none). Kept last and
-- separate: the address columns come from the original schema and no listing
-- script has written them on this database yet. If a statement here fails with
-- "no such column", skip Part 4; Parts 1 to 3 do not depend on it.
-- Orbit, Baths Only and Crystal Ball publish no street address.

update organizations
   set address_line_1 = '1212 The Queensway', postal_code = 'M8Z 1R8',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'waterworks-plumbing' and (address_line_1 is null or trim(address_line_1) = '');

update organizations
   set address_line_1 = '358 Flint Road', postal_code = 'M3J 2J4',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'brickstone-construction' and (address_line_1 is null or trim(address_line_1) = '');

update organizations
   set address_line_1 = '328 N Rivermede Rd', address_line_2 = 'Unit 11', postal_code = 'L4K 3N2',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'hetz-electrical' and (address_line_1 is null or trim(address_line_1) = '');
