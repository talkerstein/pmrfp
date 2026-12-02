# Iteration log

The bounded protocol from the playbook: a bootstrap build, then at most 3 improvement cycles, at most 2 attempts per hypothesis. Each cycle names one hypothesis, the change, the before and after on the same measurement, and a verdict. Benchmark files are in `benchmarks/`; how they are measured is in `EVALUATION.md`.

## Bootstrap (2026-11-29)

**Built:**
- The parser, the address-point resolver, the strict CKAN client and the normaliser.
- Lifecycle stages, trade signals and the report.
- The lookup and its guards, the CLI, the page (en/fr/es), tests and these docs.

**Baseline** (`2026-11-29-baseline.json`, seed 7, 40 real permits, 5-row pages, the filed address typed as filed):

| Metric | Value |
|---|---|
| Recall (sampled permit returned) | 1.000 |
| Resolved to a City address point | 0.925 |
| Not in the City's address list | 0.075 |
| Found by GEO_ID route | 0.800 |
| Found only by the street route | 0.200 |
| Permit's GEO_ID is in the resolved points | 0.821 |
| Latency p50 / p95 | 1,058 ms / 1,444 ms |
| City calls per lookup (mean) | 5.85 |

**Found and fixed while building** (tests added for each):
- "Unit 101, 100 King St W" was read as a street called "Unit 101". The street line is now picked by its civic-number pattern first.
- A demolition permit whose scope mentions "brick" was tagged as masonry work. Demolition permits now get explicit tags only.
- A large tower (2 St Clair Ave W, 89 jobs) produced one "large value" line per permit and one "open a long time" question per revision. Now there is one large-value finding (the largest, with a count), and long-open questions are one per job, oldest first, at most 5, plus "and N more".
- The page said "1 new units" and "1 rows", counted a record twice when both routes returned it, and showed the check time in UTC. Fixed: plural forms, distinct records used, America/Toronto time.

**Weakness the baseline hid:** its 5-row pages were consecutive rows (35 distinct addresses of 40). Later runs use one row per random offset (independent samples).

## Cycle 1: builder names hidden by the privacy rule

**Hypothesis.** `businessOnly()` withholds real businesses whose names end in "Build(s)", "Design Build", "Design(s)", "Studio", or which are named after their property ("782 Spadina Road Inc"). Widening those words shows more businesses and no more people.

**Measure.** 662 distinct builder names sampled from Toronto permits. Each was run through the old and new rule, and every newly shown name was read by hand.

| | Before | After |
|---|---|---|
| Distinct names shown | 231 | 246 |
| Share of sampled rows with a builder shown | 41.1% | 43.0% |
| Newly shown names that are people | — | 0 |
| Names lost | — | 0 |

Still refused (tests): "JOHN SMITH 12 MAIN ST", "123 Main St Contracting" (an address-named company needs a legal suffix).

**Verdict: kept.** The rule is shared with every importer; all its tests pass. The names stay in the session scratchpad, not the repo.

## Cycle 2: the parser on realistically typed addresses

**Hypothesis.** People type "5631 Steeles Avenue East, Toronto, ON" or "Unit 2, …". The parser handles that, and recall stays at least 95%.

**Before** (`c2-filed.json`, `c2-human.json`; seed 11, 40 independent samples):

| Metric | Filed form | Human form |
|---|---|---|
| Parsed | 1.000 | 0.975 |
| Recall | 0.925 | 0.925 |
| Resolved | 0.925 | 0.925 |
| Not found | 0.075 | 0.050 |

The hypothesis failed. The 3 misses came down to 2 defects:
1. **"Ste" inside "Steeles".** The unit pattern matched the start of the street name, so "5951 Steeles Ave E" lost its street (2 misses, and the parse failure on "Unit 2, 5631 Steeles Avenue East").
2. **The complex form "1-87 Bredonhill Crt".** It was read as unit 1 of number 87, and permits filed under "1-87" were never asked for (1 miss).

**Change (attempt 1 of 2):**
- Unit words must be whole words. Short forms (Ste, PH, #) must be followed by a digit. "PH2" is its own form.
- The dash form a person typed is kept (`civicRaw`) and added to the permit street query.
- Regression tests: Steeles, Stephen, Phoebe, Apted, Unitarian; and "Unit 2,", "Ste 400,", "PH2 -", "#1205".

**After** (`c2-filed-after.json`, `c2-human-after.json`; same seed, same samples):

| Metric | Filed form | Human form |
|---|---|---|
| Parsed | 1.000 | 1.000 |
| Recall | **1.000** | **1.000** |
| Resolved | 0.975 | 0.975 |
| Not found | 0.025 | 0.025 |
| Found only by the street route | 0.175 | 0.175 |
| Permit's GEO_ID is in the resolved points | 0.892 | 0.892 |

Latency in the "after" runs (p50 about 25 ms) is not comparable: the same URLs were served from the City's CDN cache. Compare latency only on a first run (c2-filed: p50 1,048 ms, p95 1,689 ms).

**Verdict: kept.** The one address still not found was 1-87 Bredonhill Crt. Its permit was found by the street route, but the address did not resolve. That led to cycle 3.

## Cycle 3: complexes stored as one range point

**Finding** (live, 2026-11-29). The City stores 1-87 Bredonhill Crt as ONE address point: ADDRESS_NUMBER "1-87", LO_NUM 1, HI_NUM 87, with 471 permits filed under it. The resolver asked only for "87". A sample of 3,000 address points has 13 ranges (0.43%, roughly 2,300 citywide): complexes, commercial strips and semis. They draw many permits.

**Hypothesis.** (a) Asking for the dash form as well resolves a typed complex to its point. (b) A single number inside a complex ("51 Bredonhill Crt") can be pointed at the complex without wrong suggestions.

**Change (attempt 1 of 2):**
- `pointNumbers()` asks for "87" and "1-87". A single number stays a scalar filter, so the common URL is unchanged.
- When nothing matches, one capped street scan (500 rows, no geometry) runs in parallel with the permit calls. `rangesContaining()` returns range points on the same street that contain the number, on the same side of the road: when both ends share parity, a number of the other parity is across the road.
- The scan is a suggestion only. It shows as a link in the not-found box and never resolves silently, because the City does not say which numbers a range covers. A failed scan never marks the source failed.
- When the dash form matched a complex, the page no longer says "unit 1".
- New benchmark mode: `complexes`.

**Before.** By construction, no range point could be returned: the query asked only for the single civic, and no suggestion existed. Only numbers with their own point were covered.

**After attempt 1** (same-seed benchmark, `c3-filed.json`, `c3-human.json`; same 40 samples as cycle 2):

| Metric | Cycle 2 after | Cycle 3 |
|---|---|---|
| Resolved | 0.975 | **1.000** (both typing styles) |
| Not found | 0.025 | 0 |
| Recall | 1.000 | 1.000 |
| Found by GEO_ID route | 0.825 | 0.850 |
| Found only by the street route | 0.175 | 0.150 |
| Permit's GEO_ID is in the resolved points | 0.892 | 0.919 |
| City calls per lookup | 6.00 | 6.05 |

**Complexes benchmark, attempt 1** (`c3-complexes.json`; seed 3, 20 range points):
- The dash form resolved to its point 20/20.
- One number inside: 4 resolved to their own point and 12 suggested the complex, so 16/20 (80%) were covered.
- **The 4 misses were all long streets** (Weston Rd, Eglinton Ave W, Victoria Park Ave, Yonge St): the 500-row scan stopped before it reached the complex.

**Change (attempt 2 of 2).**
- Replaced the street scan with an exact filter: points on the street whose range starts 0 to 100 numbers below the typed one (`LO_NUM IN [n-100 … n]`; CKAN has no range filter). It is one smaller call and works on any street length.
- Numbers with a suffix and typed ranges skip the call.
- Tests cover the window and the skip.

**After attempt 2** (`c3-complexes-a2.json`; same seed, same 20 points):

| | Before cycle 3 | Attempt 1 | Attempt 2 |
|---|---|---|---|
| Dash form resolves to the complex's point | 0/20 | 20/20 | 20/20 |
| Number inside: resolves to its own point | 4/20 | 4/20 | 4/20 |
| Number inside: complex suggested | 0/20 | 12/20 | **16/20** |
| Number inside: covered | 4/20 | 16/20 | **20/20** |
| Wrong or extra suggestions | — | 0 | 0 |

**Caveat.** The 20 points come from 500-row pages of consecutive ids, so they cluster: 6 are on Woodsworth Rd. The test catches whether the method works; it does not estimate a citywide rate.

**Verdict: kept (attempt 2).** Known limit: a complex whose range starts more than 100 numbers below the typed number gets no suggestion. The widest range seen was 86 numbers (1-87 Bredonhill Crt).

Live checks: "1-87 Bredonhill Court" now resolves (472 permits, 35 jobs, 14 planning applications; North York, Eglinton-Lawrence), and the page no longer says "unit 1". "51 Bredonhill Crt" and "4286 Weston Rd" show the complex link in English and French, with no console errors.

## End of the bounded protocol

Three improvement cycles are used, the last on its second attempt. Further work is ranked in `BACKLOG.md`. The first items that need no storage are measuring precision and a recall run at n=100.

## What the cycles did not cover

- **Precision is argued, not measured.**
  - Both permit routes match an exact civic and street, or the exact GEO_ID of strictly matched points.
  - A wrong permit would need the City to file another property under the same number and street.
  - The benchmark measures recall only (backlog).
- **Only Toronto addresses.** Other cities need their own resolver (backlog 4 and 9).
