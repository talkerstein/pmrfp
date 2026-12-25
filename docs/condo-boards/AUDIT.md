# Condo board pilot: audit before the build

Read on master 02c1e9c, Sat Dec 12 2026, against the "Condo board pilot implementation brief". Code read, not a signed-in walk: anything marked ❓ needs a real account on pmrfp.com.

## What a condo director can do today

| Step | Where | What happens today | Saved? |
|---|---|---|---|
| Land | /for/condo-boards (EN, /fr, /es) | Generic buyer landing (v3 `AudienceLanding`). H1 "Show your owners you ran a fair process", CTA "Post a project — free" → /rfp-writer, second CTA "Browse trades" → /directory, 3 member companies, FAQ + breadcrumb JSON-LD. Renders per request. | nothing |
| Compare quotes | /bid-comparison | Public page with a demo: 2-6 prices, tax %, "Lowest" badge and spread. Nothing saved. The real sheet is behind sign-up as a **property manager** at /pm-dashboard/bid-comparisons. | demo: no · sheet: yes (`bid_comparisons`, `bid_comparison_bids`) |
| Write a scope | /rfp-writer | Anonymous wizard (trade, description, city, timing, budget). AI after sign-up, template before. Draft kept in the browser's localStorage (`pmrfp:rfp-draft`, `pmrfp:rfp-answers`) so the post form can read it after sign-up. Has a janitorial annual contract template (`cleaning-janitorial`). | browser only until posted |
| Sign up | /sign-up?role=property_manager | Roles that exist: trade, property_manager, supplier, real_estate_agent, talent, public_buyer, visitor, admin. **There is no board director, self-managed board or owner role.** A director signs up as a property manager. | `users_profile.primary_role` (D1 CHECK) |
| Publish | /pm-dashboard/rfps/new | Posts to the public board (`rfp_posts`). Contact visibility: public, PMRFP-mediated, or anonymous until interest approved. **No invited-vendors-only request exists.** | `rfp_posts` |
| Invite | bid sheet "Invite bidders to PMRFP" | Emails bidders a join-PMRFP invite (30 a day per company, do-not-contact list respected, once per bid). It is not an invite to quote. | `bid_comparison_bids.invited_at` |
| Replies | tender page "I'm interested" | Trades reply with interest and an optional quote amount (`rfp_interests`). Free trades draw on a free allowance (`used_free_allowance`). ❓ whether a free trade can reply to a quote request posted by a director without paying: needs a test account. | `rfp_interests` |
| Print / share | bid sheet board view | Print button; read-only board link (token hashed, can be replaced or revoked). **The link does not expire.** Contact emails and files are stripped from the shared view. | `bid_comparisons.share_token_hash` |
| Renewals | /contract-renewal-calendar | Public page; the calendar itself is signed-in only (/pm-dashboard/contracts): building, vendor, end date, notice days (default 60), annual value, reminder emails, one-click re-tender. Never re-posts by itself. | `service_contracts` |

**Can a board member sign in as themselves?** Yes, but only as a "property manager". Nothing records that they are a director, which building they speak for, or that they have authority to send on its behalf.

**Can invited suppliers reply?** Only to public board posts, through the normal interest flow. There is no private request a director can send to three chosen vendors.

**Buildings.** PR 352 (PM Command Centre) adds buildings (`pm_properties` and 4 more tables), hidden until Dev runs `deploy/vps/pm-properties.sql`. That is the record a board request should hang off later; it does not exist on production yet.

## Analytics baseline

- First-party events go to `site_events`. The database only accepts the 26 names in its CHECK constraint (`site_events_event_check`). Events are written 100 to a statement inside one all-or-nothing batch with page views, so **one unknown event name would also lose that batch's page views and visitors.** New event names must stay off on the server until Dev rebuilds that constraint.
- Funnel events that exist and matter here: `writer_started`, `writer_draft_generated`, `signup_viewed` → `signup_completed`, `onboarding_completed`, `rfp_posted`, `quote_request_posted`, `checkout_completed`. Counts: /admin/analytics (signed in as admin; not read in this session ❓).
- GA4 only receives a few conversions (sign-up, set-up, checkout) after cookie consent. The board events below stay first-party only.

## What the brief asks for that needs Dev or a pilot first

| Brief item | Needs | Status in this PR |
|---|---|---|
| Recruitment panel (P0) | nothing new: `contact_requests` row + admin email, like "Need help bidding?" | **built**, behind the flag |
| One-quote check, compare 2-6, no-quote scope (P1, anonymous) | nothing new: runs in the browser, prints, hands the scope to /rfp-writer through sessionStorage | **built**, behind the flag |
| Board events `board_start`, `check_complete`, `report_used` | Dev rebuilds the `site_events` CHECK (`deploy/vps/condo-board-events.sql`), then sets `PMRFP_BOARD_EVENTS=1` | **coded, off**: the server drops them until both are done |
| Director role label, building authority check | a role or membership column (D1 CHECK) + a manual check by ops | not built: manual check in the pilot (see PILOT.md) |
| Saved board draft that survives sign-in, manager handoff | a drafts table bound to the session | not built: the pilot gate comes first |
| Invited-vendors-only request, one invite per vendor, server-side send, statuses, no-response alert | request visibility + invite table + idempotency key | not built: the pilot gate comes first |
| Expiring, revocable viewer link for the redacted report | an expiry column on the share link | not built |
| Save the renewal from the board flow | already possible in the signed-in calendar | linked, not wired |

The brief itself gates the full build on the manual pilot: three real walkthroughs and two directors using their own figures, and three vendors able to receive and answer an authorized request. Phase 2 starts there.
