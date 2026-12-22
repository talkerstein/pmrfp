# New home: launch readiness

Updated Dec 21, 2026, with the swap. Rishon said `swap` at 7:12 PM. From the merge of that PR, `/` shows the new home to signed-out visitors in English.

## Who sees which home at `/`

| Visitor | Home |
|---|---|
| Signed out, English (Canada and U.S.) | The new one |
| Members, any role | The feed matched to their trades and area, as before |
| French, Spanish | The previous home, translated, as before |

`newHomeAtRoot` in `src/lib/home-v2/config.ts` decides. `/home-v2` stays open, unlinked and out of Google, so a signed-in member can look at the new page.

## The ten items

| # | Item | Where it stands |
|---|---|---|
| 1 | Desktop hero | Done. |
| 2 | Mobile | Done at 375 and 320 wide in Chrome. Not tried on a real phone or in Safari. |
| 3 | Search modes | Done. All four go to the existing public pages, no account needed. |
| 4 | Registration journeys | Done for eight roles: role, trade, place and return page all survive sign-up. Not run to the end with a real new account. |
| 5 | Live data | Done. Seen on the real database signed out, Canada and U.S., desktop and phone (Dec 21). What that showed was fixed in PR 379. |
| 6 | Sample data out of production | Done. A production build with no database shows empty sections, no sample row, name, count or email. |
| 7 | Profile activation | Done as a first-steps card on the property manager dashboard. Not seen on a real account. |
| 8 | Membership conversion | Done. Price, plan limits and buttons come from the same settings as checkout. |
| 9 | Analytics | Done, with no database step. Each tap is counted as a page view under `/home-v2/<action>/<detail>` (`src/lib/home-v2/steps.ts`), the way the homeowner quote check does it. `/home-v2/opened` counts that the page was shown at `/`, which the members' feed shares. Read them at /admin/analytics, "New home". They are left out of the site's page views. |
| 10 | SEO and speed | Speed measured (below). Title, description, canonical and language links at `/` are the ones Google already has. |

## Before it replaces the home

What had to be true first, and how each was met:

1. ~~The morning match email runs.~~ Confirmed by Dev on Dec 11: the `rfp-alerts` timer runs daily at 8:00 AM ET, all seven runs from Dec 5 to 11 succeeded, and it sent one email on each of Dec 5, 8 and 9. Days with nothing matching send nothing.
2. ~~Seen once on real data.~~ Signed out: done. Members keep their own feed at `/`, so the new page's member view does not hold the swap. It has still not been seen on a real account at `/home-v2`.
3. ~~French and Spanish.~~ /fr and /es keep the previous home. The new page is still English only.
4. ~~SEO fields for `/`.~~ Unchanged from the previous home, and indexable. Checked word for word on a production build.

Should be true, not blocking:

5. The weekly email is being sent (`WEEKLY_DIGEST_ENABLED`). Until then the page and footer say "Join the weekly email list", and the sign-up page says it has not started.
6. ~~The events SQL has run.~~ Not needed any more: the taps no longer use the events table.

## Trade Pro: what is counted

| Step | Event | Counted today |
|---|---|---|
| The offer is on screen | `/home-v2/pro-seen/pro` (a counted tap, not an event) | Yes |
| Upgrade clicked | `upgrade_clicked`, where `home_monthly` or `home_annual` | Yes |
| Sign-up finished | `signup_completed` | Yes |
| Checkout started | `checkout_started` | Yes |
| Paid | `checkout_completed` | Yes |

"Yes" means the live code already sends it and the live table is filling (Dev's count, Dec 1 to 11: 37 `upgrade_clicked`, 14 `signup_completed`, 8 `checkout_started`).

## What changes for the live site when this merges

- **PR 377, live since Dec 21, 5:58 PM:** the footer on most public pages (every page under `(v3)`: /rfps, /pricing, /directory, /suppliers, /contract-winners, /forum and so on) became the new one (three languages, country and language choice). Every link it had is kept.
- **The switch-on:** `/home-v2` opens (kept out of Google, not linked from anywhere), "Trade Pro" appears in the top bar and goes to /pricing, and property managers get the first-steps card. On by default in code. `PMRFP_HOME_V2=off` hides all three.
- Also touched, with no change for existing links: sign-up (accepts a carried trade and place), the new-RFP form (can start with a trade), the PM dashboard, the property store and the tracking allow-list.

## Checked on Dec 21

- Unit tests: 4,809 pass. 22 fail, all in `test/d1-api`, because this computer has no `python3`. Same 22 before this work.
- Types and lint clean. Production build passes.
- 84 links on the page and 56 in the footer. All footer pages answer on the live site without a redirect. `/jobs` and sign-up are kept out of Google by their own settings, as before.
- Live prices on /pricing and /advertise match the settings this page reads.
- Trade Pro buttons: Canada and U.S., monthly and yearly, land on sign-up with the plan kept. Monthly is only offered where a monthly Stripe price is set.
- Text contrast, 44 px targets, keyboard rings, reduced motion and sideways scroll on the new sections: no problems at 320, 375, 768, 1024 and 1440.

## Speed (same production build, this computer, median of three cold loads)

| | Today's home | New home |
|---|---|---|
| Desktop, main content | 104 ms, 438 KB | 216 ms, 1,752 KB |
| Slow phone, first text | 1.3 s | 1.7 s |
| Slow phone, main content | 1.3 s | 2.4 s (target: under 2.5) |
| Slow phone, total | 386 KB | 744 KB |
| Layout shift | 0 | 0 |

The slow phone is a 4x slower processor on a 1.6 Mbps line. It was 8.3 s on Dec 21 at 8:41 AM, before the pictures got phone sizes and the story pictures waited their turn.

## Roll back

**Only the home:** make `newHomeAtRoot` return false (or revert the swap PR) and deploy. `/` is the previous home again for everyone; nothing else changes.

**Everything:** revert the switch-on and deploy: the page, the bar link and the card go away. No database step and no server setting. (`PMRFP_HOME_V2=off` on the server does the same, but the app container has to be recreated to read it, not just restarted.) The footer rolls back only with the code.
