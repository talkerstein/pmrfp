# Property & construction intelligence: start here

What this folder is: the verified, dated record behind PMRFP's property intelligence work, so the next session does not re-check what is already known or repeat a mistake. Read it in this order:

| File | What it holds |
|---|---|
| `BASELINE.md` | The repo audit (2026-11-29): what exists, what is broken or thin, what to reuse |
| `DECISIONS.md` | Every design call and why (architecture, privacy, pricing, what was ruled out) |
| `SOURCE_REGISTRY.yaml` | Every official source checked, with status, licence, freshness and evidence links |
| `SOURCE_PROOFS/` | The raw facts behind the registry: dated checks, samples, counts, field lists |
| `EVALUATION.md` | How the lookup is measured, and the numbers |
| `ITERATION_LOG.md` | Each improvement cycle: hypothesis, change, before/after, verdict |
| `BACKLOG.md` | Ranked next work, with the evidence for each item |
| `OPERATIONS.md` | How to run the checks and benchmarks, what can break, what to watch |
| `benchmarks/` | Benchmark outputs (JSON, one per run) |
| `PROJECT-INTEL.md` | Project intelligence (2026-12-02): Toronto tenders + awards into project pages and the paid Ask; what is built, tested and waiting |

## The shipped slice (not deployed)

**Permit history** at `/permit-history?address=…`: a Toronto address gets every City building permit since 2017, grouped into jobs, plus planning applications, findings with the source rows behind them, questions to ask, and the coverage gaps said out loud. Read live from the City's open data, so there is no database change and no data copy.

- Code: `src/lib/property-intel/` (pure parts unit tested), page `src/app/[lang]/(v3)/permit-history/page.tsx`, text `src/i18n/messages/permitHistory.ts` (en/fr/es).
- Tests: `test/unit/property-intel/` and new cases in `test/unit/open-data.test.ts`.
- CLI: `node scripts/intelligence/run.mjs lookup "5 Stratheden Rd"` · `check --write` · `bench --n=40 --seed=11 --variant=human --write` · `complexes --n=20 --seed=3 --write`.

## Rules every future session keeps

1. A City field is shown with its own meaning. "Closed" is the City's status, never "passed final inspection". A declared value is the applicant's estimate, never a contract price.
2. Every finding names the source rows it came from. No evidence, no finding.
3. Names: businesses only (`businessOnly()`); owners and individuals are never shown. Planner contact fields are never requested.
4. A failed or partial source is reported as failed or partial, never as "no records".
5. Nothing is deployed, billed, sent or written to production without Rishon's explicit go-ahead. D1 changes go through Dev.
