-- Give 11 directory members their logo (requested 2026-12-08 by Rishon:
-- "For those who signed up see if u can find their logos"). On the live
-- database these rows have no logo (checked on pmrfp.com 2026-12-08: the
-- directory and each profile show initials).
--
-- Part 1, six logos already in the site: each file was added to
-- public/logos when the listing was made (September and October 2026) and
-- the Supabase listing pointed at it; the rows on the current database lost
-- the link.
--
-- Part 2, five logos added 2026-12-08: each taken from the company's own
-- website (the site its PMRFP profile lists), checked by eye on a white
-- background, trimmed and centred on a 400x400 square like the others:
--   bsd-renovations             bsdrenovations.ca (site header)
--   imperial-windows-and-doors  imperial-windowsanddoors.com (site header)
--   baths-only                  bathsonly.ca (site header)
--   blueprint-cabinets-bwjl     blueprintcabinets.ca (site logo, colour)
--   wepower-electric-inc-glyk   wepowerelectric.ca (site logo, colour version;
--                               the header's white one vanishes on white)
--
-- Run once against the production application D1 database. Safe to re-run:
-- a row that already has a logo is left alone, so a logo a member uploads
-- later is never replaced.

-- Part 1: logos already in the site.

update organizations
   set logo_url = '/logos/brickstone-construction.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'brickstone-construction'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/orbit-landscaping.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'orbit-landscaping'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/pelican-painters.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'pelican-painters'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/riaboy-mechanical.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'riaboy-mechanical'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/smart-choice-windows-and-doors.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'smart-choice-windows-and-doors'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/waterworks-plumbing.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'waterworks-plumbing'
   and (logo_url is null or trim(logo_url) = '');

-- Part 2: logos added 2026-12-08.

update organizations
   set logo_url = '/logos/bsd-renovations.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'bsd-renovations'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/imperial-windows-and-doors.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'imperial-windows-and-doors'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/baths-only.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'baths-only'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/blueprint-cabinets-bwjl.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'blueprint-cabinets-bwjl'
   and (logo_url is null or trim(logo_url) = '');

update organizations
   set logo_url = '/logos/wepower-electric-inc-glyk.png',
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
 where slug = 'wepower-electric-inc-glyk'
   and (logo_url is null or trim(logo_url) = '');

-- Check: should list the 11 slugs, each with its /logos/ path.
select slug, logo_url from organizations
 where slug in ('brickstone-construction', 'orbit-landscaping', 'pelican-painters',
                'riaboy-mechanical', 'smart-choice-windows-and-doors', 'waterworks-plumbing',
                'bsd-renovations', 'imperial-windows-and-doors', 'baths-only',
                'blueprint-cabinets-bwjl', 'wepower-electric-inc-glyk')
 order by slug;
