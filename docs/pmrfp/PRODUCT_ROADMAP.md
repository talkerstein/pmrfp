# Product roadmap

Written December 6, 2026. Ordered by the test: does it plausibly lead to a sign-up, a payment or a reply
this month? Priorities can change; the founder's True North page holds the current order.

## Now (built Dec 6, waiting on review and `ship`)

1. **See the funnel on the live server:** sign-up, confirmation, onboarding, tender saves and alert box
   sign-ups recorded on D1 (`claude/live-signup-tracking`).
2. **Founder command center** at `/admin/command-center`: the founder's questions answered from live data,
   "not recorded yet" where data is missing (`claude/command-center`).
3. **An honest first dashboard:** true matched tenders with reasons, a matched feed, and one honest upgrade
   card for free trades (`claude/honest-matches`).
4. **Readable tender titles:** no ⍰ characters, no cut-off Toronto titles (`claude/clean-tender-text`).
5. **Correct competitor claims** on `/vs/*` (PR 277).
6. **Sign-up privacy and onboarding fixes** (in item 1's PR).

## Next (each needs a founder decision first)

- Prove a paid checkout on the new server (the CA$2.49 test).
- Turn on the free weekly email and the welcome email (`weekly-digest`, `lifecycle`).
- Decide on PR 256 (first month free).
- Record `checkout_completed` on the live webhook path (code plus Dev recreating the writer container).
- Show the dead trial pages (`/start-trial`, `/dashboard/trial`) only when trials are open.

## Later (reopen triggers)

| Idea | Reopen when |
|---|---|
| Autonomous agent system | The Dec 22 test is reviewed and live funnel data has run two weeks |
| Supplier ads platform | One trade by province spot reaches about 2,000 views in 28 days |
| Referral program (rewards off) | 40 paying customers |
| Business tier ($79 idea) | 10 paying customers, asked directly |
| A/B testing engine | About 2,300 visitors a month reach the tested page |
| Project intelligence build-out | A Pro user uses Ask |
| 14-day no-card trial on D1 | The founder prefers it to PR 256 |
| Workers' comp clearance dates | Next feature build (the only new feature the Nov 24 research supported) |
