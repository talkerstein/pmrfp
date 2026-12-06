# Command center numbers

Every number on `/admin/command-center`, what it means, where it comes from and
what it cannot see. The page is read-only and admin-only.

Code: `src/lib/admin/command-center/` (the rules, all pure and tested except
`load.ts`, which runs the queries), `src/components/admin/command-center/` (the
page) and `src/app/[lang]/admin/command-center/page.tsx`. Tests:
`test/unit/command-center.test.tsx` (the rules) and
`test/d1-api/command-center.test.ts` (every query, run against the D1 schema
copy in `d1/production-staging-copy-2026-11-05.sql`).

## Rules for every number

- **Source.** The live D1 application database, read each time the page loads.
  Nothing is cached except Stripe's own figures (15 minutes). The board numbers
  come from the same cached board snapshot the public pages use.
- **Time zone.** Weeks and days are Toronto time (America/Toronto), daylight
  saving included. Stored times are UTC; every query reads them through
  `strftime('%Y-%m-%dT%H:%M:%SZ', ...)` so the two stored formats (with a `T`
  or a space) compare the same.
- **Left out everywhere.** Admin accounts (`users_profile.primary_role` admin or
  super_admin), our own staff and test addresses (the lifecycle emails' list in
  `src/lib/lifecycle/rescue.ts`: pmrfp.com, pmrfp.ca, talkerstein.com,
  talkerstein.ca, example.com, throwaway mail domains, test/qa/demo addresses,
  `+test` addresses, plus anything in `LIFECYCLE_INTERNAL_EMAILS`) and demo
  companies (`organizations.is_demo = 1`). The page says how many it left out.
- **Missing data.** "Not recorded yet" means the table does not exist or the
  event has no rows yet. "Could not load" means the query failed. Neither is
  ever shown as 0. One failing query only blanks its own card.
- **Countries.** Canada and the U.S. are always counted apart.
- **Thresholds.** Every red/amber limit is in one file:
  `src/lib/admin/command-center/thresholds.ts`.

## 1. Money

Table: `subscriptions` joined to `organizations` (not demo), with the buyer's
address from `users_profile.email` (via `subscriptions.user_id`) to leave out
test purchases. Rows read: status active, comped, past_due, unpaid, trialing.
The same rule now feeds the ARR card on `/admin` (`money.ts`, shared).

| Number | Meaning |
| --- | --- |
| Paying customers | Status `active`, `amount` above 0, not a Founding lifetime purchase (`stripe_subscription_id` starting `lifetime_`). |
| Monthly or yearly | Monthly when `stripe_price_id` is the monthly Stripe price (`STRIPE_PRICE_TRADE_PRO_MONTHLY`, `STRIPE_PRICE_SEO_MONTHLY`), else when the amount is CA$29 (Trade Pro) or CA$12 (old SEO plan). Everything else is yearly. |
| Monthly revenue (MRR) | Monthly plans add their price, yearly plans their price / 12. Kept per currency, never added across currencies. A row with no amount counts at today's list price. |
| Yearly run rate (ARR) | MRR x 12. |
| Free access | Comped rows plus active rows with a CA$0 amount. Never revenue. |
| Founding lifetime | Count and one-time amounts. Never in MRR or ARR. |
| Payment failing | `past_due` plus `unpaid`: Stripe is retrying. Not counted as paying. |
| On a free trial | `trialing`. Not counted as paying. |
| Goal | CA$200 MRR by Dec 31, 2026 (GROWTH.md). Progress = MRR / 200. Subscribers needed = the gap / CA$29, rounded up. Days left are counted in Toronto dates. |
| Stripe says | Stripe's own figures (the same read as the Monday admin email, `src/lib/admin/stripe-revenue.ts`): money in = succeeded charges minus refunds over the last 30 days; active subscriptions and their list-price monthly value; payments failing. Only when `STRIPE_SECRET_KEY` is set on the server. |

Caveats:
- `amount` is the plan's list price as the billing writer stored it. Promotion
  codes are not stored with the plan, so a customer on a 100%-off code still
  counts at full price. "Stripe says" (money in) is the cash check.
- `subscriptions` has one row per company, so a company that changed plans
  shows its current plan only.
- Stripe's read covers its newest 100 charges and 100 subscriptions.

## 2. This week vs last week

Windows: **This week** = Monday 00:00 Toronto up to now. **Last week** = last
Monday 00:00 up to the same weekday and time last week, so both columns cover
the same number of days. **Last week in full** (under each name) = Monday to
Monday. Weeks with a clock change are 167 or 169 hours long.

| Row | Table and column | Notes |
| --- | --- | --- |
| New accounts | `users_profile.created_at` | Admins and test addresses left out. |
| Finished company set-up | `users_profile.onboarding_completed = 1`, dated by their first `organization_members.created_at` | The database keeps no "set-up finished" time, so joining their first company stands in for it. |
| Saved their first tender | first `saved_rfps.created_at` per person | Only a person's first save counts. |
| Toronto supplier pages box | `digest_subscribers.created_at`, `source = 'bid-alert-supplier'` | Counts every new address, confirmed or not. |
| Toronto trade and city pages box | `source = 'bid-alert-trade'` | Same. |
| Every other sign-up form, Canada | every other source, `country = 'CA'` | Sign-ups made during account set-up (`source = 'onboarding'`) are left out. |
| Every sign-up form, U.S. | `country = 'US'`, any source | Account set-up sign-ups left out here too. |
| Started a checkout | `site_events`, event `checkout_started`, distinct people (`user_id`, else `anon_hash`) | Events from admin roles and test addresses left out. "Not recorded yet" when the event has no rows since the earlier of 14 days ago and last Monday. |
| New paying customers | `subscriptions.created_at` of a plan that has taken a payment | Paid = status active, past_due, unpaid or canceled with an amount above 0, or an active Founding lifetime purchase. `inactive` (a checkout whose first payment never went through), comped and trialing plans are not counted. |
| New tenders and RFPs | the board snapshot, by `published_at` | Award notices and demo listings left out. Canada and the U.S. apart. |

Caveat: an address that signs up for the email list again keeps its first
`created_at` but takes the newer form's `source` and `country`.

## 3. Funnel: where people drop off

Window: the last 28 days. Visits use the 28 Toronto calendar days including
today; the people steps use accounts created in the last 28 x 24 hours.

| Step | Source |
| --- | --- |
| Visits | `site_visitors`: one row per visitor per day, so one person on 3 days is 3 visits. By `country` (CA, US, other). |
| Signed up | New accounts in the window (admins and test addresses left out). |
| Finished company set-up | `onboarding_completed = 1` and a company membership, as of now. |
| Saved a tender | any `saved_rfps` row. |
| Viewed pricing | a `site_events` `pricing_viewed` row with their `user_id`. |
| Started checkout | a `site_events` `checkout_started` row with their `user_id`. |
| Paid | their company has a plan that has taken a payment (same rule as New paying customers). |

- An account's country is its first company's province or country, else the
  country it signed up from (`signup_attribution.country`). Accounts with
  neither are counted under "no known country", outside both funnels.
- Each step counts the people from the sign-up group who did it, so a step can
  be larger than the one before (checkout opened from an email link without a
  pricing view). Share = this step / the last step above it that has a number.
- Viewed pricing and Started checkout show only when the event has any row in
  the window. The event names are read from `src/lib/tracking/events.ts`.
- **Biggest drop**: the lowest share among steps whose step before reached at
  least 10 people (`minPeopleToJudge`). Ties go to the earlier step. Fewer
  people: nothing is marked.

Caveats: page events are linked to an account only when the visitor is signed
in, so a pricing view before sign-up is not linked. The live site does not send
`signup_started`, `signup_completed`, `email_confirmed`, `onboarding_completed`,
`checkout_completed` or `trial_started`, which is why the steps come from the
tables above.

## 4. What's broken

Green, amber, red, or unknown (the data could not be read, which is not fine).

| Check | Rule |
| --- | --- |
| Canadian data feeds, U.S. data feeds | `feed_health`, per country. Red when a feed has had no good run (`last_success_at`) for 36 hours (daily feeds), 8 days (weekly) or 35 days (monthly), the same windows as `/admin/feed-health` (`src/lib/feeds/schedule.ts`). A switched-off (`skipped`) feed is never late. Amber when the last run failed but the feed is inside its window, or when no feed of that country has reported. |
| Open Canadian tenders | The board's own "open" count for Canada. Red below 100, amber below 200 (the GROWTH.md gate). |
| New sign-ups | The newest real account. Amber after 7 whole days without one. |
| Checkout | Distinct people who started a checkout in the last 14 days vs new paying customers in the same 14 days. Amber when someone started and nobody paid. Skipped (and said so) while checkout starts are not recorded. |
| Member emails | The newest send in any member email log (see Automations). Amber after 7 whole days, or when nothing was ever logged. |
| Review queues | Amber when a queue's oldest item has waited more than 3 whole days. |

## 5. Needs your attention

Counts what waits right now, with the oldest item's age where the table records
when it arrived. Queues whose table does not exist are hidden.

| Line | Table and condition | Page |
| --- | --- | --- |
| New company profiles to approve | `organizations`: `profile_status = 'pending_review'`, not deleted, not demo | /admin/organizations |
| Approved profiles with edits to check | `organizations`: approved, `review_flagged_at` set | /admin/organizations |
| Profiles held by the risk check | `organizations`: approved, `risk_flagged = 1` (no arrival time) | /admin/organizations |
| Posted RFPs to approve | `rfp_posts`: `status = 'pending_review'` | /admin/rfps |
| Contract winner claims | `winner_claims`: `status = 'pending'` | /admin/winner-claims |
| Buyer page claims | `buyer_claims`: `status = 'pending'` | /admin/buyer-sources |
| Requests to list a buyer's tenders | `buyer_source_requests`: `status = 'new'` | /admin/buyer-sources |
| Correction requests | `correction_requests`: `status` new or in_review | /admin/corrections |
| Contact requests | `contact_requests`: `status = 'new'` | /admin/contact-requests |
| Reviews to moderate | `vendor_reviews`: `status = 'pending_review'` | /admin/reviews |
| Sign-ups that stopped before finishing | the sign-up recovery list (`listStalledSignups`), shown when the D1 lifecycle engine is on | /admin/signup-recovery |

The three organization lines match the counts on `/admin/organizations`.

## 6. Biggest constraint

One sentence, by a fixed rule (no AI):
1. The first red check, in the order the checks are shown.
2. Else the funnel step with the lowest share of the step before, among steps
   whose step before reached at least 10 people, in either country (Canada
   first on a tie).
3. Else "Not enough traffic to tell yet", with the 28-day visits per country.

## 7. Automations

- The list is `vercel.json` `crons`, which `deploy/vps/render-cron-units.mjs`
  turns into the server's timers. Schedules are stored in UTC and shown in
  Toronto time for today's date, so they move an hour when the clocks change.
- **App switch**: the environment setting that lets a job send
  (`LIFECYCLE_EMAILS_ENABLED`, `WEEKLY_DIGEST_ENABLED`, `INSIGHTS_EMAIL_ENABLED`,
  `LEAD_ALERTS_ENABLED`, `PM_JOB_ALERTS_ENABLED`, `BUYER_FOLLOW_ALERTS_ENABLED`),
  read with the same helper each job uses. Off means the job runs but sends
  nothing.
- **Last run** (the only proof a timer is on):
  - Imports: the newest `feed_health.last_success_at` among the job's feeds.
  - New-member email series: newest `lifecycle_sends.sent_at` with status sent.
  - Free weekly email: newest `digest_subscribers.last_sent_at`.
  - Weekly insights brief: newest `insight_brief_log.sent_at` with status sent.
  - Property manager job alerts, followed-buyer emails, lead alerts:
    `lead_alert_log.sent_at` by key (`pmjob:`, `follow:`, `rfp:` or `mp:`).
    The insights brief writes `rfp:`/`mp:` keys too, so lead alerts share that
    record.
  - Daily tender matches, Monday tender roundup, saved-tender reminders:
    `notifications.created_at` for `rfp_alert`, `tender_digest`, `saved_*`.
    Property manager job alerts and followed-buyer emails also write
    `rfp_alert`, so daily tender matches share that record.
  - Everything else: "Not recorded" (the job keeps no record we can read).
- Whether the server's timers are switched on cannot be read from the app.

## 8. Revenue calculator

Starts from the live numbers: paying customers and MRR in CAD (section 1). If
those could not be read, the page says so and the projection starts from zero.
Prices: CA$29 a month, CA$249 a year (`src/lib/site.ts`).

Assumptions (all editable on the page):
- New sign-ups per week: new accounts in the last 28 days / 4.
- Share of sign-ups who end up paying: share of those accounts that already
  pay; only measured with at least 10 accounts, else 3% (an assumption).
- Share who cancel each month: 3% (an assumption; too few customers to measure).
- Share of new payers on the yearly plan: today's mix of paying customers, else 50%.

Each month: new payers = sign-ups per week x 52 / 12 x pay rate. Customers and
MRR shrink by the cancellation rate, then grow by the new payers (MRR at the
blended price: monthly price, or yearly price / 12, mixed by the yearly share).
Cancellations hit both plans alike, a simplification (yearly plans can only
leave at renewal). Shown: MRR after 1, 3, 6 and 12 months, months to CA$200,
and customers needed for CA$200, 1,000 and 10,000 a month if everyone paid
monthly or yearly. Math: `calculator.ts`, tested.

## 9. Costs

- Hosting (server and database): about US$45 to 115 a month after the
  Nov 27, 2026 move off Vercel and Supabase. An estimate, not a bill.
- Email sending, domains, Stripe fees, AI and other tools: not tracked yet.

## Needs Dev (would make the numbers better; nothing here is required)

1. **Set-up finished time.** Add `users_profile.onboarding_completed_at` (set
   when onboarding completes) so "Finished company set-up" is dated exactly.
2. **Price actually paid.** Store the discounted amount (or the promotion code)
   on `subscriptions`, so 100%-off and discounted customers stop counting at
   list price.
3. **Funnel events.** The live site never emits `signup_started`,
   `signup_completed`, `email_confirmed`, `onboarding_completed`,
   `checkout_completed` or `trial_started`. Emitting `checkout_completed` from
   the billing writer would make the checkout step exact.
4. **Timer runs.** A small `cron_runs` table (job, started_at, finished_at,
   status), written by each cron route, would give every automation a real
   last run instead of "Not recorded".
