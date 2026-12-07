# Test results

Updated December 6, 2026. What was checked, how, and what was not.

"Full suite" means `npx vitest run` on Windows. The same 12 tests in `test/d1-api/*capture*` always fail on
Windows and pass on the Linux CI, so they are listed as "known". "Re-run by the lead" means the reviewing
session ran the PR's focused tests again itself instead of trusting the builder's report.

## December 6 pull requests

| PR | Focused tests, re-run by the lead | Full suite (builder) | Types and lint | Other checks |
|---|---|---|---|---|
| 277 honest claims | 35 pass | 3,707 pass, 12 known fail | Clean | Diff reviewed line by line by the lead |
| 278 readable titles | 34 pass (text repair and Toronto import) | Only the 12 known failures | Clean | A test proves slugs stay the same when a tender is imported again |
| 279 live sign-up tracking | 82 pass (its 6 files plus the sign-up attribution test), re-run after the Google sign-up commit 546b31e | 3,744 pass, 12 known fail, 11 skipped (before 546b31e; the combined run below includes it) | Clean | Events written to a local copy of the live schema by the real writer and read back by the analytics report; local preview (sample data) of /sign-up, /check-email and /onboarding, including French |
| 281 honest matches | 210 pass (12 files: the 4 new ones plus every test touching the alert digest, nudges or the feed) | 3,736 pass, 12 known fail, 11 skipped | Clean | Builder: local preview at 375 px (card fits, hide works, longest French label fits). Lead: dashboard at 320 px with sample data, no sideways scrolling |
| 282 command center | 59 pass (its 2 test files plus the weekly report test) | 3,749 pass, 12 known fail | Clean | Builder: sample data at 375 and 1,280 px. Lead: 320 px, no sideways scrolling; 2,560 px, the page stays a centred column 1,172 px wide. Locally the page shows sample numbers only (no live database) |
| 283 award-title fix | 25 pass in `tender-text-repair` (8 new: 7 fail on master, the 8th checks a real buyer edit is still logged) | 3,780 pass, 12 known fail (two files timed out while the type check ran at the same time; both pass alone) | Clean | Real Toronto sample (183 listings): 0 of 81 open tenders change; 9 of 102 awards go from an award line or a supplier's name to their own heading or notice label; one good title from 278 becomes a label |
| 291 sign-up link (15 minutes) | 69 pass in 5 files: the server renewal, the actions, the check-email page, the dead-link screen in a simulated browser, and the existing sign-up funnel | 3,978 pass, 12 known fail, 11 skipped | Clean (ESLint: the 2 errors in `auth-forms.tsx` are on master already) | Two server guards (the one-minute floor; an address that already has an account) were broken on purpose: the test failed each time, then the code was restored. A first version of the account check passed for the wrong reason (a confirmed sign-up's row is deleted, so it updated nothing); fixed before the commit. Merges cleanly onto master 9785616; not yet checked on pmrfp.com |

## All December 6 pull requests together

On a scratch copy of master (6a0b832), the lead merged 277, 279 (with its Google sign-up commit 546b31e),
278, 281, 282 and 280 in that order: no conflicts. Combined type-check clean. Combined full suite: 3,883
pass, 11 skipped, 12 fail, and all 12 are in the four known Windows-only capture files. The other open PRs
(215, 256, 260) also merge cleanly on top. An earlier run of the first four code PRs alone gave 3,824 pass
and the same 12 known failures.

## Live checks on pmrfp.com (December 6, read-only)

- PR 277 after its deploy (11:34 AM): `/vs/merx` no longer says PMRFP imports CanadaBuys every morning (3 mentions before, 0 after) and shows "Not listed on its public pricing page"; `/fr/vs/merx` no longer lists AchatsCanada as a source; `/ontario` leads with "Open public tenders across Ontario, Canada, plus private RFPs when property managers post them".
- PR 279 after its deploy (12:17 PM): `/check-email` with a junk address in an old-style link no longer echoes it (the sentence and the hidden field had it before, 0 after); an old link with a real address still shows it; `/sign-up` (EN, FR) loads with its form and the Cloudflare check; `/onboarding` sends signed-out visitors to sign-in. Not checkable without a real sign-up: the four funnel events, the check-email cookie, the repeat-onboarding redirect, Google sign-ups.
- PR 278 after its deploy (1:02 PM): broken characters on `/ontario` and its 17 tender pages went from 4 to 32 per page to 0; all 17 tender addresses still answer; the "Contract No" tender now reads "Bridge construction and watercourse, sewer, watermain, and active transportation upgrades…"; "Please see Ariba event…" is unchanged (nothing better on file). Regression: the awarded contract tora-5679094606 is titled "Awarded October 6, 2026 to JOE PACE & SONS CONTRACTING INC — value not disclosed" (its title before was "BOILER AND DOMESTIC HOT WATER SYSTEM UPGRADES AT TWO LONG TERM CARE HOMES This tender is only open to firms pre-qualified under RFSQ No"). Fixed in draft PR 283.
- PR 283 before its merge: master had taken 284 and 286 from other sessions, so 283 was tested on top of them: no conflicts; `tender-text-repair` and the two test files 284 changed pass (42 tests). After its deploy (5:01 PM): the boiler award (tora-5679094606) is titled "Boiler and Domestic Hot Water System Upgrades at Two Long Term Care Homes" (page heading, browser tab and the links to it; also seen in Chrome). The two Nova Scotia awards nsa-cbi26-103 and 104, whose own title "New Roofing" is too short to pass the check, read "New roofing" and "New Roofing" again instead of our award line. All 235 winner pages in the sitemap (1,556 tender links), `/ontario` and the award pages were scanned on the release just before (285's) and again after: titles starting with our award line went from 7 (3 awards: 3 headings, 4 links) to 0, and those 3 awards are the only tender titles that changed. The "Contract No" tender still reads "Bridge construction…". The Monday imports (5:05 AM, 7:00 AM) now run with the fix.
- PR 281 before its merge: master had taken 278, 283, 284, 285, 286 and 287 since 281 was built, but none of 281's 19 files changed on master and no package changed. On master 4eb513f plus 281: type check clean; full suite 3,947 pass, 11 skipped, 12 fail (only the known Windows-only `test/d1-api` capture tests). After its deploy (5:58 PM): home, `/platform`, `/platform/search`, `/rfps` and `/pricing` answer 200 with the same tender cards and links as on the release just before (287's); the 11 tender cards on home, `/platform` and its search have identical markup (281 only adds an optional slot to the card). Signed out, `/dashboard` and `/dashboard/rfps` still redirect to sign-in. The signed-in dashboard was not checked then: Chrome on this PC and on the Mac had no pmrfp.com session.
- Signed in on pmrfp.com, Dec 6, 6:10 to 6:17 PM, as Rishon's free test trade (Painting; regions Canada and Ontario). PR 281: the dashboard tile reads 4, and the feed opens on "Your matches (4)" with the same 4 tenders (2 in Quebec, 2 in Toronto). Each match shows its trade, region and closing date. The Quebec ones say "Your region: Canada", the region the company picked that covers them, and the Toronto park tender is listed as "Concrete and Asphalt / Painting", so "Your trade: Painting" is right. The one Trade Pro card says "4 open tenders match your trades and regions" with $29 CAD/month or $249 CAD/year (the `/pricing` prices). It stays hidden on a reload (cookie `pmrfp_nudge_matches_upgrade`), and its link opens Billing with Trade Pro monthly picked (nothing clicked). PR 279: re-opening `/onboarding` goes to "Finish your listing" with the listing so far ("test · Ontario"), not a blank form. Found on the same dashboard, in older lead-feed code (not 281): the "Your market this month" heading says "Painting in Alberta" for this company (KNOWN_ISSUES #25).
- PR 291 after its deploy (10:36 PM): `/check-email` without the address cookie shows "The link works once, for 15 minutes, on any phone or computer. If it has expired, open it anyway to get a new one." in English, and the same line in French and Spanish (before the deploy none of the three had it; the only "15 minutes" on the French and Spanish pages was the free-call offer). The reset-password page carries the new "Send me a new link", "Sign up again" and too-long-password words. Home, sign-up, sign-in, reset-password, check-email, French sign-up and pricing answer 200 before and after. The deploy's own run passed the full suite on Linux and the build. Not checked: the email's line and the renewal itself, which need a real sign-up and a typed password (the founder's test).

- Security headers are present, except a Content-Security-Policy header (`KNOWN_ISSUES.md` #17).
- Admin pages refuse visitors without an admin session.
- Spot-checked public pages answered in 0.5 to 1.0 seconds.
- The board showed 416 open Canadian tenders.
- Stripe ("PMRFP" account): 2 active monthly subscriptions, CA$58 MRR.

## Not tested anywhere

- The live database code paths with real accounts: sign-up link, onboarding, saving a tender. Builders
  tested them with mocks and a local copy of the schema only.
- A real payment turning Pro on under the new server (the founder's CA$2.49 test).
- The command center against live data. Locally it shows sample numbers.
- Signed-in pages on a real phone against live data.
- Screen widths from 320 to 2,560 px: only the new screens, in a local preview with sample data.
