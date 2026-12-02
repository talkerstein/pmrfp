# Backlog (ranked)

Rank = value to a paying customer ÷ effort, with what blocks it. Evidence links are in `SOURCE_REGISTRY.yaml` and `EVALUATION.md`.

| # | Item | Why it matters | Blocked on | Size |
|---|---|---|---|---|
| 1 | **Ship `/permit-history`** behind Rishon's go-ahead: merge, verify one lookup on the VPS, add to the sitemap and nav | The slice is built and tested; it earns nothing until live | Rishon (merge); Dev (confirm the VPS can reach the City API) | S |
| 2 | **Watch an address** (e-mail when a new permit or status change appears) | The repeat-use hook that justifies a monthly plan for agents, PMs and investors | Storage for watchlists and a daily job: D1 tables via Dev | M |
| 3 | **Pre-2017 history** from the cleared-permits 2000-2016 CSV | Agents and inspectors care most about old renovations; today the report says "not checked" | A storage decision: a static per-address index file in R2, or D1 via Dev | M |
| 4 | **Same report for Mississauga and Brampton** (both carry street addresses) | GTA coverage; Mississauga has unit numbers | Mississauga terms PDF re-read; Brampton daytime re-test (layer empty at 03:30 ET) | M |
| 5 | **Trade radar**: every new permit in a ward or postal area matched to a trade, for Trade Pro | Turns permits into leads. The trade tags and reasons already exist per permit | Needs a daily scan (D1 or a cached file); privacy is the same as now (business builders only) | M |
| 6 | **Contractor track record**: permits by builder (business names only), open versus closed, dormant ratio | A strong buyer signal ("this builder leaves permits dormant") | Needs the full permit table (D1), plus counsel on naming builders in a negative light | L |
| 7 | **PDF / print export** of a report, branded, for agents' listing files | Agents attach it to listings; drives word of mouth | None (print CSS exists) | S |
| 8 | **Inspection outcomes** | The biggest gap in the open data ("closed" ≠ passed) | The City does not publish them; ask the City (an open-data request) | — |
| 9 | **US cities** (Austin, Seattle, Cincinnati, NYC, Orlando, Chicago) with the same report shape | US expansion; Austin and Seattle are public domain with contractor fields | Keep Canada and US separate (memory `feedback_country_separation`); owner/applicant columns must never be carried | L |
| 10 | **Brampton import guard check** | Its layer returned 0 rows at about 03:30 ET; a sync then imports nothing | Re-test in daytime; consider scheduling the sync after 08:00 ET | S |

## Small fixes noted while building

- Permit `STREET_TYPE` codes versus address-point type labels differ for a few types (Crcl/Crct). No miss in the cycle 2 or 3 benchmarks came from it; the street route covers it.
- **Two new active-permit statuses** from `check` on 2026-11-29: "Open" and "Agreement in Progress".
  - They are shown as the City writes them, grouped as "Other", and counted as open, which is accurate for both.
  - Map them to a stage only after reading the City's data dictionary (the Building Permits readme on the open-data page); do not guess.
- **Measure precision.** Add to `bench`: every returned permit's filed civic and street against the typed one. Today precision is argued from the exact-match filters, not measured (`EVALUATION.md`).
- **Recall at n=100.** Run `bench --n=100` on a fresh seed, in both variants, before quoting a recall figure in sales copy.
- `toronto.ts` `datastoreAll` (TOBids imports) reads a `success:false` answer as zero rows (verified in code 2026-11-29). An import on such a day would look like "no contracts". Move it to the strict client in `property-intel/toronto/ckan.ts`.
- `check` samples 3,000 status rows. A full status census needs the 2000-2016 CSV, or many pages.
