-- Reconnect five member logos that are already in the site (public/logos/) to
-- their directory listings (requested 2026-12-08 by Rishon: "For those who
-- signed up see if u can find their logos").
--
-- Each file was added in September 2026, when the listing was created, and
-- the Supabase listing pointed at it. On the live database these five rows
-- have no logo (checked on pmrfp.com 2026-12-08: the directory and each
-- profile show initials), so the files are unused.
--
-- Run once against the production application D1 database. Safe to re-run:
-- a row that already has a logo is left alone, so a logo a member uploads
-- later is never replaced.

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

-- Check: should list the five slugs, each with its /logos/ path.
select slug, logo_url from organizations
 where slug in ('brickstone-construction', 'orbit-landscaping', 'pelican-painters',
                'riaboy-mechanical', 'smart-choice-windows-and-doors')
 order by slug;
