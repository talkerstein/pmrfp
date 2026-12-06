# Project intelligence (first slice, 2026-12-02; live since 2026-12-03)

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

**It is live on pmrfp.com** at https://pmrfp.com/project-intel (noindex for now). PR 263 merged 2026-12-02. Dev applied the 11 tables and the twice-daily timer on 2026-12-03, and the first production run read:

- 819 open solicitations and 6,552 award rows from the City's open-data API
- 7,329 records and 814 project pages
- an empty review queue

Checked on pmrfp.com on 2026-12-05: a tender the City issued on Dec 4 (6003485674) is on the site, so the timer is collecting. 58 automated tests.

## What exists, honestly labelled

| Part | State | Evidence |
|---|---|---|
| Source registry: 65 sources with licence, method, cadence, gaps and a status each | **Implemented** | `src/lib/project-intel/sources/registry.ts`; admin page `/admin/project-intel` |
| Toronto Bids Solicitations collector (OGL-Toronto, CKAN API) | **Integrated** since 2026-12-03: production run ok, 819 rows seen, 814 projects; new City tenders arrive by the timer | `collect/run.ts`, `test/project-intel/collector.test.ts`, Dev's Dec 3 report |
| Toronto Bids Awarded Contracts collector | **Integrated** since 2026-12-03: production run ok, 6,552 rows seen, 6,515 new; re-read after the City's Dec 4 update | same |
| Toronto building permits and planning applications, looked up live by address (from the permit-history build) | **Tested**, used by the deep Ask | `ask/tools.ts` |
| Which sources are "integrated" (running in production) | **The two Toronto sources only.** Any other needs real rows in production `intel_source_state` first | `test/project-intel/admin.test.ts` asserts exactly these two |
| Collector behaviour: incremental, restartable checkpoints, rate limit, conditional requests, content hashes, schema-drift detection, bounded retries, review queue, stops on access restrictions | **Implemented and tested** | `collect/*`, collector tests |
| Matching records into projects: confirmed, suggested or conflicting links, with the reason, never merged on a guess | **Implemented and tested** | `resolve.ts` |
| 12-stage lifecycle and per-version change history (deadline moves and addenda show as changes) | **Implemented and tested** | `store.ts`, ask test "deadline amendment" |
| Project page, sections 1-9, numbered evidence | **Live**, rendered on production records | `src/app/[lang]/(v3)/project-intel/[slug]/page.tsx` |
| Insights labelled fact / derived (with method and sample) / hypothesis (with how to check it) | **Implemented** | `insights.ts` |
| Ask about this project: interpret, check answerability, ask back when the trade is unknown, look up, answer, verify, quality gate | **Implemented and tested**, used in the browser locally | `ask/*`, `test/project-intel/ask.test.ts` |
| Research units and monthly allowance (20 paid, 5 trial, set by Rishon 2026-12-02) | **Implemented and tested** | `ask/usage.ts` |
| Answer cache: by organization, project version, question type and context; never shared across companies | **Implemented and tested** | ask tests "org isolation", "cache reuse" |
| Feedback on answers, follow a project, "changed since you last looked" | **Implemented and tested** | `ask/feedback.ts` |
| E-mail notifications to followers | **Not built.** Follows are stored with the last version seen; a sender comes later and goes through the drafts-only rule | |
| Production tables (11) | **Applied** by Dev 2026-12-03 | `deploy/vps/project-intelligence.sql` |
| Collection timer, twice a day | **On** since 2026-12-03, 6:25 AM and 6:25 PM Toronto time. A run that finds the City file unchanged skips it, and the page's "last checked" date counts that check | `/api/cron/project-intel` |
| Search indexing of the pages | **Off** (noindex) until reviewed in production | |

## Decisions waiting on Rishon

1. ~~Monthly allowance~~ **Decided 2026-12-02: 20 research units a month on paid plans, 5 on a trial.** A normal question costs 1, a question with a live site check costs 2. Unanswerable, cached and failed answers cost nothing. No price changes. The plan comes from the existing session: paid or project-intelligence access counts as paid, and Trade access counts as trial.
2. ~~Merge go-ahead~~ **Merged 2026-12-02 (PR 263) and live.**
3. **Indexing.** Keep the pages noindex until the first week of production data has been read (from about 2026-12-10).

## Handoff for Dev

Done 2026-12-03 (Dev's report in the Migration update thread): tables applied, timer on, first run ok for both sources. The registry now calls both Toronto sources "integrated".

For the next source: apply its tables if any, run it once in production, read its `intel_source_state` row, and only then change its registry status.

## How to run it locally

```
node scripts/project-intel/collect-local.mjs .intel/local.sqlite
node scripts/project-intel/dev-local.mjs 3017
```

The second command starts `next dev` against the local copy, with a clearly fake test company ("Local Test Co (not a real company)", electrical) so the Ask box works without signing in. The Supabase variables are blanked. Both switches refuse to run in production. In the browser pane, use the `project-intel` launch configuration.

Tests: `npx vitest run test/project-intel` (58 passing on 2026-12-05).

## Known limits

- **Toronto only.** The next sources are in `BACKLOG.md`.
- **Titles.** They are built from the City's free-text descriptions. About 59 of 813 still read like a sentence ("The Optional Information Meeting…"), with no wrong facts.
- **Analysis text is English.** Page chrome is in English, French and Spanish, but the generated sentences are English only.
- **Comparable values are context, not estimates.** They are per document, never mixed across value bases, and need at least 3 comparables.
- **The live site check can time out.** It has a 12-second limit. When the City does not answer, the member is told and is not charged.
- **No win probabilities, ever.** Budget, decision makers and competitors' bids are not in the public record, and the answer says so for free.
- **Pre-existing test failures.** 12 tests in `test/d1-api/capture-*` fail with "Reviewed capture functions changed". They check Postgres capture-function definitions and read none of the files this work touches. Not re-run on a clean master.
