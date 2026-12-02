# Refresh cost and the feeds that need money or permission (2026-11-29)

✅ verified · 🟡 likely · ❓ unknown. Figures in US dollars per month.

## Monthly cost of running the 18 import jobs

| Item | Estimate | Why |
|---|---|---|
| VPS (Hostinger KVM 2) | **$0 extra** 🟡 | Flat monthly plan, already paid. The imports run a few minutes a day. |
| Cloudflare D1 (Workers Paid, $5/mo base already paid) | **$0 extra** 🟡 | The plan includes, by Cloudflare's published pricing (❓ not checked today), about 25 billion rows read and 50 million rows written a month. The imports read a few thousand rows a run, scan award and permit counts weekly, and write only changed rows (tenders) or upsert weekly batches (awards, permits, projects). Estimated well under 1% of the included amounts. |
| D1 transport Worker requests | **$0 extra** 🟡 | Hundreds of calls a day against 10 million included a month. |
| Download bandwidth to the VPS | **$0 extra** 🟡 | About 10 to 15 GB a month: SAM.gov ~240 MB daily, the federal contracts CSV ~640 MB monthly, USAspending zips weekly. That is inside the plan's allowance (❓ exact allowance). |
| **Total for refreshes** | **about $0 extra, under $5 even if D1 goes over** 🟡 | Overall hosting stays in the ~$45–115/mo range estimated after the move. |

Optional, **not included and off**: `bid-checks` (AI check of listings) needs a paid Google Gemini key. At the default "flash-lite" model and the job's 8-listings-per-15-minutes cap, it is likely a few dollars a month. 🟡 It needs Rishon's yes on the spend before anyone adds the key.

## Feeds that need permission or a licence check (no money)

| Feed | Status | What's needed |
|---|---|---|
| CanadaBuys (open tenders, awards, closed) | OFF in the cron; robots.txt allows only Google and Bing ✅ | Written permission from PSPC/CanadaBuys. Until then an admin uploads the files at /admin/canadabuys. |
| SaskTenders | OFF, built ✅ | Permission asked Oct 9, no answer. Follow up once or drop. |
| Nanaimo, Muskoka | Permission yes, but the lists sit on a bids&tenders host, so the code refuses them ✅ | Nothing to do. bids&tenders' terms bar reuse. |
| Periscope: Oregon, Nevada, Illinois, New Jersey, Arkansas | OFF (`enabled:false`) ✅ | Terms unconfirmed per state. Massachusetts (COMMBUYS) said no permission is needed. |
| ArcGIS permit cities (Surrey, Maple Ridge, Airdrie, Grande Prairie, Kitchener) | ON, `licenceChecked:false` in code ✅ | Counsel to confirm each city's licence wording before marketing these pages. |
| Toronto non-competitive contracts | ON; the CKAN licence field says "not specified" ✅ | Counsel check. |
| TxDOT bid tabulations, several US Socrata feeds | ON; no licence stated, or unconfirmed ✅ | Counsel check (US). |
| Chicago (permits with contractor names) | Not built | Licence is revocable (noted Oct 6). Counsel before building. |

## Paid sources ruled out

Bids&Tenders, MERX, Bonfire, Biddingo, Jaggaer Ontario Tenders, Alberta Purchasing Connection and the BC catalogue were all ruled out on Oct 6 for terms, robots rules or "access only" wording. None is used, and no spend is proposed.
