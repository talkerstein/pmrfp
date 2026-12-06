# PMRFP operating docs

Started December 6, 2026. These files explain how PMRFP works as a business and as a system, so the
founder, Dev's team and any future AI session can pick up the work without re-discovering it.

## Where the truth lives

| What you need | Where to look | Why |
|---|---|---|
| Live numbers (sign-ups, paying accounts, MRR, funnel) | `/admin/command-center` and `/admin` on pmrfp.com | Read from the live database at request time. A number in a doc is old the day after it is written. |
| What we are focused on this week, what is in flight, what was decided | The founder's True North page (private, outside this repo) | One owner, one page. These docs point to it instead of copying it. |
| How the code and the live server work | This folder, plus the code | Stable facts that change only when the code changes. |

Rules for these docs:
- Every number carries its date and its source. A number with no source is a guess and is labelled as one.
- A projection is never written as revenue. Projections are marked **Projection**.
- Mocked, scheduled or merged is not the same as live. Status words are defined in `DEPLOYMENT_STATUS.md`.
- Never put customer names, emails, payment details or secrets in these files.

## Files

| File | What it answers |
|---|---|
| `CURRENT_STATE.md` | What works, what is paused and what is broken today, with evidence |
| `COMPANY_STRATEGY.md` | Who we serve, what we sell, what we will not do yet, and why |
| `PRODUCT_ROADMAP.md` | The next builds in order, and the parked list with reopen triggers |
| `REVENUE_STRATEGY.md` | Pricing, the money model, and the path to 10, 40 and 100 customers |
| `CONVERSION_ENGINE.md` | Lifecycle stages and every prompt that asks a user to do something |
| `USER_JOURNEYS.md` | Each audience's path through the live site, step by step |
| `MARKETING_AUTOMATION.md` | Every automated email, its consent basis, its switch, its test mode |
| `AUTOMATION_SCHEDULES.md` | Every scheduled job on the server and whether it runs |
| `ANALYTICS_DICTIONARY.md` | Every tracked event: name, where it fires, and whether it fires live |
| `EXPERIMENT_REGISTRY.md` | Experiment rules, sample-size math at our traffic, and the backlog |
| `DATA_ARCHITECTURE.md` | The live database, how the app reaches it, and who may change it |
| `INTEGRATIONS.md` | Outside services (Stripe, email, Cloudflare, Google) and their state |
| `AGENT_OPERATING_SYSTEM.md` | How AI agents work on PMRFP and what they may never do alone |
| `AGENT_REGISTRY.yaml` | Each agent role, what it may do, and what needs approval |
| `DECISION_LOG.md` | Dated decisions and the evidence behind them |
| `KNOWN_ISSUES.md` | Open bugs and gaps, with status |
| `TEST_RESULTS.md` | What was tested, how, and what could not be tested |
| `DEPLOYMENT_STATUS.md` | Open pull requests and what each needs before it is live |
| `CHANGELOG.md` | What changed, newest first |
| `FOUNDER_ACTIONS.md` | What only the founder can do, in order |
| `NEXT_SESSION.md` | Where the next working session should start |
| `METRICS.md` | Every number on `/admin/command-center` and where it comes from (arrives with PR 282) |
