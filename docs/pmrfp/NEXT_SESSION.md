# Next session: start here

Written December 6, 2026, by the session that ran the "autonomous company" brief.

## Read first

1. The founder's True North page (in his private notes): focus, work in flight, decisions already made.
2. `DEPLOYMENT_STATUS.md`: which pull requests are open and what each waits on.
3. `KNOWN_ISSUES.md` and `FOUNDER_ACTIONS.md`.

## Traps that cost time on Dec 6 (do not repeat)

- **The live site runs the native (D1) code paths.** Production has the native account, board and
  taxonomy switches on (`deploy/vps/canonical-native-auth.compose.yaml`). A change placed only on the old
  Supabase branch never runs on pmrfp.com. That is why sign-up events were missing, and why PR 256's
  offer never shows. Test the native branch.
- **`site_events` refuses unknown event names** (a CHECK constraint on live D1). A new event name needs
  Dev's SQL first, then the code; otherwise the whole batched analytics write fails.
- **Database changes go through Dev.** Put the SQL in the pull request; never run it.
- **The Stripe webhook writer is a separate container.** A site deploy does not update it; billing fixes
  need Dev to recreate it.
- **The founder gets one email per sign-up, when set-up is finished** (the lead email, PR 226), never at
  sign-up itself. That is the Nov 29 spec, not a dropped feature: do not "restore" the old at-sign-up
  email. The planned daily digest for people who stop earlier is KNOWN_ISSUES #26.
- **`next dev` rewrites `AGENTS.md`.** Run `git checkout -- AGENTS.md` before committing.
- **On Windows, 12 `test/d1-api/*capture*` tests fail** locally and pass in CI.
- **Nothing ships, sends, charges or deletes without the founder's word for that item** (`ship N`,
  `send`, and so on). A scheduled job is no exception.

## Parked on purpose (do not rebuild without a new decision)

- The autonomous agent system: parked until the Dec 22 test.
- The supplier ad platform: parked until one trade and province page reaches about 2,000 views in 28 days.
- Referrals with rewards: not built at 2 customers; rewards need the founder's approval.
- A/B tests: one test needs about 2,300 visitors; search brings about 300 clicks a month.
- Price changes: price is not the measured problem.

## Next steps, in order

1. After each `ship N`, check the change on pmrfp.com and mark it Live-verified in
   `DEPLOYMENT_STATUS.md`:
   - ~~277: the `/vs/*` pages show the corrected claims (English and French).~~ Checked Dec 6 on `/vs/merx` (EN, FR) and `/ontario`.
   - ~~278: no ⍰ in board titles; Toronto titles read as whole sentences.~~ Checked Dec 6: 0 broken characters on `/ontario` and its 17 tender pages. Found an awarded Toronto contract titled with our own award line; fixed in draft PR 283.
   - ~~283: the boiler award (tora-5679094606) reads "Boiler and Domestic Hot Water System Upgrades at Two Long Term Care Homes"; no title on `/ontario` or supplier pages starts with "Awarded"; the "Contract No" tender still reads "Bridge construction…".~~ Checked Dec 6, 5:01 PM: the boiler award (tora-5679094606) reads "Boiler and Domestic Hot Water System Upgrades at Two Long Term Care Homes" (also seen in Chrome); across all 235 winner pages (1,556 tender links), `/ontario` and the award pages, titles starting with our award line went from 3 awards (7 places) to 0, and only those 3 changed (the other two are Nova Scotia's "New Roofing" awards); the "Contract No" tender still reads "Bridge construction…".
   - 279 (deployed Dec 6, 12:17 PM; pages checked): after the first real sign-up, `/admin/analytics` shows the four funnel steps at 1 each. Not seen yet.
   - 279 (Google): one Google sign-up adds one `signup_completed` with `method: google`.
   - ~~281: signed in as a trade, the dashboard's "Tenders that match you" equals "Your matches (N)" on the feed, each match shows why (trade, region, closing date), and a free trade sees one Trade Pro card with the real count and price.~~ Checked Dec 6, 6:17 PM on Rishon's free test trade: the tile, the feed and the card all say 4, each match shows its reasons, and the card shows the `/pricing` prices and stays hidden on a reload.
   - 282: `/admin/command-center` loads for the admin and refuses everyone else; its paying count and
     MRR match Stripe.
   - 289: Dev's dry run (`docs/registration/DIGEST-SWITCH-ON.md`) answers 200 with counts, then the first
     morning email reaches the lead email's inbox (or a quiet day logs `"sent":false`).
   - 291 (live Dec 6, 10:36 PM): ~~the check-email page says the link works once, for 15 minutes, on any
     device~~ checked live in English, French and Spanish. Still to see, in the founder's 16-minute test
     (`FOUNDER_ACTIONS.md` item 4; he types the password): the email's 15-minute line, "This link no longer
     works" with "Send me a new link", the new email, its link creating the account, and the first link
     staying dead.
2. After Dev runs the SQL in PR 279: a small code PR that records `rfp_saved` and `alert_signup`.
3. PR 256 (another session's): move its offer onto the native onboarding path before the founder tests it.
4. Record `checkout_completed` on the live webhook path (with Dev, for the writer container).
5. Dec 19 to 20: the two subscribers' monthly renewals are the first real subscription events on the live
   webhook writer. In Stripe (Workbench, Webhooks, "PMRFP production", Event deliveries) check that
   `invoice.paid` and `customer.subscription.updated` for both answered 200. A 503 means the writer refused
   the event, for example a price that is not one of its `STRIPE_PRICE_TRADE_PRO_*` settings
   (`src/lib/stripe/d1-prices.ts`): tell Dev. A refused event changes nothing stored, so the subscriber's
   status stays as it was.
