# What PMRFP already has, measured against the blueprint

Audit date: 2026-12-01. Read from the code on `master` (commit `de4d6f1`). Nothing was changed on the live site.
"Unverified" means the code suggests it but it was not confirmed.

Live site: Next.js on the VPS with Cloudflare D1. Supabase is a recovery copy only. New D1 tables are applied by hand by Dev (`docs/registration/AUDIT.md:13`).

## The six pillars

| Pillar | Built | Half built | Not built |
|---|---|---|---|
| Procurement | Tender import and listing (`src/lib/tenders/*`, `rfp_posts`). Private RFP draft to publish with admin review (`pm-dashboard/rfps/new`, `src/lib/d1/vps-rfp-post.ts`). Bids (`rfp_interests`). Shortlist and award (`src/lib/pm-jobs/decisions.ts`). Scope templates (`rfp-templates`). | Vendor invitations: towns and bid comparison only (`town_invites`). `/platform/invite` says nothing sends yet. | Duplicate an RFP. Invite-only RFPs. |
| Reputation | Company profiles (`directory/[slug]`). Projects and photos (`case_studies`). | Claims: contract winners and buyers only (`winner_claims`, `buyer_claims`); the directory "claim" button just links to sign-up. Reviews: collected and moderated (`vendor_reviews`, `review_invites`) but no owner reply and no report button. Google ratings: a manual script that writes to Supabase, so it cannot update the live site (`scripts/sync-google-ratings.mjs`). Insurance: status and hidden policy number, no document check (unverified). | HomeStars, Houzz or any other outside rating. |
| Social | The forum (`forum_threads`, `forum_posts`, votes, karma). | Follows: buyers, towns and forum rooms only (`buyer_follows`). Endorsements: people, not companies (`talent_endorsements`). | Company walls, posts, feed, company follows, reactions, in-app notifications. `/platform/feed` is sample data (`docs/platform/backend-needs.md`). The notification checkboxes on `/dashboard/settings` save nothing. |
| Intelligence | Permits (`permit_leads`), awards (`award_history`), major projects, buyer directory, alerts (`api/cron/*-alerts`), feed health (`/admin/feed-health`). | Watchlists: saved tenders and buyer follows only. | Saved searches. |
| Business growth | Share images (7 `opengraph-image.tsx`), widgets (`src/app/embed/*`), trusted-trades pages (`trusted/[handle]`), token links for reviews, certificates and bid sheets. | Inquiries land in `contact_requests`, visible to admins only; trades get an email, no inbox. | Referral codes and a referrals table (`src/lib/refer/actions.ts` is a form plus GHL). |
| Business tools | Vendor roster and saved vendors, insurance expiry reminders (`vendor_certificates`, `api/cron/vendor-cert-reminders`), contracts and renewals, bid comparison. | Notes: short fields on single records only. Teams: member roles and join requests, no teammate invite, no seats. | A general private vendor notes feature. `/platform/automations` is sample data. |

Onboarding: role choice, sign-up, email confirmation and the company finish checklist are built (`dashboard/company/finish`, `src/lib/organizations/listing-steps.ts`). The furthest step is recorded in `onboarding_steps`; whether a returning user is taken back to that step is unverified.

## Plumbing the agent layer can reuse

| Need | Status | Where |
|---|---|---|
| Admin sign-in and admin pages | Built | `src/lib/access/access.ts`, about 36 pages under `src/app/[lang]/admin` |
| Machine caller auth | Half | One shared `CRON_SECRET` (`src/lib/cron-auth.ts`). No per-agent keys. |
| Scheduled jobs | Built | 37 schedules in `vercel.json`, run as VPS timers (`deploy/vps/render-cron-units.mjs`). The 13 alert email timers are paused (`GROWTH.md`). |
| Job queue, leases, retries, dead letters | Missing | Added in dry run in `src/lib/ops/runtime.ts`. |
| Idempotency | Half | Per feature, through unique keys (`lifecycle_sends`, `lead_alert_log`, `stripe_webhook_events`). |
| Audit log | Built | `audit_logs`, `src/lib/audit.ts`, `/admin/audit-logs` |
| First-party analytics | Built | `site_events`, `landing_counts`, `signup_attribution`, `/admin/analytics`, `/admin/signups` |
| Email with consent and unsubscribe | Built | `src/lib/email/send.ts`, `email_consents`, `email_suppressions` |
| Cold outreach queue | Half | `scripts/send-outreach.mjs` has a dry run, a kill window and a daily cap of 15. No suppression-list check was found in it (unverified). Approval is Rishon's "send", by hand. |
| Approval inbox | Missing | Rules added in `src/lib/ops/policy.ts`. No screen yet. |
| Billing and entitlements | Built | Stripe webhook to D1, `src/lib/entitlement/*`, founding lifetime rows |
| Feature flags and kill switch | Half | Env toggles only. A kill switch for agents is in `src/lib/ops/runtime.ts`. |
| Experiment registry | Missing | Not started. |

## Where the blueprint and the code disagree

1. The blueprint treats company walls and feeds as a Day 22 to 40 build. Today that whole layer is sample screens. It is the largest new build in the plan, and the Nov 24 value research said the gap is use, not features.
2. "Recover dead listings" assumes a company can claim an unowned record. That flow does not exist for the directory. Recovery work for listings is blocked until it does.
3. Referral loops assume invitation records with tokens and attribution. Token links exist for other things, but there is no referrals table.
4. The blueprint wants durable queue and approval tables. Those need Dev. The draft is in `deploy/vps/ops-queue.sql`, not applied.
5. A staging environment with test accounts is assumed. The repo has preview workers and `scripts/create-test-users.mjs`; whether a full staging copy is running is unverified.
6. Some admin code still reads Supabase with no D1 path (`src/lib/admin/intel-actions.ts`, `src/lib/match/data.ts`, `src/lib/data/liquidity.ts`). Whether the live site reaches them is unverified.
