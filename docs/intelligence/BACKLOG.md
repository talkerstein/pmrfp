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

## Project intelligence: next sources (ranked 2026-12-02)

Ranked by value to a paying member ÷ effort. "Already fetched" means the tender board downloads it today, so the licence and access are settled. Statuses live in `src/lib/project-intel/sources/registry.ts`. Nothing below is collected into project intelligence yet.

| # | Source | Why next | Blocked on | Size |
|---|---|---|---|---|
| 1 | **Ship the Toronto slice** (SQL + timer, then flip both sources to "integrated") | Built and tested; earns nothing until live | Dev (D1 tables, timer); Rishon (merge) | S |
| 2 | **SEAO open contracting data** (Quebec, CC BY 4.0, catalogue-src-024) | Notices, awards and amendments in one feed, so the whole project lifecycle; already fetched weekly | An adapter (field map + French text facts) | M |
| 3 | **Nova Scotia awards** (Socrata, catalogue-src-017) | Awards already feed the board; adds a second province's buyer history | An adapter | S |
| 4 | **CanadaBuys notices, awards, contract history** (OGL-Canada, catalogue-src-001/002/003) | The largest Canadian source of federal work | Their robots rule allows only search engines, so files come by admin upload ("manual"); wire the existing upload into project intelligence | M |
| 5 | **Toronto building permits as a collected source** (not only a live lookup) | Lets every project page show site permits without a paid lookup, and powers trade radar | Storage size decision (D1 via Dev) | M |
| 6 | **Vancouver, Calgary, Edmonton building permits** (catalogue-src-218/221/223) | Open APIs (OpenDataSoft, Socrata); the same report shape as Toronto | A licence check for each city, then adapters | M each |
| 7 | **Toronto Community Housing, TDSB, Infrastructure Ontario pipeline** (catalogue-src-056/063/078) | Large property owners with repeat work | Licence, robots and field-rights check; notice pages only, so likely "manual" | M |
| 8 | **Ottawa, Mississauga, Brampton procurement and development applications** | GTA and Ottawa coverage | Licence, robots and terms check for each; the bids&tenders-hosted ones stay blocked | M each |
| — | **Blocked, never fetched:** bids&tenders and the Ontario municipalities on it, MERX, Biddingo, Bonfire, BC Bid, Alberta Purchasing Connection, Ontario Tenders Portal | Their terms bar reuse | A written licence from the platform | — |

### Project intelligence: small fixes noted

- About 59 of 813 titles still read like a sentence. The board-title candidate skips `TITLE_NOISE`; route it through the same cleaner.
- Comparable values use the City's category plus a trade overlap. Add same-division-only as a second view once there is more than one buyer.
- Follow e-mails are not built. Follows store the last version seen; a daily digest sender goes through the drafts-only rule first.
