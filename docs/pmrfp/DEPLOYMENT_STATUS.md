# Deployment status

Updated December 6, 2026.

## Status words (used in every PMRFP report)

| Word | Means |
|---|---|
| Built | Code exists on a branch. Nobody outside can see it. |
| Draft PR | A pull request is open for review. Not on the site. |
| Merged | On `master`. A deploy starts automatically. |
| Deployed | The master deploy finished on the VPS. |
| Live-verified | Someone checked the behaviour on pmrfp.com itself. |
| Off | Deployed but switched off by a setting or a stopped timer. |
| Mocked | Works only with sample data or test doubles. Never call this live. |

Billing code is a special case: the Stripe webhook runs in a separate container that a site deploy does
not update. A billing change is live only after Dev's team recreates that container.

## How a change reaches the site

1. A builder opens a draft PR (tests, typecheck and lint pass locally).
2. The founder says `ship N` for that PR.
3. The PR is merged to `master`; GitHub Actions runs the full test suite, builds, and deploys to the VPS.
4. Someone checks the change on pmrfp.com and marks it Live-verified.

## December 6 pull requests

| PR | Branch | What it changes | Status |
|---|---|---|---|
| 277 | `claude/vs-accurate-claims` | Corrects 8 competitor claims on `/vs/*` (EN, FR, ES) | Draft PR, reviewed, waits on `ship 277` |
| pending | `claude/command-center` | `/admin/command-center` for the founder | Being built |
| pending | `claude/live-signup-tracking` | Live funnel events, onboarding re-open fix, no email in URLs | Being built |
| pending | `claude/clean-tender-text` | Readable tender titles and descriptions | Being built |
| pending | `claude/honest-matches` | True matched tenders on the dashboard, honest upgrade card | Being built |
| pending | `claude/pmrfp-operating-docs` | These docs | Built |

Other open PRs not from this session (do not edit them here): 256 (first month free, off by default),
260 (longer sign-in), 215 (insurance wording).
