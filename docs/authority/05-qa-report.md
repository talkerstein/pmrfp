# Project Authority 05: what was tested

Last run: Thu Dec 31, 2026, on the code as it stands on this branch. After that run only documents, comments, one source note and two test files changed. Everything ran on the owner's Windows PC, in a clean copy. Nothing has been seen on pmrfp.com, because none of this is released.

## Results

| Check | Command | Result |
|---|---|---|
| Types | `npx tsc --noEmit` | Pass |
| Lint, changed files | `npx eslint <changed files>` | 0 errors, 22 warnings |
| Tests | `npx vitest run` (three parts) | 6,023 pass, 11 skipped, 12 fail (see below) |
| Sign-in service tests | `npm test --prefix scripts/d1-auth` | 34 of 35 (see below) |
| Storage worker tests | `node --test workers/storage-preview/worker.test.mjs` | 4 of 4 |
| Production build | `npm run build`, standalone as on the server | Pass |
| Joins with the 10 open pull requests | `git merge-tree` | No conflicts. Types and tests of the joined code: see below |

**The failures are not from this work.** The 12 are in four `test/d1-api` capture files. They fail the same way on this PC on a clean `master` and pass on GitHub. The one sign-in failure checks owner-only file permissions, which Windows doesn't have.

**First GitHub run (Jan 1, 2027): one test failed, 6,034 passed.** The rule was right and the test was wrong: it assumed Vancouver is 8 hours behind UTC in winter. British Columbia stopped changing its clocks in 2026, and GitHub's Node knows that while this PC's older one does not. The test is fixed, and a new one checks the B.C. and Alberta clocks wherever Node is new enough.

**Joined with the 10 open pull requests (Jan 1, 2027):** types pass. Four tests fail beyond the 12 above. Three come from PR 282 and fail on `master` without this work. The fourth is this work's source list asking for an entry for the new source in PR 336, which is its job: whichever of the two merges second adds it.

## The built site, on made-up data

The production build was served on this PC with invented companies and tenders. No live data was read.

- 28 pages, each read twice: the expected status, title and search setting.
- The pages and the sitemap agree on which trade × place pages are for search.
- No private text, placeholder or "undefined" in any page. Structured data parses.
- `/admin/search-pages` sends a signed-out visitor to sign in.
- Seven pages at 1280 and 375 pixels wide: no sideways scroll, no console errors.
- Second reads were under 0.1 second. A trade × place page makes 5 database reads once warm.

Those timings come from a small invented database on a PC. They are not a load test.

## Tests that were proven to fail

A test that can't fail proves nothing. 13 of the main rules were broken on purpose, one at a time, and a test caught each. Most later repairs were proven the same way.

## Review

1. Eight reviewers, each with a different angle, then a second reviewer on every finding: 32 findings, 30 real, none high. Two were medium. One was older than this work and is in the backlog. The other, a sign-up box that could use the wrong country, is fixed.
2. The fixes were reviewed again: 3 findings, all real, all low. Two are fixed. For the third, the extra rule that caused it was taken out (PA-24).

What was found and not fixed is in [04-backlog.md](04-backlog.md).

## Not tested

- **The live site**, its settings, timers, Feed Health and real row counts.
- **How many pages leave search.** `/admin/search-pages` shows it after release.
- **Query plans on the live database.** Index use was checked on SQLite in memory only.
- **Load.** No load test was run.
- **Signed-in pages in a browser.** They are covered by tests, not by eye.
- **French and Spanish** by a native speaker (PA-23).
- **Quebec's cancelled and withdrawn calls.** The rule is tested on invented releases. Whether the feed publishes them often is not known. The first import will show it in Feed Health.
