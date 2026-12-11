# Current state (snapshot: December 6, 2026)

Tags: ✅ checked on Dec 6 · 🟡 likely, from an earlier check or from code · ❓ not known.
Live numbers move daily; read `/admin/command-center` for today's.

## Business

| Fact | Tag | Source |
|---|---|---|
| 2 paying Trade Pro subscriptions, both monthly at CA$29 (CA$58 MRR) | ✅ | Stripe "PMRFP" account, read Dec 6 |
| Goal: CA$200 MRR by Dec 31, 2026 | ✅ | `GROWTH.md` |
| No new paid subscription since the move to the new server on Nov 27 | 🟡 | Stripe, Dec 3 and Dec 6 |
| About 282 Google search clicks in 28 days | 🟡 | Search Console, Dec 5 |

## Product

| Fact | Tag |
|---|---|
| 416 open Canadian tenders on the board (525 on Dec 1); Ontario thin | ✅ Dec 6 |
| Daily imports running; see `/admin/feed-health` | 🟡 |
| Free sign-up, company set-up, dashboard, tender preview, saving (fixed and deployed Dec 4 per Dev; one retest pending) | 🟡 |
| Live property-manager RFPs: the count read 0 on Dec 5 | 🟡 |
| Tender details gated on the server for non-Pro accounts | ✅ in code |
| Stripe Checkout opens at CA$249/year; Pro switching on after payment not proven on the new server | 🟡 |
| 14-day trial not available on the new server (old database only) | ✅ in code |
| Welcome and weekly digest emails are off; the alert box still promises a weekly email | ✅ in code; job state 🟡 |

## Measurement

| Fact | Tag |
|---|---|
| Page views, visitors, referrers, tender views and first landing pages are recorded live | 🟡 |
| Sign-up, confirmation and onboarding events were not recorded on the live server (fix deployed Dec 6, 12:17 PM, PR 279; first real sign-up not seen yet) | ✅ in code |
| GA4 sees about 1 in 5 visitors (cookie consent) | 🟡 |

## Open pull requests from this session

See `DEPLOYMENT_STATUS.md`.
