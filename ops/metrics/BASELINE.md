# Baseline

Date: 2026-12-01. No number here is estimated. "Unknown" means it has not been read from the live site yet.

The live admin pages could not be read during this pass (the browser did not load them), so nothing below was re-read today. The "last recorded" figures come from earlier dated notes and may be stale.

| Metric | Baseline | Last recorded (not re-read) | Where to read it |
|---|---|---|---|
| Weekly active businesses | Unknown | none | No query exists. Needs the event list in section 0 of the blueprint mapped to `rfp_interests`, `saved_rfps`, `rfp_posts`, `case_studies`, `vendor_reviews`. |
| Registration conversion | Unknown | none | `/admin/signups`, `signup_attribution`, `landing_counts` |
| Essential setup in 7 days | Unknown | none | `onboarding_steps`, `/admin/lifecycle` |
| First value in 7 days | Unknown | none | No query exists |
| Sign-up quality | Unknown | 31 sign-ups: 7 junk, 7 unfinished, 17 real or unclear (Nov 2) | `/admin/signups` |
| Activated buyers | Unknown | 1 real property manager (Nov 3) | `rfp_posts` by property manager organizations |
| Private RFPs published | Unknown | none | `rfp_posts` where the poster is a member, status published |
| Qualified response rate | Unknown | none | `rfp_interests` per eligible RFP |
| Open tenders on the board | Unknown | 525 open Canadian tenders (Dec 1, 8 AM) | `/admin/feed-health` |
| Source freshness | Unknown | none | `/admin/feed-health` |
| Classification quality | Unknown | none | Needs a hand-labelled sample. None exists. |
| Claimed listing rate | Unknown | none | `organizations.profile_status`; no directory claim flow exists |
| Referral activation | Cannot be measured | none | No referrals table |
| Network action rate | Cannot be measured | none | No social layer beyond the forum |
| D7 and D30 return | Unknown | none | `site_events` joined to accounts; no query exists |
| Paying accounts | Unknown | 2 paying subscriptions (Nov 19) | Stripe "PMRFP" account, `/admin/subscriptions` |
| Net MRR, gross margin, CAC | Unknown | Hosting about $45 to $115 US a month after the move (Nov 29) | Stripe plus hosting bills |
| Cost per accepted agent task | Not applicable | none | No agent has run |
| Complaint and opt-out rate | Unknown | none | `email_suppressions`, unsubscribe routes |

The quarter targets in the blueprint (80% setup, 25 buyers, 50 RFPs, 250 active businesses, 50 new paying accounts) stay as guesses until this table has real numbers.
