# Supplier advertising: current state (checked 2 December 2026)

What already exists in the repository before the supplier advertising build, read from
the code on `master` at `765decf`. Nothing here is taken from the spec's assumptions.

## In plain English

- PMRFP already sells **sponsorships** (one trade × one province/state, a national tier
  and an email-only tier). The code for selling, approving, showing and counting them is
  real and has tests (`src/lib/sponsors/*`, `docs/sponsorships.md`).
- That system was built for the **old Supabase database**. Since 27 November the live
  site runs on **Cloudflare D1** on Dev's server. Sponsor *display* and *click/impression
  counting* were ported to D1. Sponsor **card payment was not**: the live billing writer
  (`src/lib/stripe/d1-rehearsal.ts`) rejects any subscription that is not Trade Pro or
  Award Intelligence, so a paid sponsorship checkout today would fail and Stripe would
  keep retrying. In practice `/advertise` is enquiry-only unless the
  `STRIPE_PRICE_SPONSOR_*` variables are set.
- Counting is aggregate only: impressions = "half the card was on screen once",
  buffered in memory and written once a minute; clicks through `/go/<slug>`. No
  viewability timer, no decision record, no dedup per page view, no inquiry flow, no
  advertiser self-service, no advertiser report except the admin's.
- The "Ad manager" pages under `/platform/ads` are a **design demo on sample data**,
  hidden from everyone except signed-in admins. They do not store, bill or deliver.
- Whether any paid sponsor row exists in production D1 is **unknown** from this
  session (no Cloudflare access). Dev can check with the query at the end.
- No traffic or audience history for ad placements is available to this session.
  Forecasts must say "Insufficient history".

## Map of what exists

| Area | Real files / tables | Notes |
| --- | --- | --- |
| Public sponsor page | `src/app/[lang]/(v3)/advertise/{page,actions,enquiry-form}.tsx` | Prices from `src/lib/sponsors/pricing.ts` (province $199, national $499, digest $149, "launch pricing"). Promises no third-party scripts, pixels or new cookies (checked live 2 Dec). |
| Sponsor rules (pure) | `src/lib/sponsors/model.ts` | Slot = country × trade × province × channel. Province beats national. Copy checks (no bid-like wording, no endorsement, no competitor domains, French for Québec). `EXCLUDED_ROUTES` for dashboards, admin, auth, onboarding, pricing, checkout, billing, /advertise. |
| House sponsors | `src/lib/sponsors/registry.ts` | Maple Electric Supply, Cleverpays, Talkerstein fill empty slots. Maple is a Talkerstein client shown as a house unit; not an enrolled paid sponsor. |
| Display | `src/components/sponsors/{sponsor-slot,sponsor-card,sponsor-seen}.tsx` | One card, "Sponsored" in en/fr/es (`common.sponsor`), `rel="sponsored noopener"`. Placed on RFP detail, trade pages, trade × city pages, benchmarks, major projects, forum. |
| Counting | `src/app/api/sponsors/seen/route.ts`, `src/lib/sponsors/impressions.ts`, `src/app/go/[sponsor]/route.ts` | D1 tables `sponsor_impressions`, `sponsor_clicks` (day × sponsor × placement × trade × region totals). No per-decision record, so no dedup, no measurability, no viewability. |
| Admin | `src/app/[lang]/admin/sponsors/*`, `src/lib/sponsors/{admin,actions,report}.ts` | Create, approve (copy + exclusivity check), pause, end, monthly report with CSV. D1 path exists (`isVpsLiveCustomerAuth`). |
| Sponsor data | D1 `sponsors` (one `status` for payment, approval and delivery together: draft/pending/approved/paused/ended/rejected) | Schema in `d1/0001-staging-copy.sql`. |
| Billing | `src/app/api/stripe/webhook/route.ts` → `src/lib/stripe/d1-rehearsal.ts` (live) | Live path: nginx → private relay → D1 billing writer (`deploy/vps/README.md`). Handles Trade Pro, Award Intelligence, Founding 500, Spotlight, marketplace feature. **Sponsorship not handled** (throws `subscription_mismatch`, Stripe retries). The Supabase-era sponsor handler (`src/lib/sponsors/stripe.ts`) is dead in production. |
| Stripe account | Live billing is the "PMRFP" Stripe account. The repo's local `.env.local` holds **test-mode** keys. | API version: whatever `stripe@22.2.0` pins (`new Stripe(key)` with no override). |
| Sign-in | `src/lib/access/access.ts` (`getSession`, `requireRole`), native D1 session `src/lib/d1/customer-staging-session.ts` | One organization per session (`session.organization`); admin = `admin`/`super_admin`. Demo mode (no database configured) returns synthetic sessions for local previews. |
| Organizations, roles | D1 `organizations`, `organization_members`, `users_profile`; types `src/types` | `organization_type` includes `supplier`, `trade_company`. Supplier orgs already exist. No branches, no service coverage, no product families. |
| Trade taxonomy | D1 `trade_categories` (slug), `src/lib/data/taxonomy*.ts` | Trades are slugs like `electrical`, `hvac`, `plumbing`. No supplier product-family mapping. |
| Geography | `src/lib/geo.ts`, `src/lib/regions/*`, regions table | Full province/state names; Canada and the U.S. kept apart (team rule). |
| Public opportunities | `src/app/[lang]/(v3)/rfps/page.tsx` (list), `src/app/[lang]/(v3)/rfps/[slug]/page.tsx` (detail), D1 board snapshot `src/lib/d1/board-*.ts` | Detail page has public fields (title, summary, scope text, categories, province, city, deadline). |
| Trade × region pages | `src/app/[lang]/(marketing)/trades/[category]/[city]/page.tsx` | Already carries `SponsorSlot`. |
| Private bid surfaces | `src/lib/d1/vps-bid-{inbox,comparisons,decisions}.ts`, `private-attachments*.ts`, dashboards | Must never feed ads. |
| Consent | `src/lib/consent/*`, Google Analytics key events (PR 259) | Site analytics consent exists; there is **no advertising-personalization permission**. So v1 ads are contextual only. |
| Outbox / jobs | No generic outbox table. Cron routes under `src/app/api/cron/*`, run by VPS systemd timers (`deploy/vps/render-cron-units.mjs` reads `vercel.json`). | New jobs need a `vercel.json` entry plus Dev to install the timer. |
| Email | `src/lib/email/send.ts` (Hostinger SMTP on the VPS, Resend fallback) | Real sends; local builds must use a test adapter. |
| Audit | `src/lib/audit.ts` | Supabase-era helper; no D1 ads audit table. |
| DB changes | D1 schema changes are applied **by hand by Dev** from `deploy/vps/*.sql` drafts. `db-migrations.yml` (Supabase) is manual-only now. | New tables ship as `deploy/vps/supplier-ads.sql`. |

## Confirmed gaps the build fills

1. No separate states for approval, payment, inventory and delivery (one `status`).
2. No transactional hold before checkout, no late-payment handling, no reservation table.
3. Sponsor payment on the live D1 billing path is unsupported.
4. No signed decision, no decision log, no reason codes, no relevance scoring.
5. No rendered / measurable / viewable split, no one-second rule, no dedup per page view.
6. No click token: `/go/<slug>` accepts any `p`, `t`, `r`; the destination is the sponsor's single URL.
7. No supplier inquiry ("request a materials quote") flow.
8. No advertiser self-service, advertiser report, inquiry inbox or CSV for the advertiser.
9. No branches, service coverage or product-family taxonomy.
10. No list-page inline unit.

## Decisions taken for the build (reversible)

- **Keep the existing sponsor system running.** The new system lives in new `ad_*` D1
  tables behind `PMRFP_ADS_ENABLED` (off). Existing sponsor rows count as **legacy
  entitlements**: a new hold is refused for any inventory key a holding legacy sponsor
  covers, and pages keep rendering the legacy card where the legacy sponsor owns the key.
- **Contextual only.** No advertising-personalization permission exists, so profile
  attributes are never used. Same for cross-page frequency caps (no new cookie).
- **Inventory unit unchanged:** country × province/state × trade, plus national.
- **Billing:** a dedicated, signature-checked ads consumer plus a branch in the live D1
  billing writer, so ad events never fall into the "unsupported" path. Test-mode
  Checkout uses server-side amounts; live mode refuses to run without explicit Price IDs.

## For Dev: check for existing paid sponsors

```sql
SELECT id, slug, name, tier, country, trades, regions, start_date, end_date, status
FROM sponsors WHERE status IN ('pending','approved','paused') ORDER BY created_at;
```
