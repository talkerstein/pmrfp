# Experiment registry

Written December 6, 2026. No experiment is running. Nothing here is switched on without the founder's
approval.

## Rules

1. One primary metric per experiment, chosen before it starts.
2. Decide the sample size before starting. Do not stop early because a result "looks good".
3. **No winner is declared on a sample that is too small.** Below the planned sample, the result is
   "not enough data", whatever the percentages say.
4. Run at least one full week (and ideally two) so weekday and weekend traffic are both in it.
5. Never test prices on existing subscribers. Price tests need the founder's approval.
6. No fake urgency, fake scarcity, invented counts or fake testimonials in any variant.
7. Every variant records the same events (see `ANALYTICS_DICTIONARY.md`).
8. Log every start, stop and result in this file.

## Why A/B tests cannot work yet

To see a sign-up rate rise from 2% to 4% (a doubling) with 80% power at the usual 5% significance level,
each variant needs about 1,140 visitors:

n per variant = (1.96 + 0.84)^2 x (0.02 x 0.98 + 0.04 x 0.96) / (0.04 - 0.02)^2 = about 1,140

That is about 2,300 visitors to the tested pages. Organic search brings roughly 300 clicks a month in
total (Search Console, Dec 5), so a single test would take more than six months. Smaller lifts need far
more traffic.

**What we do instead, until traffic grows:** ship a change to everyone, compare the four weeks before
with the four weeks after, and say plainly that a before/after read can be fooled by seasonality and by
other changes. Pair it with direct evidence: session recordings (Clarity), replies, and calls.

## Backlog (not started)

| ID | Change | Primary metric | Read method | Needs approval? | Status |
|---|---|---|---|---|---|
| E1 | Dashboard shows true matched tenders with reasons, plus an upgrade card for free trades (branch `claude/honest-matches`) | Free trades who click upgrade within 7 days of sign-up | Before/after once the funnel events are live | Merge only | Built, not live |
| E2 | First month free after company set-up (PR 256, off by default) | Checkout started to checkout completed | Before/after | Yes: it changes what a customer is offered | Built, off |
| E3 | Free bid-alert box on Toronto supplier and trade by city pages (PR 276) | Alert sign-ups per 1,000 page views | Before/after | No (already live) | Live Dec 6; read about Dec 13 |
| E4 | Annual plan shown first on /pricing | Share of checkouts that are annual | Before/after | Yes (it changes what is promoted) | Idea |
| E5 | Emailing contract winners (Dec 5 push) | Replies and sign-ups from those emails | Count | Already sent | Read Mon Dec 8 |

## Approval list (from the Dec 6 brief)

Any experiment that changes prices, sends email, spends money, changes legal text or affects paying
customers needs the founder's explicit yes before it starts.
