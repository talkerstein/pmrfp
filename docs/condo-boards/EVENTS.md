# Condo board pilot: event map

All events go through the existing first-party stack (`track()` → /api/t → `site_events`). No new analytics tool. Nothing goes to GA4 or Meta: these are not conversions, and contacts, building identifiers and bid amounts never leave PMRFP. Props are checked by `sanitizeProps` (an email address is dropped).

| Event | Fired by | When | Props | Status |
|---|---|---|---|---|
| `board_start` | browser | first time a path is opened on the page (once per page load) | `path`: check, compare, need | coded, off until `PMRFP_BOARD_EVENTS` |
| `check_complete` | browser | first result on a path (Show what's missing, Compare, Open it in the RFP writer) | `path`, `quotes` (count only) | coded, off |
| `report_used` | browser | Print for the board, Send to my manager (copy), Copy the note | `path`, `how`: print or copy, `quotes` | coded, off |
| `board_qualified` | ops | a walkthrough request passed the manual check (person, authority, building) | none | name reserved in the table; recorded by hand on the request for now |
| `manager_handoff` | server | a board hands a draft to its manager inside PMRFP | | needs phase 2 (saved drafts) |
| `quote_request_live` | server | an invited-vendors request goes live | | needs phase 2 |
| `quote_received` | server | a vendor answers a board request | | needs phase 2 |
| `two_quotes_received` | server | a board request has two answers | | needs phase 2 |
| `renewal_saved` | server | a board saves the contract to the renewal calendar | | needs phase 2 |
| `trade_pro_paid` | existing | a trade pays for Pro | | already `checkout_completed`; no new name |

Every event row carries the page path, language, country, signed-in role and the visit's utm source, medium and campaign, as all `site_events` rows do. The walkthrough request carries the first-touch source too, in its message.

## Reading it

- Pilot funnel: `board_start` → `check_complete` (by `path`) → `report_used`.
- Count distinct visitors (`anon_hash`), not rows: one person printing twice is one board.
- Before `PMRFP_BOARD_EVENTS` is on, the only pilot numbers are the walkthrough requests (info@ emails and `contact_requests` rows starting "[Condo board pilot]") and /for/condo-boards page views.

## Switching events on

1. Dev runs `deploy/vps/condo-board-events.sql` (rebuilds the `site_events` CHECK with the 9 board names; copies every row; recreates the 3 indexes).
2. Dev checks the row count matches and a test insert of `board_start` works.
3. Set `PMRFP_BOARD_EVENTS=1` and restart.

Order matters: the env first would make every batch holding a board event fail, page views included.
