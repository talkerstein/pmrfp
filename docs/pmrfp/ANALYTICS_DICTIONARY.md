# Analytics dictionary

Written December 6, 2026. The list of allowed first-party events is `src/lib/tracking/events.ts`; that
file wins if this one disagrees.

Status words: **Live** = records on pmrfp.com today. **Not on live** = the code exists only on the old
Supabase path, so the live server never records it. **After PR** = a draft pull request makes it live.
🟡 = expected from the code, not yet confirmed in live data.

## Three measuring systems

| System | What it sees | Where to read it | Limits |
|---|---|---|---|
| First-party tables in D1 | Every visitor, no cookies needed: daily visitors, page views, referrers, tender views, first landing page, sign-up source, funnel events | `/admin/analytics`, `/admin/command-center`, the Monday admin email | Built by us; only as good as the events we record |
| Google Analytics 4 | Visitors who accept cookies (about 1 in 5) | GA4 property in the founder's Google account | Undercounts; never use it for totals |
| Google Search Console | Search impressions, clicks, queries | Search Console | Search only |

First-party tracking data is purged after 13 months (weekly `site-tracking-purge` job).

## First-party funnel events (`site_events`)

Recorded by the server unless marked "browser". The browser may only report the events in
`CLIENT_EVENTS`, so nobody can fake a sign-up or a sale through the `/api/t` beacon.

**The live database refuses unknown event names.** `site_events` on D1 has a CHECK constraint
(`site_events_event_check`) listing exactly the names below. A new name needs Dev's SQL on live D1
first; code that sends a name the CHECK refuses makes the whole batched write fail, taking other events
with it. Order: SQL first, then the code.

| Event | Meaning | Recorded by | Status |
|---|---|---|---|
| `signup_viewed` | Sign-up page opened | browser | Live 🟡 |
| `signup_step` | A sign-up form step completed | browser | Live 🟡 |
| `signup_started` | Sign-up form submitted and passed checks | server | Deployed Dec 6 (PR 279); first real sign-up not seen yet |
| `signup_completed` | The account exists | server | Deployed Dec 6 (PR 279), first real sign-up not seen yet: email sign-ups when the emailed link is opened; Google sign-ups once, when the role is saved (`method: google`) |
| `email_confirmed` | The emailed link was opened | server | Deployed Dec 6 (PR 279), first real sign-up not seen yet: on live the account is created by the emailed link, so this fires with `signup_completed` |
| `onboarding_step` | How far the company form got | server | Not confirmed on live ❓ |
| `onboarding_completed` | Company set-up saved | server | Deployed Dec 6 (PR 279; once per account); first real sign-up not seen yet |
| `pricing_viewed` | Pricing page opened | browser | Live 🟡 |
| `upgrade_clicked` | An upgrade button was clicked (prop `placement` says which) | browser | Live 🟡 |
| `checkout_started` / `checkout_failed` | Stripe Checkout session created / failed | server | Live 🟡 |
| `checkout_completed` | Stripe confirmed payment | server (webhook) | Not on live: the live webhook path returns before recording it, and live webhooks run in a separate writer container that needs Dev to update |
| `trial_started` | Free trial began | server | Not on live (trials are off on the new server) |
| `trial_cta_clicked`, `trial_banner_upgrade_clicked` | Trial buttons | browser | Rare while trials are off |
| `missed_bids_card_viewed` | The "missed bids" card was seen | browser | Live 🟡 |
| `writer_started` / `writer_draft_generated` | RFP writer used | browser / server | ❓ |
| `rfp_posted`, `quote_request_posted`, `respond_to_job`, `follow_buyer`, `claim_started`, `claim_verified` | Marketplace actions | server | ❓ on the live path |
| `sealed_opened`, `award_published` | PMRFP for Towns | server | Not in use |

Saving a tender and joining the free alert box record no event today. They need two new names
(`rfp_saved`, `alert_signup`): PR 279 carries the SQL for Dev (rebuild `site_events` with the two names
added to the CHECK), and a small code PR adds the calls after that SQL runs.

## Other first-party tables

| Table | What it holds |
|---|---|
| `site_visitors`, `site_page_views`, `site_referrers` | Daily counts by hashed visitor, page and referrer |
| `rfp_views` | Tender page views |
| `landing_counts` | First landing page and campaign per visit (written by the request proxy) |
| `signup_attribution` | Where each sign-up came from |
| `digest_subscribers` | Free alert box and weekly email sign-ups, with `source` (for example `bid-alert-trade`) and consent time |
| `lifecycle_sends` | Which lifecycle email went to whom, and when |
| Sponsor clicks | Recorded by the `/go/[sponsor]` redirect |

## Google Analytics 4 events (consent-gated)

| Event | Fires when | Notes |
|---|---|---|
| `page_view` | Any page | Until PR 279 went live (Dec 6, 12:17 PM), the /check-email URL included the user's email address; older page views still carry it |
| `sign_up` | Sign-up finished | `src/lib/tracking/ga-events.ts` |
| `onboarding_complete` | Company set-up finished | Fired again when a user re-opened /onboarding (fixed in PR 279, live Dec 6) |
| `begin_checkout` | Checkout opened | `src/components/site-tracker.tsx` |
| `purchase` | Return from a paid checkout | Sends no value or transaction ID |
| `generate_lead` | Express-interest form sent | |

## The Dec 6 brief's event list, mapped

| Asked for | What we have |
|---|---|
| page_view | `site_page_views` (all visitors) and GA4 `page_view` |
| registration_started / completed | `signup_started` / `signup_completed` (after PR 279) |
| email_verified | `email_confirmed` (after PR 279) |
| onboarding_started / completed | `onboarding_step` / `onboarding_completed` (after PR 279) |
| opportunity_viewed | `rfp_views` |
| opportunity_saved | `rfp_saved` (after Dev's SQL from PR 279, then a small code PR) |
| alert_created | `digest_subscribers` rows today; `alert_signup` after Dev's SQL and a small code PR |
| pricing_viewed, upgrade_clicked, checkout_started | Same names, live 🟡 |
| checkout_completed, subscription_activated | `checkout_completed` (not on live; Stripe is the truth until fixed) |
| paywall_viewed, premium_feature_viewed | Partly: `missed_bids_card_viewed`; dashboard card events after `claude/honest-matches` |
| campaign_clicked | `landing_counts` (UTM and first landing page) |
| advertisement_clicked | Sponsor clicks via `/go/[sponsor]` |
| profile_updated, search_performed, search_no_results, opportunity_shared, opportunity_dismissed, opportunity_matched, business_profile_viewed, recommendation_requested, subscription_upgraded/cancelled, payment_failed, referral_created/converted, advertisement_viewed, ai_analysis_requested/rated | Not recorded. Add each only when a decision depends on it. |
