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
| 279 live sign-up tracking | 70 pass (6 files) | 3,744 pass, 12 known fail, 11 skipped | Clean | Events written to a local copy of the live schema by the real writer and read back by the analytics report; local preview (sample data) of /sign-up, /check-email and /onboarding, including French |
| Honest matches | Pending | | | |
| Command center | Pending | | | |

## Live checks on pmrfp.com (December 6, read-only)

- Security headers are present, except a Content-Security-Policy header (`KNOWN_ISSUES.md` #17).
- Admin pages refuse visitors without an admin session.
- Spot-checked public pages answered in 0.5 to 1.0 seconds.
- The board showed 416 open Canadian tenders.
- Stripe ("PMRFP" account): 2 active monthly subscriptions, CA$58 MRR.

## Not tested anywhere

- The live database code paths with real accounts: sign-up link, onboarding, saving a tender. Builders
  tested them with mocks and a local copy of the schema only.
- A real payment turning Pro on under the new server (the founder's CA$2.49 test).
- Signed-in pages on a real phone against live data.
- Screen widths from 320 to 2,560 px: only the new screens, in a local preview with sample data.
