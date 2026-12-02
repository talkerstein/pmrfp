# Next steps toward "the best construction platform + news" (2026-11-29)

Ranked by what moves PMRFP soonest for the least risk. Each item says why.
Canada first; US items stay separate. ✅ verified · 🟡 likely · ❓ unknown.

1. **Turn the refreshes back on and watch them for a week.** Use `DEV-SWITCH-ON.md`. Without this, nothing below matters: the board has shown no new SC listings since Nov 24. 🟡 After a week, `/admin/feed-health` shows which feeds really deliver on the new server. Cost: about $0 extra.

2. **Switch the tender alert emails back on, as a separate yes.** `rfp-alerts` and `saved-rfp-alerts` turn fresh rows into a reason to come back. The Nov 24 value research found the gap is use, not features. Alerts are the cheapest path to use. They send email, so they wait for Rishon.

3. **"This week in construction": news built from our own data.** A weekly page and email made only from rows PMRFP already imports. Canada and the US get separate editions.
   - New tenders by province and trade.
   - Awards with the winner and price.
   - New major projects and permits over C$3M.
   - Closing dates that moved.
   It needs no new feed and carries no licence risk beyond what we already show. It is also the first real "news" product. Drafted by the system; publishing waits for Rishon's yes.

4. **Market numbers from Statistics Canada (Canada).** Monthly building permits by city, investment in building construction, and housing starts, through StatCan's free Web Data Service under the Open Government Licence. 🟡 Each release becomes a short "what changed" note per province, built from these tables:
   - building permits 34-10-0292
   - investment 34-10-0175
   - CMHC starts via 34-10-0154

   This is trustworthy, regular news that no Canadian bid board gives trades. ❓ The table numbers should be confirmed before building.

5. **Funding announcements → major projects (Canada).** The Government of Canada news API (canada.ca, OGL) and the Ontario and BC newsrooms announce infrastructure funding before tenders exist. 🟡 Each announcement gets matched to a `major_projects` row: an early-warning feed, which is the "construction intelligence" direction set in October.

6. **Get the big permission-based feeds (free, need a written yes).** All three are drafts for Rishon to send. The CanadaBuys, SaskTenders and PEI drafts were written Nov 30: `briefs/outreach/2026-11-30-tender-permission-queue.json`, with the ranking in `TENDER-SOURCES-2026-11-30.md`.
   - **CanadaBuys** is the largest Canadian source. Its robots.txt bars bots, so it runs from manual uploads today. A one-paragraph request to PSPC/CanadaBuys for written permission would allow `CANADABUYS_DIRECT_FETCH=1`.
   - **SaskTenders** never answered (asked Oct 9). Follow up once, or drop it. Its importer is built; a yes adds about 40 listings.
   - **The municipal queue:** 62 unsent municipal permission drafts (Oct 15) and 12 portal drafts (Oct 9) are ready.

7. **US awards that name the winner (US).** Washington L&I public works awards: about 1,217 in 60 days when measured Oct 6, the best new US award feed found. Next are Baton Rouge and Detroit. 🟡 Build them only after 1 to 3, so US work does not pull focus from Canada.

8. **Workers' comp clearance dates (Canada).** The only new build the Nov 24 value research asked for. This is trust data for PMs choosing a trade. Licence and source need checking per province. ❓

**Don't:** copy construction news publishers (Daily Commercial News, ConstructConnect and similar are copyrighted or paid). Don't import from bid platforms whose terms bar reuse (Bids&Tenders, MERX, Bonfire, Biddingo, Jaggaer, Alberta Purchasing Connection, BC catalogue). All of them were ruled out on Oct 6.
