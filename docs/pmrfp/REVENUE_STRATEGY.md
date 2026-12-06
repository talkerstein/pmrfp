# Revenue strategy and money model

Written December 6, 2026. The short-term plan (goal: CA$200 MRR by Dec 31, 2026) is `GROWTH.md` at the
repo root. This file holds pricing and the longer model.

**Everything under "Projection" is arithmetic on assumptions, not revenue.** Actual revenue is only what
Stripe shows, and `/admin/command-center` reads it live.

## Prices today (do not change without the founder's approval)

| Plan | Canada | Source |
|---|---|---|
| Trade Pro, monthly | CA$29/month | `PRICING` in `src/lib/site.ts`, `src/lib/markets.ts` |
| Trade Pro, annual | CA$249/year (CA$20.75/month) | same |
| US | Placeholders only; no US plan is sold | `src/lib/markets.ts` |

The amount charged comes from the Stripe price IDs in the server environment, not from these constants.
Existing subscribers keep their prices.

## The pricing hypotheses in the Dec 6 brief

The brief proposed Professional at $25/month and Business at $79/month. Our view:

- **$25 vs $29:** our blended price is already close to $25. If half of new customers choose annual,
  the average is (29 + 20.75) / 2 = CA$24.88/month. Lowering the monthly price would not test anything
  useful while sign-ups, not price objections, are the constraint.
- **A $79 Business tier** makes sense only for something a single trade login cannot do: several users,
  several regions, or project intelligence for estimators. No customer has asked for it yet. Revisit at
  10 paying customers, by asking them.
- Any price change is a founder decision and must not touch existing subscribers.

## Projection: customers to MRR

Average revenue per customer assumed at CA$25/month (half annual, half monthly).

| Paying customers | MRR (Projection) | ARR (Projection) |
|---|---|---|
| 10 | CA$250 | CA$3,000 |
| 40 | CA$1,000 | CA$12,000 |
| 100 | CA$2,500 | CA$30,000 |
| 200 | CA$5,000 | CA$60,000 |
| 400 | CA$10,000 | CA$120,000 |
| 1,000 | CA$25,000 | CA$300,000 |

CA$10,000 MRR needs about 400 paying customers at today's prices, or about 345 if all pay monthly.

## Projection: what the funnel would have to do

Assumptions (not measured yet; replace them with real rates from the command center once the live
funnel events ship):
- Free sign-up to paid: 5% within 60 days (a common range for business freemium is 2 to 5%; we have no
  measured rate).
- Visitor to free sign-up: 2%.

| Goal | Free sign-ups needed | Visitors needed |
|---|---|---|
| 10 customers | 200 | 10,000 |
| 40 customers | 800 | 40,000 |
| 100 customers | 2,000 | 100,000 |
| 400 customers (CA$10K MRR) | 8,000 | 400,000 |

Today's organic search brings roughly 300 clicks a month. **Search alone cannot reach even 10 customers
quickly.** The near-term path has to be direct: emailing companies that just won public contracts (the
Dec 5 "who wins" push), property-manager referrals, associations, and hand-run quotes in one metro.
Search compounds in the background.

## What would change this model

- A measured free-to-paid rate (needs the live funnel events and about 60 days).
- A measured visitor-to-sign-up rate by landing page (first-party `landing_counts` plus sign-up attribution).
- A channel that brings trades in bulk (an association deal, a buyer who requires vendors to register).
- A higher-value product for firms (Business tier) validated by customer interviews.

## Costs (for margin)

Hosting fell from about US$230/month (Vercel plus Supabase) to about US$45 to 115/month after the move to
the VPS and Cloudflare (estimate, Nov 29). Stripe fees apply per payment. No paid acquisition today.
