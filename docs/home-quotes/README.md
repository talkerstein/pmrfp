# Homeowner quote check (test page)

A small test of the "PMRFP Home" idea: does a homeowner find a useful question in their own renovation quotes? Built Dec 15, 2026 on the pattern of the condo board pilot (`docs/condo-boards`).

## What it is

`/quote-check`, English only. Three ways in:

- **Compare my quotes**: two to six quotes for the same job.
- **Check one quote**: what one quote leaves unclear.
- **Help me describe my project**: a request to send to any contractor.

Two jobs for now: bathroom and interior painting. The homeowner types what each quote says. There is no upload, no account, no address, and nothing leaves the browser tab: the page makes no request with what is typed and stores nothing.

## Rules the math keeps (`src/lib/home-quotes/quote-math.ts`)

- The quoted price is never changed. "As quoted" and "with your figures" are separate numbers.
- Tax is never guessed. Prices are compared only when every quote states the same tax basis.
- An allowance is already inside the contractor's price and is never added again.
- A "with your figures" total appears only when every item the quotes disagree on is in the price or has a figure from the homeowner. It is labelled as depending on those figures.
- No quote is ranked while the quotes cover different work. The lowest is named only when every item matches, with a line that the lowest is not automatically the right choice.
- Each contractor's note is built from that contractor's own quote. It never carries another contractor's name, price or the gap.

The example on the page is made up and says so: $12,400 against $16,800 ($4,400 apart as quoted), then $15,800 against $16,800 ($1,000 apart) once glass and tile are priced. `test/unit/home-quotes.test.ts` holds both numbers.

## Switch

`PMRFP_HOME_QUOTES` (`src/lib/home-quotes/config.ts`). On by default since Dec 15, 2026 (the owner's call, made in code so no server change was needed).

To turn it off: set `PMRFP_HOME_QUOTES=off` in the server environment and restart, or change the default in `config.ts` and merge. Visitors then get a 404; admins can still open the page. There is no database change and nothing to roll back.

The page is marked noindex, is not in the sitemap and is not linked from any menu.

## Not built, on purpose

Uploads and reading PDFs, saved comparisons, accounts, reply links for contractors, inspection reports, realtor handoff, supplier pricing, matching to contractors, the ChatGPT connector, and event tracking (the live `site_events` table refuses new event names until its SQL is changed, and one refused row drops the whole batch).

## What would justify the next step

Ten real people finish a comparison with their own quotes and five of them send a question to a contractor. Until the page has tracking, that is counted by watching people use it.
