# Known issues

Updated December 6, 2026. Status: **Open**, **Fix drafted** (a draft PR exists), **Fixed in code** (merged,
not re-checked live), **Founder decision**, **Needs Dev**.

| # | Issue | Effect | Status |
|---|---|---|---|
| 1 | Sign-up, confirmation and onboarding events never record on the live server | The founder cannot see where sign-ups drop off | Fix deployed Dec 6, 12:17 PM (PR 279); proven at the first real sign-up |
| 2 | /check-email puts the user's email address in the URL | The address reaches analytics, logs and browser history | Fixed, live Dec 6 (PR 279): new sign-ups get no address in the link; old links still work, junk addresses are ignored |
| 3 | Re-opening /onboarding shows a blank form and drops the answers while showing success | Users think they updated their listing; they did not | Fixed, live Dec 6 (PR 279); checked signed in Dec 6: re-opening /onboarding opens "Finish your listing" with the listing so far |
| 4 | Dashboard "Matching RFPs" counts every open tender in the country; the feed claims to be matched | A misleading count on the screen that sells Pro | Fixed, live Dec 6, 5:58 PM (PR 281); checked signed in: the tile, the feed and the Pro card all say 4 |
| 5 | Some tender titles show ⍰; some Toronto titles are cut-off fragments | The board looks broken | Fixed, live Dec 6 (PR 278); its side effect is #24 |
| 6 | Eight wrong or outdated competitor claims on `/vs/*` | Trust and legal risk | Fix drafted (PR 277) |
| 7 | Saving a tender returned "That did not save" (Dec 3) | Free users could not save | Fixed and deployed by Dev's team (Dec 4, c44b4ee); needs one retest on a trade account |
| 8 | A paid checkout has not been proven to turn Pro on under the new server | Could lose the first new customer | Founder decision (CA$2.49 test) |
| 9 | `checkout_completed` is not recorded on the live webhook path; the webhook writer container does not update with site deploys | Purchases invisible in first-party analytics; billing fixes need Dev | Needs Dev (plus a code change) |
| 10 | Welcome and weekly digest emails are off; the alert box promises a weekly email | Subscribers get only the confirmation | Founder decision (`weekly-digest`, `lifecycle`) |
| 11 | `/start-trial` and `/dashboard/trial` show a trial form that cannot work on the new server | Dead end for anyone who reaches them | Open (decide with PR 256) |
| 12 | `/admin/weekly-email` help text says to change a setting "in Vercel" | Wrong instructions (Vercel is gone) | Open |
| 13 | No sales tax line on Stripe Checkout | Possible tax compliance gap | Founder to check with the accountant ❓ |
| 14 | Marketing promises private property-manager RFPs while the live count read 0 (Dec 5) | Expectation gap | Comparison pages, home, SEO, partner and province copy reworded (PR 277, live Dec 6); any page still implying a flow of property-manager RFPs: open |
| 15 | GA4 sees about 1 in 5 visitors | GA4 totals mislead | Use first-party numbers |
| 16 | Home, SEO and comparison copy said CanadaBuys tenders are imported "every morning"; the CanadaBuys feed is off by default and comes only by admin upload | A false claim about coverage | Fixed, live Dec 6 (PR 277, whole site) |
| 17 | No Content-Security-Policy header on pmrfp.com (other security headers are present) | Less protection against injected scripts | Open (Dev's team; needs care with analytics and Stripe scripts) |
| 18 | PR 256 puts its "first month free" offer at the end of the old onboarding path; on the live server onboarding finishes and redirects earlier | As written, the offer never shows on pmrfp.com, so `test it` would show nothing | Open (PR 256 belongs to another session; checked in code Dec 6) |
| 19 | Live `site_events` accepts only the event names in its CHECK list | Saving a tender and joining the alert box cannot be counted; any new event name must wait for Dev's SQL or it breaks the batch it is sent with | Needs Dev (SQL in PR 279) |
| 20 | Google sign-ups on the live path record no `signup_completed` | Google sign-ups are missing from the funnel | Fix deployed Dec 6 (PR 279; counted once, when the role is saved); proven at the first Google sign-up |
| 21 | Pro is sold on a morning alert email (Trade Pro sign-up page; the dashboard's "Bids you may have missed" card says Pro members "were emailed these the morning they were posted"). Whether the `rfp-alerts` timer has run since Dev paused it on Nov 30 is not known | If it has not, those sentences are not true today | Needs Dev (confirm the timer runs; approved Dec 3) |
| 22 | The command center (PR 282) counts each paying plan at its list price, because the amount actually charged is not stored | A discounted or 100%-off customer (for example the CA$2.49 test, if its subscription stays active) would raise MRR on that page. The page says so and shows Stripe's own figures beside it | Needs Dev (store the amount charged; PR 282, item 2) |
| 23 | Some command-center numbers are approximate: no set-up-finished time, no completed-checkout event, no last-run record for each server job, and some jobs share one record | Those cards say "not recorded yet" or state the approximation | Needs Dev (PR 282, items 1, 3, 4 and 5; none blocks shipping) |
| 24 | Since PR 278 went live (Dec 6, 1:02 PM), an award whose own title is junk is shown with our award line as its title ("Awarded October 6, 2026 to JOE PACE & SONS…"), or with a supplier's name from its supplier list; the next import would also save those titles | Awarded contracts on `/ontario` and supplier pages look broken; 9 of 102 awards in the Toronto sample | Fixed, live Dec 6, 5:01 PM (PR 283), before the Monday imports |
| 25 | The trade dashboard's "Your market this month" heading names one province ("Painting in Alberta") for a company that picked all of Canada: the label takes the first province after "Canada" is expanded (`src/lib/leads/load.ts`, `areaLabel`). The lead-alert email subject uses the same rule (`src/app/api/cron/lead-alerts/route.ts`) | The heading names an area its counts don't cover; seen on Rishon's test trade (regions Canada and Ontario), Dec 6 | Open (small fix: build the label from the regions the company picked itself) |
