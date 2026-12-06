# Supplier advertising (built 2 December 2026)

**Update (6 December 2026): revived as self-serve** on Rishon's ask ("someone can make an
account and basically advertise, as they please"). Brought up to date with master, price set
to CAD 199 per trade and province, /advertise links to it for Canadian visitors. Still off in
production until Dev applies the tables and sets `PMRFP_ADS_SELF_SERVE` (see the launch
checklist below). The reach numbers below still apply.

**Status (2 December 2026): parked.** The board and a Codex red team held this until
real numbers showed who sees these pages, by trade and province. Those numbers came
back the same day (below) and are too small to sell: the busiest trade and province
gets roughly 55 page views a month, so CAD 199 a month would cost a supplier about
CAD 3.60 per view. No supplier is being asked. The code stays as a draft, switched off.

**Reopen when** PMRFP's own counter shows one trade and province above about 2,000
page views in 28 days (CAD 199 is then about 10 cents a view). That threshold is a
rule of thumb, not a market rate.

### Reach check (2 December 2026)

Where an ad would show: a trade's page for a city or province (`/trades/<trade>/<place>`)
and a single tender page (`/rfps/<tender>`). Canada only. Source: Google Analytics,
4 Nov to 1 Dec 2026, which counts only visitors who accept the cookie banner.

| Trade × province | Views in 28 days (GA) | Made up of |
| --- | ---: | --- |
| Cleaning / janitorial × Quebec | 11 | 7 trade-page views, 4 tender-page views |
| General contracting × Quebec | 3 to 5 | 2 trade-page views, up to 3 tenders (my reading of the titles) |
| Landscaping × Ontario | 5 | trade pages only |
| HVAC × Ontario | 4 | trade pages only |
| General contracting × Ontario | 3 | one tender |
| Paving × Ontario | 3 | one tender |
| Demolition × Quebec | 3 | one visitor |
| Flooring × Quebec | 3 | 1 trade-page view, 2 tender-page views |
| Every other trade × province | 2 or fewer | |

The tender list page (`/rfps`, `/fr/rfps`) had 39 views, but its filters are not in the
address, so they cannot be split by trade or province.

**How big the real number is.** Google Analytics saw 386 page views on the whole site in
those 28 days. PMRFP's own counter, which needs no cookie, saw 517 page views in the
single week of 16 to 23 November (Canada 228, United States 289). So Google Analytics
sees roughly one visitor in five, and the table above should be multiplied by about 5:
the best spot is about 55 views a month. That multiplier compares different weeks, so
it is rough. Microsoft Clarity sits behind the same cookie banner, so it would show the
same one in five.

**Exact numbers** need one read-only query on the live database, which only Dev can run:

```sql
SELECT path, sum(views) AS views
FROM site_page_views
WHERE country = 'CA' AND day >= date('now', '-28 day')
  AND (path LIKE '%/trades/%' OR path LIKE '%/rfps/%')
GROUP BY path ORDER BY views DESC;
```

**Also found:** the Monday numbers email to info@ last arrived on 23 November. Nothing
came on 30 November, after the move off Vercel; it probably needs a timer on the new
server.

## In plain English

**What it is.** A supplier (an electrical wholesaler, a plumbing supply house) buys the
only ad spot for one trade in one province or state, for example "electrical in
Ontario". Their ad then shows on public PMRFP pages about that trade in that area: an
opportunity's page, the opportunity list, and the trade-and-city pages. A contractor
reading the job can press **Request project pricing**, fill a short form, and the
supplier gets the request. The supplier sees what they got: how often the ad was
shown, actually seen, clicked, and how many pricing requests came in.

**What PMRFP controls.** Who may buy which spot, that only one supplier owns a spot at
a time, approving every ad before it runs, taking payment, choosing which page gets
which ad, counting honestly, and stopping anything at once.

**What is on and what is off.**

- Everything is **off in production** until you decide to launch. The code ships with
  the delivery switch off, and the database tables are a draft for Dev that is **not
  applied**.
- On a local or staging computer it runs end to end with made-up suppliers and a
  pretend payment. No card is charged, no email goes out, no real supplier is
  contacted.

**What was tested.** The full path was run in a browser on a phone-sized and a
desktop screen: supplier writes the ad, PMRFP approves it, supplier reserves the spot, pays
(test), the ad appears on a page, it is seen and clicked, a contractor sends a pricing
request, the supplier marks it "quoted" and reports a sale, and the report and CSV
show all of it. 98 automated tests cover the 12 hard cases (two buyers grabbing the
same spot, a payment arriving late, bots, replayed clicks, one supplier peeking at
another's data, and so on) plus pictures and link tags. All pass.

**Pictures and links (design pass, 2 December 2026).** The supplier now builds the ad
in one screen and watches it take shape in each place it can appear, on a desktop or
phone width.

- **One picture, every shape.** They upload one picture (JPEG, PNG, WebP or AVIF, up
  to 8 MB) and a logo if they have one. PMRFP cuts it to each ad shape for them: wide
  1.91:1 for the opportunity and trade pages, square for search results, and tall 4:5
  for a future side rail. They drag a dot onto what matters (a product, a face) and
  every shape keeps it in frame, or pick **Show whole picture** to fit it without
  cropping. PMRFP re-saves every upload itself: no SVG, no animated GIF, no camera
  location or other hidden data left in the file.
- **Their own tracking.** They can add up to 10 tags to their link, for example an
  affiliate or partner id (`aff=48213`) or a sub-id, and can fill in public facts
  when someone clicks: `{region}`, `{trade}`, `{placement}`, `{campaign}`, `{lang}`
  and `{click_id}` (a random id per ad view, so they can match sales to PMRFP's
  report). By default PMRFP also adds its own `utm_` tags; they can switch to **Only
  my own tags** to set those themselves. The screen shows the exact link a visitor
  lands on.
- **Still not allowed:** a link to anyone else's site (an affiliate network's
  redirect link, for example), a tag that is itself a web address, or a tag name used
  for redirects. That keeps PMRFP from becoming an open redirect.
- PMRFP's reviewer sees the same previews, the picture's crop and the final link
  before approving.

**What it promises contractors.** Ads are chosen from the page they are on, never from
their account, history or cookies. No advertiser scripts, no tracking pixels, no new
cookies. A supplier only gets a contractor's details when the contractor ticks the box
to share them, and marketing email only if they tick a second, separate box.

**What you decide before launch** (only the price is picked so far):

1. **Price.** The board (2 December) picked one price story: the public CAD 199 a month
   per trade and province, web only, with a first month free offered by hand. The
   CAD 149 pilot and CAD 299 monthly built into the code are test defaults and would
   be changed to match before any launch.
2. **Sales tax.** Not calculated. GST/HST/QST needs a decision (Stripe Tax or another
   way) before taking real money.
3. **Old sponsors.** The current sponsor cards keep running. Where an old sponsor owns
   a spot, the new system will not sell it. Decide whether to move them over.
4. **Turning it on:** Dev applies the tables, sets the settings, adds two timers and a
   second Stripe webhook; then you say go.
5. **Wording** in the privacy policy and advertiser terms (needs a legal read).

**How to switch it off fast.** Remove one setting (`PMRFP_ADS_ENABLED`) and every page
goes back to what it showed before, at once. Smaller switches: turn off one placement,
or press **Stop now** on one campaign, both in `/admin/ads`.

## Screenshots (local test run, 2 December 2026)

| | |
| --- | --- |
| Supplier's ad editor: picture uploaded, dot moved onto the red circle, each shape shown, live preview | ![](screenshots/desktop-ad-editor.jpg) |
| PMRFP's review screen: previews, checks, crop and the final link | ![](screenshots/desktop-admin-review.jpg) |
| The approved ad served on an opportunity page, desktop | ![](screenshots/desktop-ad-on-page.jpg) |
| The same ad on a phone (wide crop on top) | ![](screenshots/mobile-ad-on-page.jpg) |
| Supplier's report, desktop | ![](screenshots/desktop-report.jpg) |
| Supplier's report, phone | ![](screenshots/mobile-report.jpg) |

The picture in the first four is a made-up test image.

The pages around the ad in the first two pictures are the local **sandbox**
(`/ads/sandbox`), because the demo data has no open listings. The ad itself is served,
counted and clicked exactly as on a real page.

---

## Appendix: technical detail

Current-state map (what existed before this build): [`current-state.md`](current-state.md).

### Architecture in one paragraph

A public page renders `<AdSlot placement context>`. The context adapter
(`lib/ads/context.ts`) turns **public** page fields into trade, country,
province/state, city and deadline. `serveAd` (`lib/ads/serve.ts`) loads the delivery
snapshot and runs the pure matcher (`lib/ads/decision.ts`). The matcher's result is
logged in `ad_decisions` with reason codes and versions and returned as a signed,
expiring token (`lib/ads/token.ts`). The browser shows the card and reports
rendered/measurable/viewable signals (`components/ads/ad-observer.tsx`,
`lib/ads/viewability.ts`) to `/api/ads/events`. Clicks go through `/ads/go/<token>`,
which redirects to the inquiry form or to the supplier's approved domain with PMRFP's
`utm_` tags or the supplier's own tags (`trackedUrl` in `lib/ads/destination.ts`).
Uploaded pictures are normalized to WebP (`lib/ads/media.ts`) and cut to each aspect
ratio on request at `/ads/media/<version>/<ratio>.webp`.
Inquiries are stored first and then sent from an outbox (`lib/ads/inquiries.ts`).
Billing runs on its own webhook (`/api/ads/billing/webhook`, `lib/ads/billing.ts`).
If anything fails or loading the delivery data takes over 1.5 seconds, the slot shows
its old content (the legacy
sponsor card or nothing).

### Files

| What | Where |
| --- | --- |
| Settings, switches | `src/lib/ads/config.ts` |
| Placement registry (3 P0 on, P1/P2 registered but off) | `src/lib/ads/placements.ts` |
| Public context adapter (no private data) | `src/lib/ads/context.ts` |
| Matcher (pure) | `src/lib/ads/decision.ts`, `inventory.ts`, `geo.ts`, `taxonomy.ts` |
| Serving + decision log | `src/lib/ads/serve.ts`, `store.ts`, `token.ts` |
| Measurement | `src/lib/ads/viewability.ts`, `events.ts`, `src/components/ads/*`, `src/app/api/ads/events/route.ts` |
| Click redirect | `src/app/ads/go/[token]/route.ts`, `src/lib/ads/destination.ts` |
| Inquiry form + outbox | `src/app/[lang]/(marketing)/ads/request/[token]/*`, `src/lib/ads/inquiries.ts`, `sendSupplierInquiryAlert` in `src/lib/email/send.ts` |
| Supplier self-service | `src/app/[lang]/(marketing)/advertiser/*`, `src/lib/ads/advertiser.ts`, `auth.ts`, `preview.ts` |
| Ad editor with live preview (client) | `src/app/[lang]/(marketing)/advertiser/composer.tsx`, `src/components/ads/placement-frame.tsx`, `src/components/ads/ad-card.tsx` |
| Pictures: upload, storage, crops | `src/app/api/ads/assets/route.ts` (upload), `.../assets/[id]/route.ts` (owner's original), `src/app/ads/media/[version]/[file]/route.ts` (crops), `src/lib/ads/assets.ts`, `asset-store.ts`, `media.ts`, `creative-shape.ts` |
| Link tags and macros | `src/lib/ads/destination.ts` (`checkLinkTags`, `trackedUrl`) |
| Admin | `src/app/[lang]/admin/ads/*`, `src/lib/ads/admin.ts` |
| States and payment | `src/lib/ads/lifecycle.ts`, `checkout.ts`, `billing.ts`, `stripe-events.ts`, `src/app/api/ads/billing/webhook/route.ts` |
| Reports + CSV | `src/lib/ads/metrics.ts`, `report.ts`, `src/app/api/ads/reports/[campaign]/route.ts` |
| Jobs | `src/app/api/cron/ads-maintenance/route.ts` (every 15 min), `.../retention/route.ts` (daily), `src/lib/ads/retention.ts`; entries in `vercel.json` |
| Local database | `src/lib/ads/db.ts`, `sqlite-binding.ts`, `seed.ts`, `scripts/ads/seed-local.mjs` |
| Sandbox page (404 in production) | `src/app/[lang]/(marketing)/ads/sandbox/page.tsx` |
| Placements wired in | `src/app/[lang]/(v3)/rfps/[slug]/page.tsx`, `src/app/[lang]/(v3)/rfps/page.tsx`, `src/app/[lang]/(marketing)/trades/[category]/[city]/page.tsx` |
| Main billing writer change | `src/lib/stripe/d1-rehearsal.ts` acknowledges ad events without applying them |
| Strings (en/fr/es) | `src/i18n/messages/supplierAds.ts` |
| Tests | `test/unit/ads-matching.test.ts` (56), `test/d1-api/ads-flow.test.ts` (29), `test/unit/ads-creative.test.ts` (13) |

### Database (draft, not applied)

`deploy/vps/supplier-ads.sql`: 21 new `ad_*` tables, additive only, no change to any
existing table. Dev applies it by hand to the production app D1 database when launch is
approved. Until then every read fails closed (no ad, no error). Rollback is in the
file's header (drop the `ad_*` tables; export billing rows first if live money was
taken). The same file builds the local node:sqlite database, so tests run the real SQL.

Tables: advertisers, advertiser members (viewer / editor / billing / admin), branches,
product mappings, placement flags, campaigns, uploaded pictures (`ad_creative_assets`,
the ownership record; the file itself is in object storage), creative versions (with
picture, focal point, fit, tracking mode and link tags, all immutable), reviews, reservations
(the exclusive hold, with a partial unique index so only one live owner per key),
billing periods, webhook events, decisions, events, delivery health, daily metrics,
inquiries, inquiry history, sales reports, outbox, audit log.

### Separate states

A campaign has four states that move on their own: **review** (draft → submitted →
approved/rejected; any edit is a new version, the approved one keeps running),
**inventory** (none → held 35 min → reserved → released), **payment** (none → open →
paid / failed / refunded / disputed; grace after a failed renewal), and **delivery**
(paused by the supplier, stopped by an admin, or running). An ad serves only when all
four allow it.

### Matching

Hard filters first, never scored away: placement on, page not blocked, trade present,
same country, campaign approved, paid through today, reserved, not stopped, language
fits, branch covers the area. Then the provincial owner of the key; national only when
nobody holds a provincial entitlement for that trade and province. Then a score:
trade 0.30, need 0.25, geography 0.20, timing 0.15, supplier verification 0.10.
Unknown parts are left out and the rest renormalized. Serves at 65 or above
(`PMRFP_ADS_MIN_SCORE`). Every decision stores the score, the evidence label, the
reason codes, `ALGORITHM_VERSION` and `TAXONOMY_VERSION`.

### Settings (names only, no values)

| Name | What it does | Default |
| --- | --- | --- |
| `PMRFP_ADS_ENABLED` | Public delivery switch | off |
| `PMRFP_ADS_SIGNING_SECRET` | Signs decision tokens (32+ characters). Production will not deliver without it | none (a fixed local-only secret off production) |
| `PMRFP_ADS_ENVIRONMENT` | `live` only after a launch decision; anything else is `test` | test |
| `PMRFP_ADS_SELF_SERVE` | Supplier pages in production | off in production, on locally |
| `PMRFP_ADS_MIN_SCORE` | Match threshold 0 to 100 | 65 |
| `PMRFP_ADS_PAYMENT_ADAPTER` | `test_adapter` forces the simulated payment (refused in production) | Stripe test mode when the key is `sk_test_`, else the simulator locally |
| `PMRFP_ADS_PILOT_AMOUNT_MINOR`, `PMRFP_ADS_MONTHLY_AMOUNT_MINOR` | Test-mode price overrides in cents | 19900, 19900 (CAD) |
| `PMRFP_ADS_STRIPE_PRICE_PILOT`, `PMRFP_ADS_STRIPE_PRICE_MONTHLY` | Live Stripe Price IDs. Live checkout refuses to run without them | none |
| `PMRFP_ADS_STRIPE_WEBHOOK_SECRET` | Signing secret of the separate ads webhook endpoint | none (endpoint answers 503) |
| `PMRFP_ADS_INQUIRY_DELIVERY` | `email` sends pricing requests to suppliers, live only | test_log (records, sends nothing) |
| `PMRFP_ADS_LOCAL_DB` | Local node:sqlite file | `.data/ads-local.sqlite` |
| `PMRFP_ADS_SEED_SYNTHETIC` | `1` seeds two made-up suppliers into the local database | off |
| `PMRFP_ADS_ASSET_STORE` | `local` or `r2`: where uploaded pictures are kept | `r2` in production, `local` elsewhere |
| `PMRFP_ADS_ASSET_DIR` | Folder for `local` pictures | `.data/ad-assets` |
| `PMRFP_PRIVATE_R2_GATEWAY_KEY` | Existing key of the private file gateway; pictures use the `/v1/ad-assets/<id>` namespace | existing |
| `STRIPE_SECRET_KEY` | Existing key; ads use it only for checkout and webhooks | existing |
| `CRON_SECRET` | Existing; protects the two job routes | existing |

### Run it locally

Demo mode (no Supabase settings) gives a synthetic signed-in user. Start the dev server
with these settings, with every real backend, payment and mail setting blank:

```
PMRFP_ADS_ENABLED=1
PMRFP_ADS_PAYMENT_ADAPTER=test_adapter
PMRFP_ADS_SEED_SYNTHETIC=1
PMRFP_ADS_LOCAL_DB=<repo>/.data/ads-e2e.sqlite
```

Then: `/admin/ads` → approve "Ontario electrical pilot" → `/advertiser` → reserve and
pay (test) → `/ads/sandbox` (switch placement with the chips) → **Request project
pricing** → `/advertiser/inquiries` → campaign page for the report and CSV. Delete the
`.data/` file to start over. `node scripts/ads/seed-local.mjs [--reset]` seeds without a
server (refuses to run in production).

Seed data is made up: "Example Electrical Supply" (Ontario, `example.com`) and "Sample
Plumbing Wholesale" (BC, `example.org`), with `.test` email addresses.

### Measurement: what each number means

| Metric | Counted when | Notes |
| --- | --- | --- |
| Eligible | A page asked for an ad in a turned-on placement | Delivery health only |
| Served | The matcher chose a campaign and signed a token | One per page view |
| Rendered | The card mounted in the browser | Once per decision |
| Measurable | The browser gave a visibility reading | |
| Viewable | 50% or more of the card on screen for 1 continuous second with the tab visible | A hidden tab pauses and resets the clock |
| Valid click | A click on either button, first per decision, not a bot, prefetch, preview, expired token, or faster than 300 ms after serving | Quick clicks count without a view; no view is invented |
| Filtered | Any event recorded but not counted, with its reason | Shown to the supplier as one number |
| Pricing request | Form sent with the sharing box ticked, within 7 days of the click | |
| Qualified or better | The supplier marked it qualified, quoted or won | |
| Supplier-reported sale | Entered by the supplier | Never verified by PMRFP; "Not reported" when empty, never $0 |
| Measurable rate | measurable / rendered | |
| Viewable rate | viewable / measurable | |
| Click rate | valid clicks / rendered | |
| Requests per click | pricing requests / valid clicks | |

Any rate with no denominator shows "—", never 0% or 100%. Breakdown rows under 10
served are hidden ("Fewer than 10 served"). The 30-day forecast needs 14 days of
delivery, otherwise "Insufficient history". Campaign previews are never counted.
Anything from a test environment is marked TEST and never mixed with live numbers.
Each (decision, kind) counts once, so remounts and replays cannot inflate.

### Who can see what

| Who | Can |
| --- | --- |
| Public visitor | See ads; send a pricing request. Nothing about them is used to pick the ad |
| Supplier member, viewer | Their own campaigns, reports, CSV, inquiries |
| Supplier member, editor | Plus write ads, pause delivery, update inquiry status, report sales |
| Supplier member, billing | Plus reserve and pay |
| Supplier member, admin | All of the above (the account creator) |
| PMRFP admin | Review queue, placements on/off, emergency stop, slots, delivery health, payment exceptions, failed notifications, audit log |

The supplier account is always taken from the signed-in user's membership row, never
from an id in a form, URL or cookie. Every query filters by it.

Pictures: the uploaded original (`/api/ads/assets/<id>`) is only for members of the
supplier that uploaded it (any other account gets 404). A version can only use pictures
its own supplier uploaded. The crops (`/ads/media/...`) are public only for the
approved version while it is delivering; before that only the supplier's members and
PMRFP admins can load them, and they are never cached publicly. Uploads must come from
a PMRFP page (same-origin check) and need the editor role.

### Payments

Test mode builds the amount on the server. Reserving starts a 35-minute hold; checkout
lasts 30. On payment the server re-checks the hold. A payment that arrives after the
hold expired and someone else took the spot becomes a **payment exception** for an
admin (refund or move), never a second owner. Webhooks are signature-checked,
deduplicated by event id, and ignore stale updates. A failed renewal keeps the spot for
7 days (no delivery after the paid-through date) and then releases it. Cancel means at
period end; pause never cancels. The main billing writer acknowledges ad events without
applying them, so it no longer throws on them. Stripe library: `stripe@22.2.0`, using
its pinned API version.

### Jobs and retention

- Every 15 minutes (`/api/cron/ads-maintenance`): release expired holds, retry pending
  pricing-request notifications (backoff, dead after 6 tries, shown in admin).
- Daily 09:25 UTC (`/api/cron/ads-maintenance/retention`): roll up yesterday into
  daily totals; delete raw events, decisions, delivery-health rows and webhook bodies
  after 400 days; delete sent outbox rows after 90 days; blank contractor contact
  details on pricing requests after 24 months.
- Both need Dev to install VPS timers (`deploy/vps/render-cron-units.mjs` reads
  `vercel.json`).

### Test results (2 December 2026)

```
npx vitest run test/d1-api/ads-flow.test.ts test/unit/ads-matching.test.ts test/unit/ads-creative.test.ts
  → 3 files, 98 tests passed (design pass, 2 December 2026)
npx tsc --noEmit -p .            → no errors
npx eslint <all ads files>       → no errors
node scripts/check-db-grants.mjs → OK
npx vitest run test/unit test/d1-api test/d1   (first build, before the design pass)
  → 3013 passed, 12 failed, 2 skipped
```

The design pass was also run end to end in a browser at 1440 px and phone width:
upload a test picture and logo, move the focal point, add `aff=pmrfp-{region}-{trade}`
and `utm_source=partner` with **Only my own tags**, save, submit, approve, test
payment, see the ad on the sandbox page, and follow its click. The click landed on
`https://example.com/contractors?aff=pmrfp-ON-electrical&utm_source=partner`, and the
wide crop was served publicly (200, WebP) only after approval and payment.

The 12 failures are all in four Supabase capture-script tests
(`test/d1-api/capture-extension`, `capture-renewal`, `capture-renewal-20261118`,
`incremental-capture`), failing with "Reviewed capture functions changed" and similar.
This branch changes none of the files they test, and the same 12 fail with the same
errors on `master` at 765decf (checked 2 December 2026).

The 12 scenarios and where they are tested:

| # | Scenario | Tests |
| --- | --- | --- |
| 1 | Two buyers at once and a late payment never make two owners | ads-flow "scenario 1" |
| 2 | Unapproved, unpaid, out-of-area and wrong-country never serve | ads-matching "scenario 2" |
| 3 | A provincial owner blocks the national fallback | ads-matching "scenario 3" |
| 4 | No profile data; private bid data never read (import-graph check) | ads-matching "scenario 4" |
| 5 | Below the fold and hidden tabs are not views; replays don't inflate | ads-matching "scenario 5", ads-flow events |
| 6 | Quick valid clicks need no invented view | ads-flow "quick click" |
| 7 | Duplicate, out-of-order, failed, cancelled webhooks keep paid service right | ads-flow "scenario 7" (including a real signed webhook) |
| 8 | One supplier cannot see another's reports, requests, billing or CSV | ads-flow "scenario 8" |
| 9 | Redirects resist tampering; destination checks have no SSRF | ads-matching "scenario 9", ads-flow redirects |
| 10 | Double submits and retries are idempotent; failed notifications recover | ads-flow "scenario 10" |
| 11 | Empty, zero, hidden metrics and missing revenue shown honestly | ads-matching "scenario 11", ads-flow "scenario 11" |
| 12 | Pages still work when the ad service is off, broken or slow | ads-flow "scenario 12" |

### Known limits

- Sales tax is not calculated.
- A refund on a subscription's first invoice may not match its billing period
  automatically (it then shows as a payment exception).
- During the 7-day grace after a failed renewal the spot stays reserved but the ad
  does not run.
- P1 and P2 placements are registered and off; each needs its own validation.
- Legacy sponsors block new sales on their keys until they are moved or end.
- Demo data has no open listings, so locally the real opportunity, list and trade
  pages show no ad; the sandbox stands in for them.
- No frequency cap across pages (it would need a cookie, which this design rules out).
- The VPS write path for the ads tables and the second Stripe webhook route through
  nginx need Dev to confirm.
- Pictures in production need Dev to add the `/v1/ad-assets/<id>` namespace to the
  private file gateway. Until then uploads there answer "not available" and nothing is
  stored; ads without a picture still work.
- No video, no animated pictures, no SVG. Crops are made on request and cached by the
  browser for an hour; there is no CDN image cache yet.
- Link tags only add to a link on the supplier's own approved domain. An affiliate
  network's tracking link (a different domain that redirects) is refused on purpose.

### Launch checklist (for when you say go)

1. Dev applies `deploy/vps/supplier-ads.sql` to the production app D1 database.
2. Dev installs the two timers and adds the `/v1/ad-assets/<id>` namespace to the
   private file gateway (for uploaded pictures).
3. Set `PMRFP_ADS_SIGNING_SECRET` and `PMRFP_ADS_STRIPE_WEBHOOK_SECRET`; add the
   `/api/ads/billing/webhook` endpoint in Stripe (test mode first).
4. Merge with `PMRFP_ADS_ENABLED` still unset; check `/admin/ads` loads.
5. Run one Stripe **test-mode** purchase on staging.
6. Only then decide `PMRFP_ADS_ENVIRONMENT=live`, the live Price IDs, tax, and
   `PMRFP_ADS_ENABLED=1`.

### Rollback

- Fastest: unset `PMRFP_ADS_ENABLED`. All slots fall back immediately.
- One placement: **Turn off** in `/admin/ads`. One campaign: **Stop now**.
- Code: revert the PR. Tables are additive; drop them as the SQL header says.
