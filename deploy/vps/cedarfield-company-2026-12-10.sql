-- Cedarfield Construction: create the company for a member whose set-up never
-- finished (Dec 10, 2026). He signed up, but the company step never ran, so his
-- account has no company and the Company Profile page could not save.
--
-- What this does, for the account with email rhalau@cedarfield.ca only:
--   1. creates "Cedarfield Construction Ltd." with the main phone, email and
--      website from the company's own site (cedarfield.ca), Toronto, Ontario;
--   2. makes him its owner;
--   3. lists it under General Contracting, Greater Toronto Area;
--   4. marks his set-up finished.
-- Every step is skipped if he already belongs to a company (for example he
-- finished set-up himself before this ran), so running it twice, or after he
-- did it, changes nothing.
--
-- Run step 0 first and check it shows one row, role 'trade' or 'supplier'.

-- 0. Look first (read only).
select id, email, primary_role, status, onboarding_completed,
       (select count(*) from organization_members m where m.user_id = u.id) as companies
from users_profile u
where lower(email) = 'rhalau@cedarfield.ca';

-- 1. The company.
insert into organizations (id, name, slug, organization_type, website, phone, email,
  city, province, country, public_contact_visibility, profile_status, risk_flagged)
select 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29', 'Cedarfield Construction Ltd.',
  'cedarfield-construction-ltd-c58340cc',
  case when u.primary_role = 'supplier' then 'supplier' else 'trade_company' end,
  'https://www.cedarfield.ca', '416-686-8838', 'contact@cedarfield.ca',
  'Toronto', 'Ontario', 'Canada', 'request_intro', 'approved', 0
from users_profile u
where lower(u.email) = 'rhalau@cedarfield.ca'
  and u.status = 'active'
  and u.primary_role in ('trade', 'supplier')
  and not exists (select 1 from organization_members m where m.user_id = u.id)
  and not exists (select 1 from organizations o where o.id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29');

-- 2. He owns it (only if step 1 made it and he has no other company).
insert into organization_members (id, organization_id, user_id, role)
select lower(hex(randomblob(16))), 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29', u.id, 'owner'
from users_profile u
where lower(u.email) = 'rhalau@cedarfield.ca'
  and exists (select 1 from organizations o where o.id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29')
  and not exists (select 1 from organization_members m where m.user_id = u.id);

-- 3. Trade and area (he can change both on his Company Profile page).
insert into organization_categories (id, organization_id, category_id)
select lower(hex(randomblob(16))), 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29', c.id
from trade_categories c
where c.slug = 'general-contracting'
  and exists (select 1 from organizations o where o.id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29')
  and not exists (select 1 from organization_categories x
                  where x.organization_id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29' and x.category_id = c.id);

insert into organization_regions (id, organization_id, region_id)
select lower(hex(randomblob(16))), 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29', r.id
from regions r
where r.slug = 'greater-toronto-area'
  and exists (select 1 from organizations o where o.id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29')
  and not exists (select 1 from organization_regions x
                  where x.organization_id = 'c58340cc-3dd0-4c98-a7bc-6c9dd89d1d29' and x.region_id = r.id);

-- 4. Set-up finished, now that he has a company.
update users_profile
set onboarding_completed = 1, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
where lower(email) = 'rhalau@cedarfield.ca'
  and exists (select 1 from organization_members m where m.user_id = users_profile.id);

-- 5. Check: one row, company Cedarfield Construction Ltd., onboarding_completed 1.
select u.email, u.onboarding_completed, o.name, o.slug, o.profile_status
from users_profile u
join organization_members m on m.user_id = u.id
join organizations o on o.id = m.organization_id
where lower(u.email) = 'rhalau@cedarfield.ca';
