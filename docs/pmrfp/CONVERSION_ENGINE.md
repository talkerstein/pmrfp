# Conversion engine

Written December 6, 2026. "Conversion engine" here means every place the product asks a person to take
the next step, and the rules those asks follow.

## Lifecycle stages

| Stage | A person is here when | Main next step we ask for | How we know (event or table) |
|---|---|---|---|
| Visitor | They open any page | Join the free alert box, or sign up | `site_visitors`, `landing_counts` |
| Subscriber | They confirmed the alert box email | Create a free account | `digest_subscribers` (status `active`) |
| Signed up | The account exists | Set up the company | `signup_completed` (after PR) |
| Onboarded | Company, trades and regions saved | Look at matched tenders, save one | `onboarding_completed` (after PR) |
| Activated | Saved a tender, or opened matched tenders on two different days | Upgrade to Trade Pro | `rfp_saved` (after PR), `rfp_views` |
| Paying | Stripe confirms the subscription | Keep using alerts | Stripe and `subscriptions` |
| At risk | A paying account has not signed in for 30 days | Re-engage (email, when approved) | Not measured yet |

## The prompts that exist

| Prompt | Where | Who sees it | Code |
|---|---|---|---|
| Free alert box ("get new jobs by email") | Toronto supplier pages, trade by city pages, other landing pages | Visitors | `src/components/growth/bid-alert-box.tsx`, `bid-alert-form.tsx` |
| Free preview plus paywall on a tender | Tender detail page | Visitors and free accounts | `src/app/[lang]/(v3)/rfps/[slug]/page.tsx`, `src/components/v3-pages/paywall-plans.tsx` |
| Pro gate buttons | Gated features | Free accounts | `src/components/trial/pro-gate-cta.tsx`, `gate-kit.tsx`, `src/components/growth/free-gate.tsx` |
| Missed bids card | Dashboard | Free trades | `src/components/trial/missed-bids-card.tsx` |
| Trial banner and trial buttons | Several | Hidden while trials are off on the new server | `src/components/trial/trial-banner.tsx` |
| First month free offer | After company set-up | New trades, only when switched on | PR 256 (off by default) |
| Matched tenders plus upgrade card | Dashboard | Free trades with a real match count | Branch `claude/honest-matches` (draft) |

## Rules every prompt follows

1. **Targeting:** decided on the server from the account (role, plan, country). Never ask a user their
   role again; the account knows it.
2. **Honest numbers:** any number comes from live data at request time. If it is 0 or unknown, the prompt
   hides itself instead of showing 0 or a guess.
3. **Frequency and dismissal:** a prompt that can be dismissed stays dismissed for at least 7 days, and
   shows at most once a day.
4. **No dark patterns:** no countdowns, fake scarcity, invented counts, fake testimonials or pre-ticked
   boxes.
5. **Entitlements on the server:** a prompt can invite; only the server decides access.
6. **Events:** every prompt records viewed, clicked and dismissed (or the closest existing event with a
   `placement` property).
7. **Switches:** a new prompt ships off or limited when it changes an offer, and on when it only reports
   true information.
8. **Canada and the US separate:** a prompt never shows another country's counts or prices.

## Adding a new prompt

Reuse the dismissible card component from `claude/honest-matches` once it is merged (audience check,
frequency cap, dismissal and events in one place). Add its events to `ANALYTICS_DICTIONARY.md` and an
entry to `EXPERIMENT_REGISTRY.md` with the metric you expect it to move.
