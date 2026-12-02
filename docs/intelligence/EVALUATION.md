# Evaluation

How the Toronto permit-history lookup is measured, and the numbers. All runs are read-only against the City's open-data API and reproducible from the seed. Run commands are in `OPERATIONS.md`; each cycle's story is in `ITERATION_LOG.md`.

## What is measured

### 1. `bench`: does a real permit come back when its address is typed?

- **Sample.** Real permits from both permit datasets (active and cleared, half each), drawn at seeded random offsets: one row per offset, one sample per address. `--sampler=pages5` replays the baseline's 5-row pages.
- **Typing.**
  - `--variant=filed` types the address exactly as the permit files it ("5631 Steeles AVE E").
  - `--variant=human` types it the way a person would: full words, "34A", ", Toronto, ON", and every fourth one prefixed "Unit 2, ".
- **Run.** `lookupProperty(query, { fresh: true })`: no cache, every call live.

**Metrics** (shares of samples):

| Metric | Meaning |
|---|---|
| `parse_ok` | The parser read a civic number and street |
| `resolved` / `ambiguous` / `not_found` / `errors` | How the address matched the City's address points |
| `recall` | **The sampled permit (number + revision) is in the report.** The headline number |
| `recall_geo` / `recall_street` / `recall_street_only` | Which route found it: GEO_ID, filed street address, or the street address alone |
| `geo_id_in_resolution` | The permit's GEO_ID is one of the resolved address points (of samples that have one) |
| `all_sources_ok` | Every City source answered in full |
| `p50_ms` / `p95_ms` | Latency of one lookup. **Valid only on a first run of a sample set:** a re-run with the same seed is served from the City's CDN cache |
| `mean_calls` | City API calls per lookup |

### 2. `complexes`: range address points (cycle 3)

- **Sample.** City address points whose LO_NUM < HI_NUM (complexes, strips, semis), drawn at seeded random offsets.
- **Checks.** Two lookups per point:
  - The dash form ("315-345 Flint Rd") must resolve to that point (`range_resolved_to_point`).
  - One number inside ("325 Flint Rd") must resolve to its own point or suggest the complex (`inside_covered` = `inside_resolved_own_point` + `inside_suggested_complex`).

### 3. Builder names (cycle 1)

662 distinct builder names from sampled Toronto permits, run through the old and the new `businessOnly()`. Every newly shown name was read by hand: a person newly shown is a failure.

## Results

| Run | File | Samples | Parsed | Resolved | Not found | Recall | Street only | p50 / p95 ms |
|---|---|---|---|---|---|---|---|---|
| Baseline (filed, 5-row pages, seed 7) | `2026-11-29-baseline.json` | 40 | 1.000 | 0.925 | 0.075 | 1.000 | 0.200 | 1,058 / 1,444 |
| Cycle 2 before, filed (seed 11) | `2026-11-29-c2-filed.json` | 40 | 1.000 | 0.925 | 0.075 | 0.925 | 0.125 | 1,048 / 1,689 |
| Cycle 2 before, human (seed 11) | `2026-11-29-c2-human.json` | 40 | 0.975 | 0.925 | 0.050 | 0.925 | 0.125 | cached |
| Cycle 2 after, filed | `2026-11-29-c2-filed-after.json` | 40 | 1.000 | 0.975 | 0.025 | **1.000** | 0.175 | cached |
| Cycle 2 after, human | `2026-11-29-c2-human-after.json` | 40 | 1.000 | 0.975 | 0.025 | **1.000** | 0.175 | cached |
| Cycle 3, filed | `2026-11-29-c3-filed.json` | 40 | 1.000 | **1.000** | 0 | **1.000** | 0.150 | cached |
| Cycle 3, human | `2026-11-29-c3-human.json` | 40 | 1.000 | **1.000** | 0 | **1.000** | 0.150 | partly cached (1,154 / 2,280) |

**Complexes** (seed 3, 20 range points; see `ITERATION_LOG.md` cycle 3):

| Run | File | Dash form resolves | Inside: own point | Inside: complex suggested | Inside covered | Wrong suggestions |
|---|---|---|---|---|---|---|
| Before cycle 3 (by construction) | — | 0/20 | 4/20 | 0/20 | 4/20 | — |
| Attempt 1 (500-row street scan) | `2026-11-29-c3-complexes.json` | 20/20 | 4/20 | 12/20 | 16/20 | 0 |
| Attempt 2 (`LO_NUM` window) | `2026-11-29-c3-complexes-a2.json` | 20/20 | 4/20 | 16/20 | **20/20** | 0 |

**Latency reference.** For a fresh, uncached latency figure, use the first run of a sample set: baseline p50 1,058 ms and p95 1,444 ms; cycle 2 first run p50 1,048 ms and p95 1,689 ms.

Builder names (cycle 1): 231 → 246 distinct names shown (41.1% → 43.0% of rows), 0 people newly shown, 0 lost.

## What these numbers do and do not prove

- **Recall is end to end.** Recall is measured on real permits typed the two ways people type, against the live City API. It is the number a customer feels ("my renovation is missing").
- **40 samples is small.** One miss moves recall by 2.5 points. The runs catch defects (each miss in cycle 2 was a real parser bug); they do not pin recall to a decimal. Run `--n=100` with a new seed before quoting a figure publicly.
- **Precision is not measured yet.** The argument for it:
  - Both routes require an exact civic and street (plus type and direction where known), or the exact GEO_ID of strictly matched points.
  - A wrong permit would need the City to file a different property under the same number and street.
  - A measured check (every returned permit's filed address against the typed one) is on the backlog.
- **The street route matters.** 12–20% of permits are found only by the street route. The GEO_ID on a permit is often not the point the City's address list returns. Dropping either route loses real history.
- **Coverage gaps are structural, not bugs.** Cleared permits before 2017 and inspection results are not in the open data. The report says so on every page.
