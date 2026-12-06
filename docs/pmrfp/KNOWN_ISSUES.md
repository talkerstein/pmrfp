# Known issues

Updated December 6, 2026. Status: **Open**, **Fix drafted** (a draft PR exists), **Fixed in code** (merged,
not re-checked live), **Founder decision**, **Needs Dev**.

| # | Issue | Effect | Status |
|---|---|---|---|
| 1 | Sign-up, confirmation and onboarding events never record on the live server | The founder cannot see where sign-ups drop off | Fix drafted (`claude/live-signup-tracking`) |
| 2 | /check-email puts the user's email address in the URL | The address reaches analytics, logs and browser history | Fix drafted (same PR) |
| 3 | Re-opening /onboarding shows a blank form and drops the answers while showing success | Users think they updated their listing; they did not | Fix drafted (same PR) |
| 4 | Dashboard "Matching RFPs" counts every open tender in the country; the feed claims to be matched | A misleading count on the screen that sells Pro | Fix drafted (`claude/honest-matches`) |
| 5 | Some tender titles show ⍰; some Toronto titles are cut-off fragments | The board looks broken | Fix drafted (`claude/clean-tender-text`) |
| 6 | Eight wrong or outdated competitor claims on `/vs/*` | Trust and legal risk | Fix drafted (PR 277) |
| 7 | Saving a tender returned "That did not save" (Dec 3) | Free users could not save | Fixed and deployed by Dev's team (Dec 4, c44b4ee); needs one retest on a trade account |
| 8 | A paid checkout has not been proven to turn Pro on under the new server | Could lose the first new customer | Founder decision (CA$2.49 test) |
| 9 | `checkout_completed` is not recorded on the live webhook path; the webhook writer container does not update with site deploys | Purchases invisible in first-party analytics; billing fixes need Dev | Needs Dev (plus a code change) |
| 10 | Welcome and weekly digest emails are off; the alert box promises a weekly email | Subscribers get only the confirmation | Founder decision (`weekly-digest`, `lifecycle`) |
| 11 | `/start-trial` and `/dashboard/trial` show a trial form that cannot work on the new server | Dead end for anyone who reaches them | Open (decide with PR 256) |
| 12 | `/admin/weekly-email` help text says to change a setting "in Vercel" | Wrong instructions (Vercel is gone) | Open |
| 13 | No sales tax line on Stripe Checkout | Possible tax compliance gap | Founder to check with the accountant ❓ |
| 14 | Marketing promises private property-manager RFPs while the live count read 0 (Dec 5) | Expectation gap | Comparison pages reworded to "property managers can post for free" (PR 277); other pages: open |
| 15 | GA4 sees about 1 in 5 visitors | GA4 totals mislead | Use first-party numbers |
