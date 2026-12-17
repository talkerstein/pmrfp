# Deployment status

Updated December 6, 2026.

## Status words (used in every PMRFP report)

| Word | Means |
|---|---|
| Built | Code exists on a branch. Nobody outside can see it. |
| Draft PR | A pull request is open for review. Not on the site. |
| Merged | On `master`. A deploy starts automatically. |
| Deployed | The master deploy finished on the VPS. |
| Live-verified | Someone checked the behaviour on pmrfp.com itself. |
| Off | Deployed but switched off by a setting or a stopped timer. |
| Mocked | Works only with sample data or test doubles. Never call this live. |

Billing code is a special case: the Stripe webhook runs in a separate container that a site deploy does
not update. A billing change is live only after Dev's team recreates that container.

## How a change reaches the site

1. A builder opens a draft PR (tests, typecheck and lint pass locally).
2. The founder says `ship N` for that PR.
3. The PR is merged to `master`; GitHub Actions runs the full test suite, builds, and deploys to the VPS.
4. Someone checks the change on pmrfp.com and marks it Live-verified.

## December 6 pull requests

| PR | Branch | What it changes | Status |
|---|---|---|---|
| 277 | `claude/vs-accurate-claims` | Honest claims: 8 competitor facts corrected on `/vs/*`; home, SEO and partner copy no longer says CanadaBuys arrives every morning or that property-manager RFPs are flowing in (EN, FR, ES) | Live-verified: merged Dec 6, 11:27 AM on `ship 277` (3c9ae44), deployed 11:34 AM (run 47673156152); checked on pmrfp.com: `/vs/merx` in English and French, `/ontario` |
| 278 | `claude/clean-tender-text` | Readable tender titles and descriptions (no ⍰, no cut-off Toronto titles), at import and on display; slugs unchanged | Deployed with a regression: merged Dec 6, 12:57 PM on `ship 278` (5e88f76), deployed 1:02 PM (run 47682240141). Checked on pmrfp.com: 0 broken characters on `/ontario` and its 17 tender pages (4 to 32 each before), every tender address unchanged, the "Contract No" tender now reads "Bridge construction and watercourse…". Regression: an awarded Toronto contract (tora-5679094606) shows our own award line as its title. Fixed by PR 283 (live Dec 6, 5:01 PM) |
| 283 | `claude/title-award-fix` | Fixes 278's regression: an award's status line ("Awarded … to …") is never a title, a junk title keeps its own heading, a Toronto award with nothing better shows its notice label, and our own title clean-ups are no longer logged under "Changes to this listing" | Live-verified: merged Dec 6, 4:55 PM on `ship 283` (a54bfe0), deployed 5:01 PM (run 47706872096), before the Monday imports. Checked on pmrfp.com: the boiler award (tora-5679094606) reads "Boiler and Domestic Hot Water System Upgrades at Two Long Term Care Homes" (also seen in Chrome); across all 235 winner pages (1,556 tender links), `/ontario` and the award pages, titles starting with our award line went from 3 awards (7 places) to 0, and only those 3 changed (the other two are Nova Scotia's "New Roofing" awards); the "Contract No" tender still reads "Bridge construction…" |
| 279 | `claude/live-signup-tracking` | Live funnel events (sign-up submitted, account created, email confirmed, onboarding finished; a Google sign-up counts once, when its role is saved), no repeat onboarding, no email address in check-email links | Deployed: merged Dec 6, 12:11 PM on `ship 279` (ff00016), deployed 12:17 PM (run 47677604621). Checked on pmrfp.com: sign-up (EN, FR), check-email (a junk address in an old link is no longer echoed; a real one still is) and onboarding load. The funnel events are proven only when a real sign-up shows in `/admin/analytics`. Its "Needs Dev" SQL is for two later events only. Checked signed in (Dec 6, 6:17 PM): re-opening `/onboarding` on a set-up trade account opens "Finish your listing" with the listing so far, not a blank form |
| 281 | `claude/honest-matches` | Dashboard tile and feed show the tenders that really match the company (the alert email's rule), with reasons; one Trade Pro card for free trades with the real count and price | Live-verified: merged Dec 6, 5:53 PM on `ship 281` (2462dea), deployed 5:58 PM (run 47712876860). Before the merge it was tested on master with 287 on top: type check clean, 3,947 tests pass, only the 12 known failures. Checked on pmrfp.com: home, `/platform`, its search, `/rfps` and `/pricing` load with the same tender cards and links as before (the 11 cards' markup identical); signed out, `/dashboard` and `/dashboard/rfps` still go to sign-in. Signed in as Rishon's free test trade (Painting; regions Canada and Ontario), Dec 6, 6:10 to 6:17 PM: the tile "Tenders that match you" reads 4, the feed opens on "Your matches (4)" with the same 4 tenders, each shows its trade, region and closing date, and the one Trade Pro card reads "4 open tenders match your trades and regions" with $29 CAD/month or $249 CAD/year (the `/pricing` prices). On a reload the card stays hidden (once a day), and "See Trade Pro" opens Billing with Trade Pro monthly picked |
| 282 | `claude/command-center` | `/admin/command-center` for the founder: money (with Stripe's own figures beside it), this week against last week, where sign-ups drop off, what is broken, what needs the founder, the biggest constraint, each automation's last recorded run, a revenue calculator (assumptions, never revenue) and estimated costs. Admins only; "not recorded yet" where data is missing | Draft PR, reviewed, waits on `ship 282`. Its 5 "Needs Dev" items make some numbers more exact; none is needed to ship it |
| 289 | `claude/signup-digest` | A morning email to the founder, Sunday to Friday, of everyone who stopped part-way the day before: sign-ups that never confirmed their email, accounts that never finished set-up, checkouts opened and not paid (from Stripe). Nothing on a quiet day, nothing to the people listed. Read only | Draft PR, waits on `ship 289`; after the deploy Dev runs a dry run and enables one timer (`docs/registration/DIGEST-SWITCH-ON.md`). Proven when the first email arrives |
| 291 | `claude/signup-link-expiry` | Sign-up links: the email and the check-email page say the link works for 15 minutes (on any device; the page no longer says "same device"); opening a dead link says so and offers "Send me a new link", sent only to the sign-up's own address (new `/v1/account/signup-relink`); a too-long password says so instead of looking like a dead link. EN, FR, ES. The link stays 15 minutes (KNOWN_ISSUES #28) | Deployed: merged Dec 6, 10:25 PM on `ship 291` (a140687), deployed 10:36 PM (run 47742234168); no Dev step. Checked on pmrfp.com: `/check-email` shows the new 15-minute line in English, French and Spanish (also without the address cookie), the reset-password page carries the new words ("Send me a new link", "Sign up again", the too-long password message), and home, sign-up, sign-in, reset-password, check-email, French sign-up and pricing answer 200 before and after. Not seen yet: the email's line and the one-tap renewal, which need a real sign-up and a typed password (the founder's 16-minute test, `FOUNDER_ACTIONS.md` item 4) |
| 280 | `claude/pmrfp-operating-docs` | These docs | Draft PR, waits on `ship 280` |

Merge notes: on a scratch copy of master (6a0b832), all six merge cleanly in the suggested order (277, 279,
278, 281, 282, 280), and 215, 256 and 260 merge cleanly on top (checked Dec 6, with 279 at 546b31e).
279 and 260 both touch `src/lib/d1/customer-staging-session.ts` (different lines). 278 and 281 both touch
tender alert code; if either changes again, whichever ships second may need a small rebase. PR 283 shipped
first (Dec 6, 5:01 PM). Checked Dec 6, 4:50 PM: 281, 282, 280, 215, 256 and 260 each merge cleanly onto
master f5d512f, which by then also held 284, 285 and 286 from other sessions; 283 touches none of their files.
Checked Dec 6, 9:40 PM: 291 merges cleanly onto master 9785616 (which also holds 288 from another session),
and 256 and 260 still merge cleanly after it (291 shares `src/lib/auth/actions.ts` with 256 and
`src/lib/d1/customer-staging-session.ts` with 260, different lines). No other open PR touches 291's files.

Other open PRs not from this session (do not edit them here): 256 (first month free, off by default),
260 (longer sign-in), 215 (insurance wording).
