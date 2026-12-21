# New home: launch readiness

Updated Dec 21, 2026, after PR 377 merged. The page is `/home-v2`. Today's home at `/` is untouched and stays until this list is clear and Rishon says so.

## The ten items

| # | Item | Where it stands |
|---|---|---|
| 1 | Desktop hero | Done. |
| 2 | Mobile | Done at 375 and 320 wide in Chrome. Not tried on a real phone or in Safari. |
| 3 | Search modes | Done. All four go to the existing public pages, no account needed. |
| 4 | Registration journeys | Done for eight roles: role, trade, place and return page all survive sign-up. Not run to the end with a real new account. |
| 5 | Live data | Code done. Not yet seen with the real database: needs `PMRFP_HOME_V2=on` on the server. |
| 6 | Sample data out of production | Done. A production build with no database shows empty sections, no sample row, name, count or email. |
| 7 | Profile activation | Done as a first-steps card on the property manager dashboard. Not seen on a real account. |
| 8 | Membership conversion | Done. Price, plan limits and buttons come from the same settings as checkout. |
| 9 | Analytics | Code done. Six home events wait on `deploy/vps/home-v2-events.sql`, then `PMRFP_HOME_EVENTS=1`. |
| 10 | SEO and speed | Speed measured (below). SEO fields wait for the swap (below). |

## Before it replaces the home

Must be true first:

1. ~~The morning match email runs.~~ Confirmed by Dev on Dec 11: the `rfp-alerts` timer runs daily at 8:00 AM ET, all seven runs from Dec 5 to 11 succeeded, and it sent one email on each of Dec 5, 8 and 9. Days with nothing matching send nothing.
2. **Seen once on real data**, signed out, as a free trade, as a Trade Pro member and as a property manager.
3. **French and Spanish.** The footer is translated. The page itself is English in all three languages. Either translate it or keep today's home for /fr and /es.
4. **SEO fields for `/`:** title, description, canonical, the language links, and indexing on. The prototype has a placeholder title and is kept out of Google.

Should be true, not blocking:

5. The weekly email is being sent (`WEEKLY_DIGEST_ENABLED`). Until then the page and footer say "Join the weekly email list", and the sign-up page says it has not started.
6. The events SQL has run, so the first week can be measured. Order: SQL, check, then the setting. The other way round breaks page-view counting.

## Trade Pro: what is counted

| Step | Event | Counted today |
|---|---|---|
| The offer is on screen | `home_pro_viewed` | After the SQL |
| Upgrade clicked | `upgrade_clicked`, where `home_monthly` or `home_annual` | Yes |
| Sign-up finished | `signup_completed` | Yes |
| Checkout started | `checkout_started` | Yes |
| Paid | `checkout_completed` | Yes |

"Yes" means the live code already sends it and the live table is filling (Dev's count, Dec 1 to 11: 37 `upgrade_clicked`, 14 `signup_completed`, 8 `checkout_started`).

## What changes for the live site when this merges

- **With the switch off:** the footer on most public pages (every page under `(v3)`: /rfps, /pricing, /directory, /suppliers, /contract-winners, /forum and so on) becomes the new one (three languages, country and language choice). Every link it had is kept. Nothing else a visitor sees changes.
- **With `PMRFP_HOME_V2=on`:** `/home-v2` opens, "Trade Pro" appears in the top bar, and property managers get the first-steps card.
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

Unset `PMRFP_HOME_V2` and recreate the app container (`docker compose up -d`, as in `deploy/vps/github-deploy.sh`; a plain `docker restart` keeps the old settings, because env files are read only when the container is created): the page, the bar link and the card go away. The footer rolls back only with the code.
