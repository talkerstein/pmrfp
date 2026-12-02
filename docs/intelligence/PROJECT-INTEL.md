# Project intelligence (first slice, 2026-12-02)

## In plain English

PMRFP can now take a real public project, the City of Toronto's open tenders and five years of its contract awards, and turn each one into a project page. The page answers five questions:

- what is happening
- whether it is an opportunity for you
- who is involved
- what to watch
- what is known and what the public record leaves out

Every sentence on the page points to the City record it came from.

A paying member can also ask a question about the project ("Is this worth pursuing for us?", "What could disqualify us?", "Who usually wins this division's work?"). The answer uses only:

- that project's records
- linked City records
- the member's own company profile
- optionally, a live check of permits at the site address

It shows its evidence and its arithmetic. It says what it cannot know. A check refuses any answer that names a company, date or dollar figure not found in the records.

It works end to end on real data on this computer, as of 2026-12-02:

- 818 open solicitations and 6,552 award rows from the City's open-data API
- 813 project pages
- 55 automated tests

**It is not live on pmrfp.com yet.** It needs Dev to add 11 new database tables and one timer, and Rishon's go-ahead to merge.

## What exists, honestly labelled

| Part | State | Evidence |
|---|---|---|
| Source registry: 65 sources with licence, method, cadence, gaps and a status each | **Implemented** | `src/lib/project-intel/sources/registry.ts`; admin page `/admin/project-intel` |
| Toronto Bids Solicitations collector (OGL-Toronto, CKAN API) | **Tested**: real records through the whole pipeline locally and in tests | `collect/run.ts`, `test/project-intel/collector.test.ts` |
| Toronto Bids Awarded Contracts collector | **Tested** (same) | same |
| Toronto building permits and planning applications, looked up live by address (from the permit-history build) | **Tested**, used by the deep Ask | `ask/tools.ts` |
| Any source "integrated" (running in production) | **None yet.** The word is reserved until a production run shows rows in `intel_source_state` | `test/project-intel/admin.test.ts` asserts this |
| Collector behaviour: incremental, restartable checkpoints, rate limit, conditional requests, content hashes, schema-drift detection, bounded retries, review queue, stops on access restrictions | **Implemented and tested** | `collect/*`, collector tests |
| Matching records into projects: confirmed, suggested or conflicting links, with the reason, never merged on a guess | **Implemented and tested** | `resolve.ts` |
| 12-stage lifecycle and per-version change history (deadline moves and addenda show as changes) | **Implemented and tested** | `store.ts`, ask test "deadline amendment" |
| Project page, sections 1-9, numbered evidence | **Implemented**, rendered on real records locally | `src/app/[lang]/(v3)/project-intel/[slug]/page.tsx` |
| Insights labelled fact / derived (with method and sample) / hypothesis (with how to check it) | **Implemented** | `insights.ts` |
| Ask about this project: interpret, check answerability, ask back when the trade is unknown, look up, answer, verify, quality gate | **Implemented and tested**, used in the browser locally | `ask/*`, `test/project-intel/ask.test.ts` |
| Research units and monthly allowance (20 paid, 5 trial, set by Rishon 2026-12-02) | **Implemented and tested** | `ask/usage.ts` |
| Answer cache: by organization, project version, question type and context; never shared across companies | **Implemented and tested** | ask tests "org isolation", "cache reuse" |
| Feedback on answers, follow a project, "changed since you last looked" | **Implemented and tested** | `ask/feedback.ts` |
| E-mail notifications to followers | **Not built.** Follows are stored with the last version seen; a sender comes later and goes through the drafts-only rule | |
| Production tables (11) | **Written, not applied** | `deploy/vps/project-intelligence.sql` |
| Collection timer, twice a day | **Configured in `vercel.json`, not on the server** | `/api/cron/project-intel` |
| Search indexing of the pages | **Off** (noindex) until reviewed in production | |

## Decisions waiting on Rishon

1. ~~Monthly allowance~~ **Decided 2026-12-02: 20 research units a month on paid plans, 5 on a trial.** A normal question costs 1, a question with a live site check costs 2. Unanswerable, cached and failed answers cost nothing. No price changes. The plan comes from the existing session: paid or project-intelligence access counts as paid, and Trade access counts as trial.
2. **Merge go-ahead.** Everything is uncommitted in the worktree `pmrfp-intelligence-platform-91ab1e`.
3. **Indexing.** Keep the pages noindex until the first week of production data has been read.

## Handoff for Dev

1. Apply `deploy/vps/project-intelligence.sql` to the production application D1. It only adds tables, and the rollback is in the file header. The app works before and after it is applied: the pages say "not available yet" until the tables exist.
2. Regenerate the VPS timers with `deploy/vps/render-cron-units.mjs` so `/api/cron/project-intel` runs (schedule `25 11,23 * * *`, Bearer `CRON_SECRET` like the other crons).
3. After the first run, check `intel_source_state` for both Toronto sources. Only then change their status from "tested" to "integrated" in the registry.

## How to run it locally

```
node scripts/project-intel/collect-local.mjs .intel/local.sqlite
node scripts/project-intel/dev-local.mjs 3017
```

The second command starts `next dev` against the local copy, with a clearly fake test company ("Local Test Co (not a real company)", electrical) so the Ask box works without signing in. The Supabase variables are blanked. Both switches refuse to run in production. In the browser pane, use the `project-intel` launch configuration.

Tests: `npx vitest run test/project-intel` (55 passing on 2026-12-02).

## Known limits

- **Toronto only.** The next sources are in `BACKLOG.md`.
- **Titles.** They are built from the City's free-text descriptions. About 59 of 813 still read like a sentence ("The Optional Information Meeting…"), with no wrong facts.
- **Analysis text is English.** Page chrome is in English, French and Spanish, but the generated sentences are English only.
- **Comparable values are context, not estimates.** They are per document, never mixed across value bases, and need at least 3 comparables.
- **The live site check can time out.** It has a 12-second limit. When the City does not answer, the member is told and is not charged.
- **No win probabilities, ever.** Budget, decision makers and competitors' bids are not in the public record, and the answer says so for free.
- **Pre-existing test failures.** 12 tests in `test/d1-api/capture-*` fail with "Reviewed capture functions changed". They check Postgres capture-function definitions and read none of the files this work touches. Not re-run on a clean master.
