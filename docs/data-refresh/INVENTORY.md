# Data refresh inventory (2026-11-29)

Every scheduled import or clean-up of tenders, bids, contract awards, permits
and major projects in `talkerstein/pmrfp`: what it reads, when it runs, where
it runs now, what has it switched off, and when it last worked.

Tags: ✅ verified (read in code, a test, or live) · 🟡 likely · ❓ unknown.
Canada and the US are listed apart. Times are UTC (the VPS timers use UTC).

## In plain English

- **The importers are ready for the live server.** Every one of them already writes to the live database (Cloudflare D1) when the server's settings say so, and the live server's settings say so. ✅ (code and `deploy/vps/canonical-native-auth.compose.yaml`)
- **What switched the refreshes off is the server's timers, not the code.** After the move off Vercel (Nov 27), the 37 Vercel schedules stopped. On the VPS they only run as systemd timers that Dev installs by hand.
  - The repo's README says the 37 timers "are installed". Dev said on Nov 23 that the schedules were off and `CRON_SECRET` unset on his server. ❓ Only Dev can say which is true today.
  - The timer generator defaulted to the retired rehearsal app (`pmrfp-vps-app-1`, port 4320). The live app listens on port 4323. 🟡 Timers rendered with the defaults would call an app that no longer serves pmrfp.com. This PR removes the defaults, so the generator now refuses to run without the live container and port.
- **No one could see whether a feed worked.** There was no record of the last run. Public `/api/cron/*` returns 404. This PR adds a `feed_health` row per feed and an admin page, `/admin/feed-health`.
- **Last good import, judged from outside:** the newest SC (South Carolina) listing on pmrfp.com is SCBO ad 70511, posted at the source on Nov 24, 2026. 🟡 The live English board shows about 636 listings. Nothing newer was found, which fits "the refreshes stopped around the Nov 27 move". ❓ The exact last run is not visible read-only.

## What gates each group

| Gate | Jobs | Live setting |
|---|---|---|
| `PMRFP_VPS_CUSTOMER_ENGINE=d1` picks D1 | the 9 tender jobs, rfp-expiry, bid-checks | set in the production compose ✅ |
| `PMRFP_VPS_LIVE_AUTH=enabled` picks D1 | award-history, open-data, major-projects | set in the production compose ✅ |
| `CRON_SECRET` in the app container | every `/api/cron/*` call (the proxy answers 503 without it, 401 if wrong) | required env file `/opt/pmrfp/canonical/secrets/production-cron.env` 🟡 |
| A systemd timer on the VPS | every job | ❓ (see above) |
| Public nginx | `/api/cron/` returns 404 from the internet | ✅ `deploy/vps/canonical-nginx.conf` |

If only one of the two D1 flags were set, the other group would fall back to Supabase (now a recovery copy) or skip. Both are set today. ✅

## Canada

| Job (route) | Schedule (UTC) | Feeds | Writes (D1) | On/off | Safety rule before removing rows | Last success |
|---|---|---|---|---|---|---|
| `public-tenders` | daily 12:00 | Toronto open bids (CKAN CSV), SEAO Quebec (weekly OCDS files), Toronto awards, Nova Scotia awards (Socrata), Yukon (bids&tenders open-data CSV) · CanadaBuys open + awards | `rfp_posts`, `rfp_categories`, `rfp_changes`, forum auto-threads | ON in code. **CanadaBuys**: robots.txt bars bots, so the code default is OFF and files come from the /admin/canadabuys upload. Owner's decision of Dec 7, 2026 (`canadabuys-access.ts`): one daily download of the open-tender file when `CANADABUYS_DIRECT_FETCH=open`; awards stay on the upload | Archives a source's rows only if that source downloaded fine and matched at least its minimum (Toronto 3, SEAO 25, Toronto awards 10, NS 20, Yukon 1). Never deletes. ✅ | ❓ |
| `canada-local-tenders` | daily 12:48 | Ontario Northland, Saanich, FVRD, Portage la Prairie, Guelph/Eramosa (buyer websites) · SaskTenders · city lists (Nanaimo, Muskoka) | same | ON. **SaskTenders OFF** (`SASKTENDERS_ENABLED`, permission asked Oct 9, no answer). Nanaimo and Muskoka have permission, but their lists sit on a bids&tenders platform host, which the city gate refuses, so they never fetch ✅ | min 1 per site, SaskTenders 10 | ❓ |
| `closed-tenders` | Mon 11:00 | Yukon closed · CanadaBuys closed | same | ON, **CanadaBuys by upload only** (the Dec 7, 2026 decision covers the open-tender file, not this one) | history sources: min 20 / 100 | ❓ |
| `award-history/weekly` | Mon 10:05 | SEAO awards, Toronto awards, Toronto non-competitive · (US rows below) | `award_history`, `bid_results` | ON | Upsert only, never deletes. One failed source does not stop the others ✅ | ❓ |
| `award-history/monthly` | 3rd 10:20 | Montréal contracts, Ottawa contracts | `award_history` | ON | same | ❓ |
| `award-history/federal` | 5th 10:35 | Government of Canada contracts over $10K (open.canada.ca, ~640 MB) | `award_history` | ON | same | ❓ |
| `open-data/weekly` | Mon 10:15 | Building permits ≥ $5K (was $100K until Dec 7): Surrey, Maple Ridge, Airdrie, Kitchener (ArcGIS; Grande Prairie off since Dec 7, layer withdrawn) · Red Deer (data.reddeer.ca, its own JSON API, added Dec 7) · Seattle WA, Austin TX (US, Socrata, public domain, added Dec 7: ~800 each; Austin one lead per master project) · Chicago IL (Socrata, City Data Terms of Use read Dec 7: reuse allowed with the City's disclaimer in the credit; slow server, so each run reads the last 35 days, ~1,800 permits in 3 requests, 2 retries on 5xx, and the city fills up week by week) · US phase 2, added Dec 8, each run reads the last 90 days and fills up week by week: Miami FL (ArcGIS, CC BY 4.0, ~4,800), Columbus OH (ArcGIS, CC0, ~2,700), Minneapolis MN (ArcGIS, rights waived, ~2,400), Las Vegas NV (ArcGIS, public domain by policy, ~1,100, rows repeat per permit), Raleigh NC (ArcGIS Online layer, Open Raleigh Data Policy: the City may ask us to stop, ~1,000), Cincinnati OH and Baton Rouge LA (Socrata, public domain, ~1,500 and ~770) · Calgary (data.calgary.ca Socrata, added Dec 7, ~22,000 rows) | `permit_leads`, `open_data_runs` | ON | Upper size check only. Deletes only rows older than the 24-month window, so a short download cannot remove recent rows ✅ | ❓ |
| `open-data/monthly` | 2nd 10:50 | Calgary trade contractors (Socrata), Toronto planned procurements (CKAN) | `contractor_activity`, `planned_procurements` | ON | **Was none.** This PR: if a refresh would delete more rows than it keeps, it keeps the old rows and reports "partial" ✅ (test) | ❓ |
| `major-projects` | Sun 09:26 | BC major projects (WFS), Ontario builds, permits ≥ C$3M in Toronto, Calgary, Edmonton, Mississauga | `major_projects` (+ link groups) | ON | Never deletes. Marks rows stale only if the feed did not shrink by half (MIN_FEED_RATIO 0.5) ✅ | ❓ |
| `major-projects/funding` | Sun 09:41 | Quebec PQI, Edmonton capital, Manitoba capital | same | ON | same | ❓ |
| `major-projects/local` | Sun 09:56 | Halifax and Surrey permits; Toronto, Edmonton, Calgary, York development applications | same | ON | same | ❓ |
| `major-projects/corridor` | Sun 10:11 | Kitchener, Waterloo, Cambridge, Burlington, Oakville, Brampton permits; Hamilton, Oakville, Brampton applications | same | ON | same | ❓ |

## United States

| Job (route) | Schedule (UTC) | Feeds | Writes (D1) | On/off | Safety rule | Last success |
|---|---|---|---|---|---|---|
| `us-tenders` | daily 12:15 | SAM.gov contract opportunities (~240 MB CSV), NYC City Record (Socrata) | `rfp_posts` etc. | ON | min 100 / 3 | ❓ |
| `sc-tenders` | daily 12:20 | South Carolina SCBO (HTML, crawl-delay 10 s) | same | ON | min 15 | 🟡 newest live listing posted Nov 24 |
| `us-state-tenders` | daily 12:30 | Florida VBS, LA County, Delaware (Socrata), Washington WEBS (state bid calendar) and OMWBE bid board (added Dec 7: 5 of 25 and 17 of 161 kept that day, OMWBE repeats of WEBS dropped; one page each a day, OMWBE crawl-delay 10) | same | ON | min 3 / 3 / 1 / 1 / 3, 20 s budget each | ❓ |
| `us-local-tenders` | daily 12:40 | North Carolina eVP, City of Los Angeles (Socrata), City of Austin (Austin Finance Online, its own HTML list, added Dec 7; 1 of 25 open kept that day) | same | ON | min 10 / 1 / 1 | ❓ |
| `unc-system-tenders` | daily 12:42 | UNC System (HTML + detail pages, 1 s apart) | same | ON | min 4, dedupes against NC eVP | ❓ |
| `periscope-tenders` | daily 12:45 | COMMBUYS Massachusetts (CSV + detail pages, 2.5 s apart) · OregonBuys, Nevada ePro, BidBuy IL, NJSTART, ARBuy | same | COMMBUYS ON (Massachusetts said Oct 9 that no permission is needed). **The other 5 OFF** (`enabled:false`) ✅ | min 20; inserts only bids it could read in full | ❓ |
| `award-history/weekly` (US part) | Mon 10:05 | USAspending (API + zip files), TxDOT bid tabulations (Socrata) | `award_history`, `bid_results` | ON | Upsert only | ❓ |

## Clean-ups ("scrubs") and other jobs that touch listings

| Job | Schedule | What it does | Notes |
|---|---|---|---|
| `rfp-expiry` | daily 14:00 | Closes PM-posted listings past their deadline after a 7-day notice email | Sends email. Public-source rows are never expired by it (they are archived by the importers). Needs SMTP. |
| `bid-checks` | every 15 min | AI check of listings (Gemini) | **Paid key** (`GEMINI_API_KEY`, optional env file). Skips with 503 without it. Leave off until Rishon approves the spend. |
| `lifecycle` | hourly :33 | Account lifecycle emails | Sends email: separate switch-on step. |
| `site-tracking-purge` | Sun 08:40 | Deletes old site-tracking rows | Housekeeping, safe. |
| `rfp-alerts`, `saved-rfp-alerts`, `tender-digest`, `weekly-digest`, `lead-alerts`, `pm-job-alerts`, `buyer-follow-alerts`, `vendor-cert-reminders`, `contract-renewals`, `admin-weekly`, `insights-brief`, `forum-recurring`, `karma`, `link-signals`, `indexnow` | various | Customer emails, digests, forum, scores, search-engine pings | Not data imports. Switch on as a separate step (they send email or call outside services). |

## Live dry run, Nov 29, 2026 ~12:08 ET (read-only)

`test/live/feed-probe.test.ts` ran each route below once with `?dry=1` from a home connection, not the VPS, against an empty copy of the database. It made 52 requests to 21 public hosts and zero database writes (the probe fails on any write). ✅ All 8 routes answered HTTP 200 with no failed source. "Rows" = rows PMRFP would keep from today's feed.

| Country | Job | Rows per feed |
|---|---|---|
| CA | public-tenders | Toronto 11 · SEAO 243 · Toronto awards **0** · Nova Scotia awards 316 · Yukon 2 (CanadaBuys off) |
| CA | canada-local-tenders | Ontario Northland 1 · Saanich 1 · FVRD 0 · Portage la Prairie 0 · Guelph/Eramosa 0 (Nanaimo, Muskoka skipped: bids&tenders host) |
| CA | closed-tenders | Yukon closed 82 (CanadaBuys off) |
| CA | open-data/weekly (permits ≥ $100K, 24 months) | Surrey 881 · Maple Ridge 263 · Airdrie 1,240 · Grande Prairie 298 · Kitchener 842 · Red Deer not in this probe (added Dec 7; offline dry run 464) |
| CA | open-data/monthly | Calgary contractors 150 (3 trades) · Toronto pipeline 46 |
| CA | major-projects/funding | Quebec PQI 649 · Edmonton capital 97 · Manitoba capital 818 (**0 with a dollar value**) |
| US | us-state-tenders | Florida VBS 12 · LA County 18 · Delaware 10 |
| US | us-local-tenders | NC eVP 49 · Los Angeles 4 |

What it shows:
- **SEAO answered from here.** Seven requests reached donneesquebec.ca without a block. ❓ Whether the VPS's IP gets through.
- **Toronto awards gave 0. Cause found ✅:** the City changed its awards CSV. It has no "Successful Supplier" column any more, and the winners sit as JSON inside the "Award" cell, with the value often in `Initial_Contract_Val`. All 7,851 rows use the new format. Both the tender source (`toronto-awards`) and award history (`ca-toronto-awards`) read the old column, so they silently kept nothing.
  - **Fixed in PR 228.** The board reads the new CSV format first. On Nov 30 that gives 36 Toronto award listings (was 0), all 36 with a dollar value, e.g. Orin Contractors, $11,618,750, Dec 18, 2025.
  - **If the CSV still yields no suppliers,** the board falls back to the City Bids API (added on master by Dev's team, Nov 30). On Nov 30 both sources gave the same 36 contracts and suppliers, but the API had a value on only 1 of them.
  - **Board rule:** one business supplier per contract. Split awards and individuals' names stay off the board, as on master.
  - **Award history** gets 84 rows from the last year, one per winner, split awards included.
- **Manitoba capital has no dollar values** on its 818 rows. By design ✅: it is the provincial highway capital plan, which publishes no value per project. The code says so on every row.
- Not probed (large or slow): SAM.gov, SCBO, UNC, COMMBUYS, the award-history jobs, and major-projects core/local/corridor. Dev's dry-run commands in `DEV-SWITCH-ON.md` step 4 cover them from the VPS.

## Found while checking (risks, not all fixed here)

1. **SEAO behind a bot challenge.** If Québec's firewall blocks the dataset page, both SEAO importers fall back to a saved file list (newest week Oct 5 to 11, 2026). For tenders that was worse than silent: re-reading old weeks would make newer SEAO listings look "gone from the feed" and archive them.
   - **Fixed in PR 228 (merged Nov 30).** The tender run now fails for SEAO and touches nothing when the page is unreadable and the saved list is more than 14 days old. Award history reports "partial" with the reason.
   - ❓ Whether the VPS is blocked. From a home connection the page answered on Nov 29.
2. **Tender imports do not clear page caches.** The D1 board picks up new rows through the board revision triggers (`deploy/vps/customer-board-revision.sql`). 🟡 Award-history pages refresh only in memory.
3. **Toronto planned-procurements reader ignores CKAN's `success` flag.** An error page reads as zero rows. Zero rows delete nothing, and the new shrink guard covers a partial read. ✅ (test)
4. **Licences not yet confirmed for public display:** the ArcGIS permit cities (`licenceChecked:false`), Toronto non-competitive contracts ("not specified" on CKAN), TxDOT (no licence stated), several US Socrata feeds ("unconfirmed"). They were already importing before the move; counsel should confirm before any marketing push.
5. **Forum auto-threads:** `public-tenders` posts one automatic "PMRFP Board" forum thread per new tender (existing feature; `FORUM_AUTO_THREADS=0` turns it off). It returns 503 if the board's forum profile is missing on D1.

## Sources not on any schedule

CanadaBuys award history (upload only), Vancouver awards (local file only), Infrastructure Canada (upload only).
