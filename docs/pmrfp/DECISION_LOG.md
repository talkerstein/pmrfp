# Decision log

Newest first. Each entry: the decision, the evidence, and what would reopen it. Decisions made before
Dec 6 are recorded in the founder's True North page; the ones that shape these docs are repeated briefly.

## December 6, 2026

**D-2026-12-06-1. Build what passes the test first.** The Dec 6 brief asked for everything at once
(agents, conversion engine, ads platform, referrals, experiments, schedules). We built the pieces that can
lead to a sign-up, payment or reply this month: live funnel measurement, an honest first dashboard,
readable tender titles, sign-up privacy and onboarding fixes, correct competitor claims, and an admin
command center. Reopen: when those are live and measured.

**D-2026-12-06-2. No price changes.** The brief's $25 and $79 tiers stay hypotheses. Blended price is
already about $25 (see `REVENUE_STRATEGY.md`), and price is not the measured constraint. Reopen: at 10
paying customers, by asking them.

**D-2026-12-06-3. One trial path: PR 256, not a second system.** The 14-day trial only works on the old
database. A D1 version needs code only (the `trade_trials` table exists), but PR 256 (first month free,
off by default) already covers the "try before paying" need through Stripe. Reopen: if the founder wants
a no-card trial. Found later the same day: PR 256 puts its offer on the old onboarding path, which the
live server never reaches, so its offer must move onto the native path before it can be tested.

**D-2026-12-06-4. The dashboard and the alert email use one matching rule.** "Matching" on the dashboard
counted every open tender in the country. The fix reuses the alert email's rule (trade, region, country)
so the screen, the email and the count always agree. Reopen: when a better matcher is proven, it replaces
the rule in both places at once.

**D-2026-12-06-5. Upgrade prompts show real numbers or nothing.** A prompt hides itself when its number is
0 or unknown, can be dismissed, and is capped at once a day. No countdowns or "only X left".

**D-2026-12-06-6. Docs hold stable facts; live numbers come from the command center.** Copying numbers
into docs makes them wrong within a day.

**D-2026-12-06-7. No A/B tests until traffic supports them.** About 2,300 visitors per test are needed to
detect a doubling of a 2% rate; we get about 300 search clicks a month. We use before/after reads and say
their limits (see `EXPERIMENT_REGISTRY.md`).

**D-2026-12-06-8. Referral rewards stay off.** No referral program exists. Building one for 2 customers
would not pass the test. Reopen: at 40 paying customers.

**D-2026-12-06-9. Two upgrade cards on the free trade dashboard, for now.** PR 281 adds the matches card
next to the existing "Bids you may have missed" card. Both show real counts (one counts this week's
matches, the other every open match), and the new one shows at most once a day. Few free trades visit the
dashboard, so neither card can be judged yet. Reopen: at the Dec 22 review, or once the two placements
have about 20 `upgrade_clicked` clicks between them; then keep the stronger card.

## Earlier decisions these docs rely on

- The agent operating system drafted Dec 1 is parked until the Dec 22 test.
- Supplier ads are parked until one trade by province spot reaches about 2,000 views in 28 days.
- A new user is never asked their role again; the account knows it.
- Canada and the US are never mixed by default.
- Database (D1) schema changes go through Dev's team only.
- Nothing is merged, sent, charged or deleted without the founder's explicit word for that item.
