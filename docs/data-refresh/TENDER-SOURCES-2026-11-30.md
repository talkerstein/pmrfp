# More Canadian tenders: sources hunt (2026-11-30)

Rishon asked for more tenders on PMRFP. This is what was checked, what was added, and what it should do to the board.
✅ verified · 🟡 likely · ❓ unknown.

## The short version

- **New free sources that allow reuse are almost gone.** About 350 Canadian public buyers were checked on Nov 30: municipalities, provinces, school boards, hospitals, housing authorities, utilities and universities. Only one was clean to build: Surrey, BC, which has 2 open construction calls. Everything else sits behind a bid platform whose terms bar reuse, behind a robots.txt or bot wall, or repeats SEAO. The full list is in `briefs/strategy/feed-map/canada-hunt-2026-11-30.csv` (354 rows).
- **The biggest gain was inside data we already import.** SEAO (Quebec) publishes every public call as open data under CC BY 4.0. Our filter threw away a third of the building calls in it. Fixed in this PR: on Nov 30, SEAO's open calls yield **487 listings instead of 339** (+148, +44%). ✅
- **The next gains need a "yes" by email.** Four drafts are in `briefs/outreach/2026-11-30-tender-permission-queue.json`; none are sent. SaskTenders alone would add about 40 listings, and its importer is already built.

## Expected rise on the Canadian board

The board shows **53 open Canadian tenders** today ✅, because the daily imports have been off since the move to the new server on Nov 27.

| Step | Canadian open tenders | How sure |
|---|---|---|
| Today (imports off) | 53 | ✅ |
| Dev turns the import timers on (`DEV-SWITCH-ON.md`) | about 260 (SEAO 243, Toronto 11, Yukon 2 and the small buyer sites in the Nov 29 dry run) | 🟡 |
| This PR, SEAO filter fix, after the timers are on | about 365 (SEAO about 350) | 🟡 |
| SaskTenders says yes (draft 1) | about 405 | 🟡 Oct 15 count |
| PEI says yes (draft 2) | about 415 | 🟡 |

The SEAO gain was measured on 1,447 open calls ✅ (339 kept before, 487 after). The Nov 29 dry run turned the old filter's count into 243 board listings, so the same +44% gives about 350 🟡. US tenders (552 open) are separate and unchanged.

SEAO award history uses the same filter, so it gains building awards too. That gain was not measured ❓.

## Ranked: what was added, what is waiting, what was rejected

| # | Source | What | Open construction now | Decision |
|---|---|---|---|---|
| 1 | **SEAO (Quebec), filter fix** | Calls the buyer codes "C01 – Bâtiments" were dropped when the title named no trade word ("Construction d'un garage municipal") or gave a street address ("au 227, rue Racine"). Now: addresses are cut out before the road-work check; C01 calls with no trade word count as general contracting; new trade words (nurse-call systems, fan coils, cold rooms, cooling towers, fume hoods, fencing, locks, escalators, green-space upkeep). | +148 of 1,447 open calls ✅ | **Added in this PR** |
| 2 | SaskTenders (all Saskatchewan public buyers) | Importer built Oct 15, off until they agree (`SASKTENDERS_ENABLED`). Asked Oct 9, no reply. | 42 of 242 on Oct 15 🟡 | **Draft follow-up** (perm-2026-11-30-01) |
| 3 | Government of PEI (departments, Health PEI, PEI Housing, towns on the PEI system) | Site has a Radware bot wall; the notices are also on the CanadaBuys website, which bars bots, and not in the CanadaBuys open-data file. Route: they copy notices@pmrfp.com. Never emailed (the Oct 9 draft was not sent). | 10 of 19 🟡 | **Draft** (perm-2026-11-30-02) |
| 4 | CanadaBuys (federal) | The open-data CSV is OGL-licensed but hosted on a site whose robots.txt bars bots, so it runs on manual uploads. Asks for one automated download a day, and for a feed that includes provincial notices. No contact listed on open.canada.ca: find the address on the CanadaBuys "Contact us" page in a browser. | ❓ (federal list already on the board through uploads) | **Draft** (perm-2026-11-30-03) |
| 5 | City of Surrey, BC | Own site, robots and terms allow. | 2 (one is a prequalification we skip) ✅ | Not built: about 1 listing. Re-check monthly. |
| 6 | Charlottetown | 3 open construction 🟡. Asked Oct 9 and Oct 28 from info@, no reply. | 3 | Wait. No third ask. |
| 7 | Summerside | Only named staff contacts, no role address. | 1 | Rejected: too small. |
| 8 | Données Québec (SEAO dataset page) | On Nov 30 the page answered our server-style fetch with a browser check; the files still download. PR 228 makes that a failed SEAO run that changes nothing. | (risk to row 1) | **Held draft** (perm-2026-11-30-04): send only if `/admin/feed-health` shows SEAO failing 2+ days. |
| — | NBON (New Brunswick) | Permission is link-only. | — | Rejected: no crawling. |
| — | nunavuttenders.ca | robots.txt bars all bots. | — | Rejected. |
| — | Gatineau, Hydro-Québec, OMHM own pages | Same calls as SEAO. | — | Rejected: duplicates. |
| — | Ontario municipalities, school boards, hospitals | Nearly all on bids&tenders, Bonfire, Biddingo or MERX. | — | Rejected: platform terms. |
| — | Winnipeg open data | Last updated May 2023; the City itself is on MERX. | — | Rejected: stale. |
| — | Oct 15 re-checks: Pitt Meadows, Brandon, Selkirk, North Grenville, South Frontenac, Lakehead, Algoma, Carleton Place, Pembroke | Own sites, allowed. | 0 or 1 each ✅ | Rejected: nothing to list. |
| — | Toronto open bids (already imported) | 40 open, 11 kept; the rest are goods and professional services. | — | No gap. |

## What the SEAO fix keeps out on purpose

The C01 code also covers work that isn't for property trades. These stay out ✅ (unit tests in `test/unit/seao.test.ts`):

- Hydro-Québec substations and power stations ("Montréal / Poste Des Sources (315-25 kV)", "Nord-du-Québec / Centrales La Grande"). Three of these, kept before by accident, are now dropped.
- Water and wastewater plants and pumping stations, unless the title names a trade (a roof at a treatment plant stays).
- Road and street work, metro structures, IT cabling, engineering, architecture, labour, vehicles, rentals, supply-only purchases.
- Septic-tank pumping (a truck service). Septic installs stay as plumbing.

## How it was measured

The SEAO weekly files for Oct 19 to Nov 29 were downloaded once (the `/download/` URLs, which robots.txt allows), and the old and new filters were run on the same 1,447 open calls. Both lists were reviewed by hand: the 151 newly kept calls are building work, and the 3 lost ones are Hydro-Québec power-station jobs. The one-off measuring scripts were not committed.
