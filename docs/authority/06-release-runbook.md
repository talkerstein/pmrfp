# Project Authority 06: releasing this safely

There is no migration, no new setting, no new timer and no email in this work. A merge to `master` deploys it through the normal workflow (`deploy/vps/GITHUB.md`).

## Before the merge

1. The owner says `ship <number>` for the pull request.
2. Checks on GitHub are green on the exact commit.
3. No holiday campaign send is running. A deploy restarts the app and cuts it off.
4. Join check: no open pull request touching the same files has landed since the last test run.

## One release, one commit

Pull requests are squashed here, so this lands on `master` as one commit. Undoing one area alone takes a small follow-up change, described under "Undo". Undoing everything is one `git revert`, or the VPS rollback.

## After the deploy (15 minutes, signed out unless it says admin)

| Look at | Expect |
|---|---|
| `/admin/search-pages` (admin) | Totals by reason. Write down how many pages left search: this is the number nobody could measure before |
| `/trades/electrical/toronto` | Indexable. Names its sources and, when known, when each was last read |
| `/trades/electrical/greater-toronto-area` | Opens, `noindex`, same address as canonical |
| `/regions/nunavut` | Opens, `noindex`, not in `/sitemap.xml` |
| `/sitemap.xml` | 200, smaller than before, no `/trades/x/y` page that says `noindex` |
| `/buyers` | No `x-nextjs-prerender: 1` header, "PMRFP data" tags are back |
| `/ontario` | "Sources listed", not "Public buyers" |
| An open tender, in the evening on its closing day | Still open until midnight in its own province |
| `/rfps` email box | Consent tick, and it says when the weekly email has not started |
| `/admin/feed-health` (admin) | Unchanged |

## Watch for two weeks

- Search Console: clicks to `/trades/*/*`. Pages leaving the index is expected. A fall in clicks on pages that stayed indexed is not.
- `/admin/analytics`: landings on trade × place pages, including from AI assistants.
- `/admin/feed-health`: after the first SEAO import, "Removed" for `seao`. It can rise once as cancelled calls come down. If more than a handful go in one run, read a few of the official notices. If more than 10 calls, and most of the open ones, are marked ended before closing in one run, none of them come down early: the feed shows "partial" with "calls marked ended before closing: held for review".

## Undo

- Pages left search by mistake: the whole rule is two functions in `src/lib/seo/place-pages.ts`, `decideTradePlaces` and `decideRegion`. Make them answer `indexable: true` for the pages that should come back, and change the tests that say otherwise. The page, the sitemap and the admin report all follow. The pages never went away, so nothing needs redirecting.
- Quebec calls archived by mistake: a call comes back by itself on the next import if its newest SEAO release says active again. If SEAO still says it ended, undoing the early removal (`endedUrls` in `src/lib/tenders/sync.ts`) only stops further ones; it does not bring the call back. List them from `rfp_changes` (`source_key` seao, `field` status, `new_value` archived, that day) joined to `rfp_posts` where `deadline` is today or later, and check each official notice. Putting one back is a database change: it needs the owner's yes, and that change must be live first or the next import takes it down again.
- Anything else: revert the release, or use the VPS rollback in `deploy/vps/GITHUB.md`.

## Needs the owner's yes, every time

Production deploys, new sources, turning any email job on, prices or plan changes, and any database change.

## Testing alerts

Never with real addresses. The alert tests use a stand-in database and a mocked mail sender. No job may be run by hand against production to "see if it works".
