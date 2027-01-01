# Project Authority 07: what to measure, and where it already is

No new dashboard was built. Each number has one home. Current figures are not written here, because this repository is public.

| Layer | Number | Definition | Where |
|---|---|---|---|
| Data | Sources read on time | Feeds with a good run inside their schedule window | `/admin/feed-health` |
| Data | Sources allowed | Registry entries by approval and licence check | `docs/authority/source-registry.json` |
| Search | Pages offered to search | URLs in the sitemap, by family | `/sitemap.xml` |
| Search | Place pages held back, and why | Reason codes in `02-architecture.md` | `/admin/search-pages` |
| Search | Non-brand clicks by family | Search Console, filtered by path | Search Console |
| Reach | Landings by page type and source | First-party counter; robots filtered where known | `/admin/analytics` |
| Activation | Sign-up finished | Account plus company set-up complete | `/admin/signups` |
| Activation | First real use | Saved a tender, opened a full tender, or posted an RFP | `/admin/analytics` |
| Alerts | Confirmed weekly sign-ups | Rows with a confirmation date, by sign-up box | `/admin/weekly-email` |
| Revenue | Paying members, collected, churn | Stripe is the only truth. A sign-up is not revenue | Stripe |

## Gaps in the counting

- Completed payments are not recorded as an event on the live billing path, so the "Paid" step in the funnel reads zero. Use Stripe until that is fixed (backlog PA-12).
- Clicks on the official notice are not counted (PA-13).
- First-touch country was empty since the move to the current server. Fixed in this work. Older rows stay empty.

## Brief's event names, and what we have

New event names need a database change, so the existing ones are kept.

| Brief | PMRFP today |
|---|---|
| `opportunity_list_view`, `opportunity_detail_view` | Page and listing view counters |
| `registration_success` | `signup_completed`, with the source in `signup_attribution` |
| `activation_qualified` | `onboarding_completed`, then the first real use above |
| `buyer_rfp_published` | `rfp_posted` |
| `alert_opt_in` | `digest_subscribers` with a source and confirmation date |
| `subscription_started`, `renewed`, `cancelled` | Stripe, and `subscriptions.status` |
| `official_source_click` | Missing (PA-13) |
| `saved_search_created` | No saved searches. Alerts match on trade and place |

## When to stop and look

Stop adding pages if any of these happens: a source's rights are questioned, a closed tender shows as open, private data appears on a public page, the sitemap grows by more than 20% in a week without a new source, or a billing check fails.
