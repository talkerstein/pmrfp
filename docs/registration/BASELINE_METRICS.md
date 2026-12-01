# Baseline metrics

Date: 2026-11-29. No production database, mailbox or log was read for this file. Counts come from the code and from the two sample emails Rishon supplied with the spec.

## Before this branch

| Measure | Value | How it was measured |
|---|---|---|
| Sample admin emails with the person's name | 0 of 2 | Both sample emails (Nov 24, Nov 26) say "(not given)" |
| Sample admin emails with the specific trade | 0 of 2 | Both show only the role ("Trade company") |
| Sample admin emails linking to the exact account | 0 of 2 | Both link to `/admin/users` |
| Sample admin emails with a customer referral P.S. | 2 of 2 | Both carry it |
| Admin emails sent by the live sign-up path since Nov 27 | 0 | No native path calls an admin email (`AUDIT.md`, root cause 4) |
| Sign-up paths that ask for a person's name | 1 of 3 (community-offer links only) | `signup-flow.tsx`, `askName = !!p.offer` |
| Distinct lifecycle states stored | 1 (`onboarding_completed`) | `users_profile` schema |

## After this branch (synthetic records, tests and demo mode)

| Measure | Value |
|---|---|
| Lead emails with the person's name, when one was given | Always. Missing names are listed as missing, never invented. |
| Lead emails with trades or product categories, and regions or markets | Always, for trade and supplier accounts |
| Lead emails linking to the exact account | Always, when the id is valid |
| Lead emails with a referral P.S. | Never |
| Admin emails per account | At most 1 lead email, at first onboarding completion |
| Onboarding asks for a name | Yes, for every role, as the first field |

## What to measure after release (needs production read access)

Read these one week and four weeks after deploy, from D1, without exporting personal data:
1. Share of new accounts that finish onboarding with a valid name (`users_profile.full_name` not empty, `onboarding_completed = 1`, created after deploy).
2. Share of onboarded trade and supplier accounts that are "qualified" by `qualifyLead`.
3. Onboarding completion rate before and after the name field, to check the extra field does not cost sign-ups. A drop of more than 5 points is the signal to revisit.
4. Number of lead emails sent compared with onboarding completions (should be equal, minus browsing and job-seeker accounts).
