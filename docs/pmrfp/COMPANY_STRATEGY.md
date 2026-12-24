# Company strategy

Written December 6, 2026. Stable unless a decision in `DECISION_LOG.md` changes it.

## What PMRFP is

A Canadian (and separately, US) board of open commercial work, with a directory of the trades and suppliers
who do it. Public tenders are imported daily from official sources; property managers can post private
requests; every company gets a free public profile.

Canada and the US are separate markets. Pages, counts, emails and prices never mix them by default.

## Who pays, and for what

| Audience | What they get free | What they pay for | Status |
|---|---|---|---|
| Trades (contractors) | Profile, board preview, saved tenders, alert box | Trade Pro: full tender details, documents, buyer contact, alerts (CA$29/month or CA$249/year) | Selling. 2 paying accounts as of the last Stripe check (see `/admin/command-center` for today) |
| Suppliers | Profile, Toronto supplier pages | Same Trade Pro plan | Selling, untested at volume |
| Property managers | Posting RFPs, PM tools, vendor search | Nothing yet | Supply side: free on purpose |
| General contractors | Who-wins pages, project intelligence preview | Project intelligence Ask (inside Pro) | Built, parked until a Pro user uses it |
| Advertisers (suppliers, partners) | Nothing | Exclusive trade by province ads | Parked: reach too small (best spot about 55 views/month, Dec 2) |

## The one test

Every task must plausibly lead to a sign-up, a payment or a reply **this month**. Work that cannot pass
the test waits, however good it is. This is why the full autonomous agent system and the supplier ad
platform are parked (see `DECISION_LOG.md`).

## What the evidence says (December 2026)

1. **The gap is use, not features.** The site already has more features than its users touch. Research on
   Nov 24 concluded: ship what is built, measure it, and hand-run quotes in one Canadian metro.
2. **Supply was the first bottleneck and is now acceptable.** The board went from 53 open Canadian tenders
   (Nov 30) to 525 (Dec 1) after import fixes; it read 416 on Dec 6. Ontario stays thin.
3. **Measurement was blind on the live server.** Until the live-funnel-events fix ships, nobody can see
   where sign-ups drop off. Fixing that comes before any optimisation.
4. **Search traffic is small.** About 282 Google clicks in 28 days (Search Console, Dec 5). A/B tests
   cannot reach a verdict at this volume (see `EXPERIMENT_REGISTRY.md`).

## Positioning

- For trades: "Every open commercial job in your trade and region, in one place, with the history of who
  won similar work." Honest comparison pages at `/vs/*` (claims re-checked Dec 6).
- For property managers: "Post a job once, get quotes from vetted local trades, free."
- Risk to watch: marketing copy promises private property-manager RFPs, and the live count read 0 on
  Dec 5. Say "property managers can post for free", not that there are RFPs waiting, until there are.

## What we will not do yet

- Change live prices (needs the founder's approval and evidence we do not have).
- Pay rewards for referrals (no referral program exists; rewards stay off until approved).
- Spend on ads (needs approval; the paid funnel is not yet proven end to end on the new server).
- Run the autonomous agent system (parked to the Dec 22 test).
- Sell supplier ads (parked until a single trade by province spot reaches about 2,000 views in 28 days).
