# Project Authority 02: how a notice becomes a page

No new service, table or dependency was added. This is the existing path, with the new shared rules marked **new**.

```
official source
   |  importer (src/lib/tenders/*, one per source)
   v
sync (src/lib/tenders/sync.ts)     same notice = same source_url = same record
   |                               short or failed download: nothing is archived
   |-- feed_health                 last good read per source
   v
board snapshot (src/lib/data/board-snapshot.ts)   published rows, public columns only
   |
   |-- closing day rule     NEW  src/lib/data/closing-day.ts
   |-- which sources cover a place  NEW  src/lib/feeds/tender-feeds.ts
   |-- last read dates      NEW  src/lib/feeds/freshness.ts
   |-- may search list it?  NEW  src/lib/seo/place-pages.ts
   v
page  +  sitemap  +  /admin/search-pages    (the same answers in all three)
```

## The shared rules

**Open or closed.** A listing stays open until its closing date ends in its own province or state. Before, everything closed at midnight UTC: 7 pm in Toronto, 5 pm in Vancouver (winter). Node's own clock data decides the hour: B.C. and Alberta stopped changing clocks in 2026, so the server needs a Node version that knows it. A listing with no province goes by Toronto's day. Sources give a closing time, but only the date is stored, so pages tell bidders to check the time on the notice.

**Last read.** `publicFeedDates()` returns two columns: the feed and its last good run. Error text and counts stay on the admin page. When the dates can't be read, pages say nothing about freshness. They never guess.

**Covering sources.** `feedsCovering(country, province)` lists the sources PMRFP reads that can carry work in a place. Sources that are switched off are never named. Canada and the U.S. never mix.

**Publication.** Two separate questions:

| Question | Rule | Result when "no" |
|---|---|---|
| Does the page open? | 2 companies, or 3 tenders and past contracts (`src/lib/data/trade-city.ts`) | 404, as before |
| May search engines list it? | It has something no other page has (`src/lib/seo/place-pages.ts`) | Page opens, links work, `noindex`, not in the sitemap |

Reasons, as the admin report shows them:

| Code | Listed in search | Meaning |
|---|---|---|
| `own-tenders` | yes | 3 or more tenders and past contracts, and not just a copy of a smaller place's page |
| `own-companies` | yes | A list of companies no other page for that trade has |
| `same-tenders-as-smaller-place` | no | Repeats a place inside it and adds no company |
| `same-list-as-another-place` | no | Same companies as another city's page |
| `companies-too-thin` | no | Opened only by profiles that are themselves out of search |
| `province-companies-only` | no | Companies alone don't show a province-wide market |
| `too-little` | no | Region page with fewer than 2 companies and 3 listings |

The decision is worked out on each request, so a page comes back by itself when it gets its own content. The list of company profiles kept out of search is held for ten minutes, and the last good list stays in use when a read fails.

When several places show the same list, a place always wins over an area that contains it. Between places that don't contain each other, the one with the most companies stays, so that choice can move.

## Identity and duplicates

- Within a source: `source_url` is the identity. Two sources have known weak spots (see the backlog).
- Across sources: two pairs are matched today (UNC with NC eVP, OMWBE with WEBS). Anything else needs a read-only report first. Nothing is ever merged automatically.

## Access

Unchanged. The public snapshot holds no contact, address, budget, scope or notes. Full details need an entitlement checked on the server for each request. Private and sealed records are never read by any code added here.
