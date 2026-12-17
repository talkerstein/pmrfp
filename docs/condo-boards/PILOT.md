# Condo board pilot: how to run it

The first release for GTA condo directors, starting with common-area cleaning. It adds one block above the existing /for/condo-boards page. Nothing on the page today changes: same H1, title, description, FAQ, JSON-LD, canonical and links. French and Spanish pages never show the block.

## Switches

| Switch | Where | Off means | On means |
|---|---|---|---|
| `PMRFP_CONDO_PILOT` | server env, **on by default** | Set to `off` (or 0, false, no, disabled): only admins see the block (signed in as admin), and the walkthrough form's API answers 404 to everyone else. | Unset or anything else: every visitor to /for/condo-boards (English) sees it. |
| `PMRFP_BOARD_EVENTS` | server env | The server drops `board_start`, `check_complete`, `report_used`. | They are recorded in `site_events`. Set it only after Dev has run `deploy/vps/condo-board-events.sql`: the live table refuses unknown names and would lose the whole batch. |

The pilot is on for every visitor: the pilot owner said "pilot on" on Dec 15, 2026, and it was switched on in code (Dec 16) so no server change was needed. Board events stay off on pmrfp.com and in local development.

## What a director can do (no account)

1. **Book a walkthrough** (P0). Role, municipality, contract, decision window, what would help, reply email, an optional and unticked marketing box. No files, no prices. It lands as a `contact_requests` row (`property_manager_help`) with an email to info@ headed "CONDO BOARD PILOT". The contact goes to GHL only if the marketing box was ticked. The message carries the first-touch source (utm) from the first-party cookie.
2. **Check my quote.** Price, per month or year, tax basis, one-time charges, term, visits, and the 8 cleaning items (each Included / Excluded / Extra charge / Unclear; untouched stays Unclear). Shows the annual cost, the one-time charges apart, what is not clearly included, the questions to ask, and an editable scope for other quotes. Print for the board, copy for the manager, or carry the scope into "No quote yet".
3. **Compare quotes** (2 to 6). Recurring costs annualized, one-time apart, tax never guessed. A cash difference only between quotes on the same known tax basis; when their scope differs the difference is "unresolved": no lowest, no ranking, no percentage. One clarifying note for all vendors (no other vendor's name or price). The board records its own choice and reason, including keeping the current vendor. Prints on letter paper.
4. **I need quotes.** Municipality, start window, visits, term, what vendors should price. "Open it in the RFP writer" carries the scope, city, Ontario, timing and the cleaning trade to /rfp-writer through sessionStorage (this tab only, read once, 30-minute limit, never in the URL). The writer's own draft rules then apply: it keeps its draft in localStorage like any writer visit. Posting needs a free account, as today.

Nothing typed in 2 to 4 leaves the browser. Reloading or closing the tab loses it, and the page says so.

Analytics: the first-party beacon (/api/t) gets the path and, for comparisons, how many quotes, never a price, name or building. Microsoft Clarity loads only after cookie consent, and records none of the block's text or the print-only report: both carry `data-clarity-mask="True"` (the report is rendered at the end of `<body>`, outside the block, so it needs its own).

## The manual part (ops)

Role selection grants nothing. For each walkthrough request:

1. Read the "Fits the pilot" line (GTA, cleaning, decision within 90 days, director or manager).
2. Before any live quote request for a building, confirm on the call: the person, that the board authorized them, and the building. Write it on the request.
3. Run the walkthrough with anonymized line items ("Vendor A"). No upload.
4. Count it toward the gate: 3 walkthroughs, 2 directors who used their own figures. If 10 qualified conversations bring no willing board, stop and revisit. If no second quote turns up, lean on the one-quote path. Confirm 3 GTA cleaning vendors can receive and answer a request before promising one.

## End-to-end walkthrough (a check of the live block)

On pmrfp.com, open /for/condo-boards:

1. The block shows above the dark hero; the old page is unchanged below it.
2. Check my quote: 2,400 per month, before HST, one-time 500, supplies Excluded. Expect $28,800 a year, $500 apart, supplies in the gaps, a tax-free question list. Print: one letter page.
3. Compare: Vendor A 2,400/month with supplies Excluded, Quote B 30,000/year with everything Included, both before HST. Expect "an unresolved difference of $1,200 a year" and no ranking. Switch A's supplies to Included: expect "Vendor A has the lowest annual cost; Quote B costs $1,200 more a year". Set B's tax to Not stated: expect no cash difference.
4. No quote yet → Open it in the RFP writer: the writer opens on Cleaning / Janitorial with the scope, then Condominium, the city and Ontario on step 2.
5. Book a walkthrough with your own test address: the info@ email arrives marked CONDO BOARD PILOT. Delete the test row afterwards or tell Dev which one it is.

## Rollback

- Hide the block: `PMRFP_CONDO_PILOT=off` on the server and a restart (Dev), or change the default in `src/lib/condo-board/config.ts`. Admins still see it. No data to clean up; the block stores nothing.
- Stop board events: unset `PMRFP_BOARD_EVENTS`. Rows already written stay in `site_events` and are harmless. The SQL's own rollback note covers the table.
- Remove the code: revert the PR. No migration ran for the block; the RFP writer only reads a sessionStorage key that would no longer be written.

## Not in this release (waits on the pilot gate)

Director or self-managed-board role, saved board drafts that survive sign-in, manager handoff inside PMRFP, invited-vendors-only requests with one invite per vendor and server-side sending, request statuses with a 2-business-day no-response alert, an expiring redacted viewer link, saving the renewal from the board flow, and document reading (P2, only after demonstrated use). AUDIT.md has what each needs.
