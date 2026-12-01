# Registration audit (P0-A)

Date: 2026-11-29. Branch `claude/registration-lead-intel`, cut from `origin/master` at 46d1f10.
Method: read the code paths end to end. No production data, logs or mailboxes were read.
Personal data from the two sample emails is not copied here.

## Which code is live

Production has run on Dev's Hostinger VPS with Cloudflare D1 since Nov 27, 2026.
- `isVpsNativeAccountSignup()` (`src/lib/d1/staging-config.ts`) selects the native sign-up path.
- `deploy/vps/README.md` says production runs with `PMRFP_VPS_LIVE_AUTH=enabled`. That comes from the repo; the server itself was not checked.
- The worker code in `workers/d1-api/` runs inside the VPS web process (`src/lib/d1/vps-customer.ts`), so it ships with a master deploy.
- D1 schema changes (new tables or columns) are applied by hand by Dev, before the code that needs them is merged.

The two sample emails (Nov 24 and Nov 26) were sent by the Supabase path, which ran before the switch.

## The sign-up paths

| Path | Where | Admin email today |
|---|---|---|
| Native email sign-up (live) | `signUpAction` native branch → worker `/v1/account/signup-request` → link → `/v1/account/signup-confirm` | **None** |
| Native Google (live) | `/api/auth/callback/google` → `provisionVpsGoogleProfile` → `chooseRoleAction` native branch | **None** |
| Native onboarding (live) | `completeOnboardingAction` native branch → worker `/v1/account/onboarding` | **None** (also no welcome email and no GHL sync) |
| Supabase magic link | `signUpAction` → `signInWithOtp` | `sendAdminNewSignup`, at account creation |
| Supabase password | `signUpAction` → `auth.signUp` | `sendAdminNewSignup`, at account creation |
| Supabase Google | `chooseRoleAction` | `sendAdminNewSignup`, at role pick |
| Supabase onboarding | `completeOnboardingAction` | None (welcome email and GHL sync only) |

## Root causes (confirmed in code)

1. **The name is never asked for (capture gap, not a template bug).**
   - `src/components/home-v3/signup-flow.tsx` shows the name field only for community-offer links (`askName = !!p.offer`).
   - Its comment says "name and company are asked at onboarding". `src/components/forms/onboarding-form.tsx` asks for the company name only.
   - So an email sign-up never has a person's name. `users_profile.full_name` is written as `""` (native: `finishCustomerSignup`; Supabase: the `full_name` metadata).
   - Native Google sign-ups lose the name too: `verifyGoogleSignIn` keeps only the email and subject, not the `name` claim.
   - The sample emails show "(not given)" because the value never existed. The template reported it faithfully.

2. **The specific trade is collected but left out of the email (projection gap).**
   - The sign-up trade and region chips are saved: Supabase auth metadata `pref_categories` and `pref_regions`; native `_auth_source_metadata.raw_user_meta_data`.
   - Onboarding writes them for real to `organization_categories` and `organization_regions`.
   - `sendAdminNewSignup` takes only email, name, role and method. Its role label comes from a fixed map ("Trade company", "Supplier").

3. **The email fires at the wrong moment (event-timing gap).**
   - On the Supabase paths it fires at account creation, before email confirmation ("confirmation pending") and before onboarding, so trade, company and region do not exist yet.
   - Nothing fires when onboarding completes, which is when the lead becomes useful.
   - There is no qualified-lead event and no dedupe key.

4. **The live path sends nothing.**
   - Since Nov 27 no native path calls an admin email.
   - New sign-ups on the live site are visible only in `/admin/users`.
   - Native onboarding also skips the welcome email and the GHL sync that the Supabase branch runs. This is recorded as a finding and is not changed in this branch: both reach registrants or an external CRM, so they need Rishon's decision.

5. **The link is generic.** The button points to `/admin/users`, and no `/admin/users/{id}` page exists.

6. **The email carries the customer referral P.S.** `layout()` adds it unless `referralPs: false` is passed, and `sendAdminNewSignup` does not pass it.

7. **No lifecycle separation.**
   - `users_profile` has `onboarding_completed` only. Verified, qualified, activated and paid are not separate states.
   - Verified is implicit on the native path, because the worker refuses onboarding without `emailVerified`.

## Other findings

- **HTML injection in an admin email.** `sendAdminContactEmail` interpolates name, email, request type and message without `escHtml`. It is pre-existing and fixed in this branch, because it is the same class of bug.
- **No storage for objective, position or supplier business model.** D1 and Supabase have no column for them. A migration draft for Dev is in `proposals/`.
- **Qualification does not depend on a company email** (spec rule). Nothing in the current flow demands one, and this branch adds no such rule.

## Spec items not checked here

- Whether the Nov 24 and Nov 26 sample accounts later confirmed their email. That needs production data and was not read.
- Pricing and entitlement consistency (P0-D) was not audited this session; see `BACKLOG.md`.
