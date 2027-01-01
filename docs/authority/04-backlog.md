# Project Authority 04: backlog

What the audit found and this work did **not** fix, in the order I would do it.
Size: S = under a day, M = a few days. "Schema" means a database change somebody with server access must apply.

## Do before the weekly email is switched on

| # | Ticket | Size | Test that proves it |
|---|---|---|---|
| PA-01 | Keep the free weekly email's unsubscribe separate from the member match email. Keep the bounce and suppression checks | S | Unsubscribed from weekly, still gets matches; bounced gets nothing |
| PA-02 | One failed address must not stop the rest of a weekly run. Clear the "sent" mark only when the mail surely did not leave | S | Third of five sends throws, four are delivered, none twice |
| PA-03 | The weekly email leaves out federal tenders although the box appears on them | S | A federal tender shows for an Ontario subscriber, never for a U.S. one |
| PA-04 | Write a suppression when the mail server rejects an address in the daily and weekly jobs | S | Rejected address gets one attempt, then none |

## Next: same facts, fewer wrong turns

| # | Ticket | Size | Depends on |
|---|---|---|---|
| PA-05 | A failed board read shows as "0 open" or a 404 on province hubs, monthly reports and the sitemap. Show "unavailable" or throw | M | |
| PA-06 | U.S. federal and New York re-posts become new listings. Match on the solicitation number already stored | M | Measure how often first |
| PA-07 | Guelph/Eramosa: every bid shares one address, so a second bid replaces the first | S | Carry the existing row across |
| PA-08 | Hold archiving when a run would close more than half of a source's open tenders because they left the feed. Built here only for calls a feed marks as ended early | S | |
| PA-09 | Read-only report of likely duplicates across sources. Never merge automatically | M | |
| PA-10 | `/regions/ontario` and `/ontario` answer the same search. Pick one | S | Search Console first |
| PA-11 | Filtered views of `/suppliers`, `/contract-winners`, `/toronto-contracts`, `/talent` are indexable | S | |
| PA-12 | Record a completed payment as an event on the live billing path | S | Owner's yes: it touches the billing writer |
| PA-13 | Count clicks on the official notice | S | |
| PA-14 | One public methodology page built from the source registry | S | Owner's yes: new public page |
| PA-15 | Ontario tender activity report: notices by month, trades, median days to bid | M | Check enough closed Ontario tenders are kept |
| PA-24 | A job that names a region but no province goes by Toronto's day everywhere, so a western one closes up to three hours early. Carry the region's province on the shared listing and use it in the board, Bid Room, My bids, assistant, calendar link, phone list and "bids you missed" together | S | Count such open jobs first |
| PA-25 | "Closes in N days" on cards and similar jobs counts by Toronto's day, not the job's | S | |

## Needs a database change

| # | Ticket | Why it is worth it |
|---|---|---|
| PA-16 | Store the closing time and its time zone | Bidders ask "what time", and today the page can only say "check the notice" |
| PA-17 | Store why a tender left: cancelled, withdrawn, awarded, closed | Today they all read "closed" |

## Owner decisions

| # | Question | My recommendation |
|---|---|---|
| PA-18 | U.S. visitors have been shown the Canadian view since the server move, because the server sends their country under a different name. Turning it back on also shows U.S. prices in US dollars and can affect search | Turn it on in its own small change, by country only, with no special case for crawlers, after checking the effect on search |
| PA-19 | Do the Spanish trade × place pages stay in Google? Spanish directory and buyer pages were taken out on Dec 10 | Take them out too, after looking at Search Console |
| PA-20 | Licences marked "not confirmed" in the source registry | A person reads each city's page once. Switch off any that say no |
| PA-21 | Wording of the Trade Pro match email in `home.ts`, `homeV3.ts`, `partners.ts`, `seo.ts` and `board.ts` | Use one line everywhere: "a morning email when new tenders match your trade and region". Then match on the day PMRFP first saw a tender, with a cap on the first run |
| PA-22 | What should happen to a reply to a private job around its closing date? | One clear rule everywhere, with a message that tells the contractor why |
| PA-23 | New French and Spanish lines have not been read by a native speaker | One Quebec reader, one pass |

## Not planned

| Idea from the brief | Why not now |
|---|---|
| 250 new pages | 452 English trade × place pages exist. More of them is the problem, not the fix |
| Ratings or reputation scores | The brief itself rules them out |
| Saved searches with keywords | Needs a database change, and nobody has asked. Alerts already match on trade and place |
| A public data explorer | `/rfps` already filters by trade, region, closing window, source and value |
| Bid portals whose terms bar reuse | Closed decision |
