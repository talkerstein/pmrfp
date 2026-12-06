# Data architecture

Written December 6, 2026, from the code. What is deployed on the server is Dev's team's to confirm.

## The live setup

- **Website:** a Next.js 16 app on a Hostinger VPS (container `pmrfp-native-auth-candidate`, settings in
  `deploy/vps/canonical-native-auth.compose.yaml`). A push to `master` deploys it through GitHub Actions
  (`.github/workflows/deploy-vps.yml`).
- **Live database:** Cloudflare D1. The app reaches it over HTTPS:
  - `src/lib/d1/http-binding.ts` (`vpsAppDatabase()`) goes through the `pmrfp-vps-d1-transport` Worker when
    `PMRFP_VPS_D1_TRANSPORT_KEY` is set, otherwise the Cloudflare REST API.
  - The transport Worker (`workers/d1-api/vps-d1-transport.ts`) accepts only the VPS, with a bearer key,
    one SQL statement at a time, and checks an authority marker row before every batch.
- **Customer gateway:** sessions, onboarding, saved tenders and billing run in the app process
  (`src/lib/d1/vps-customer.ts` calls `workers/d1-api/customer-auth.ts`). Changes there deploy with the site.
- **Stripe webhooks:** nginx sends them to a relay and then a separate container
  (`pmrfp-stripe-d1-writer`) with its own release folder. **A site deploy does not update it.** Billing
  code changes need Dev to recreate that container.
- **Supabase:** a recovery copy only. Code that reads only Supabase does not work on the live site.

## Switches that decide the live path

`PMRFP_VPS_LIVE_AUTH=enabled`, `PMRFP_VPS_CUSTOMER_ENGINE=d1`, `PMRFP_BOARD_BACKEND=d1`,
`PMRFP_TAXONOMY_BACKEND=d1`, Supabase URL and keys blank. In code: `isVpsLiveCustomerAuth()` and
`usesD1CustomerAuth()` in `src/lib/d1/staging-config.ts`. A copy of the repo with no `.env.local` runs in
demo mode with sample data.

## Schema

- Full app schema snapshot: `d1/production-staging-copy-2026-11-05.sql` (117 tables).
- Tables and columns Dev applies by hand: `deploy/vps/*.sql`.
- Auth database: `workers/auth-preview/schema.sql`.
- There is no automatic D1 migration folder. **Schema changes go through Dev's team only.** A pull
  request that needs one writes the SQL under "Needs Dev" and degrades gracefully until it is applied.

## Writing a new live read or write

Follow `src/lib/d1/vps-billing-account.ts`: a function in `src/lib/d1/vps-<feature>.ts` that takes
`db = vpsAppDatabase()`, validates IDs, binds only `?` parameters, compares dates with `julianday()`,
passes lists through `json_each(?)`, puts the access check inside the SQL, checks `success`, and throws
`D1ApiError` on failure. Writes include the authority marker (`customerAppAuthority` in
`src/lib/d1/contracts.ts`) and are never retried blindly.

## Main tables

- Accounts: `users_profile`, `organizations`, `organization_members`
- Plans: `subscriptions`, `trade_trials`, `intel_access`, `_billing_subscription_state`
- Board: `rfp_posts`, `saved_rfps`, `feed_health`
- Tracking: see `ANALYTICS_DICTIONARY.md`
- Email: `email_consents`, `email_suppressions`, `lifecycle_sends`, `digest_subscribers`

## Entitlement (who gets Trade Pro)

Decided on the server from D1 (`workers/d1-api/customer-session.ts`): an active trade or supplier
organization with an `active` or `comped` subscription on the `pro` or `featured` tier, or an active row in
`trade_trials`. Tender details are gated on the server, never only in the browser.
