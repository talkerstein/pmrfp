# Property Command Centre

Built Dec 11, 2026 from Rishon's brief "Build a Property Management Command Centre" (goal: give property managers a reason to log in every morning). Free for property managers. Off until Dev applies one database file.

## What a property manager gets

**One page for all their buildings** at `/pm-dashboard/properties`:

- Four counts at the top: properties managed, vendors assigned, contract renewals in the next 90 days, open maintenance (with how many are overdue).
- **Requires your attention**, most urgent first. Each line says what is wrong, which building it concerns, and has one button to where it gets fixed:
  - maintenance that is overdue, due within 14 days, or marked urgent
  - vendor insurance certificates that expired or expire within 30 days (a certificate replaced by a newer one is not flagged)
  - assigned vendors with no certificate on file
  - contracts that ended in the last 90 days, end within 14 days, or are inside their notice window (contracts already re-tendered on PMRFP are skipped)
  - RFPs closing within 7 days, with how many companies are interested
  - bid comparisons with two or more bids and no award yet
  - buildings with no after-hours roster
- Quick buttons into the existing tools: post an RFP, compare quotes, vendor insurance, upload a contract, after-hours roster, board report.
- A card per building: its address, type and units, how many vendors, open tasks and linked records, and whether anything needs attention.

**One workspace per building** at `/pm-dashboard/properties/<id>`:

- What needs attention at this building.
- **Maintenance and inspections**: add a task (type, priority, due date, vendor, details). Tasks can repeat monthly, every 3 or 6 months, or yearly; marking one done schedules the next.
- **Vendors**: assign by hand, or in one tap from vendors already in the company's contracts and insurance tracker, or from the manager's Trusted trades. Each vendor shows its insurance status from the tracker and links to its PMRFP profile when it has one.
- **Contracts, insurance certificates, RFPs and quotes, after-hours roster**: the records the company already keeps in the four PM tools and the RFP board, linked to the building (not copied). PMRFP suggests records that name the same building or address; nothing is linked until the manager ticks it and presses Link.
- **Activity history**: every change, who made it, and when.
- **Board report**: a printable summary of one building or all of them, from the same records.

## Rules it keeps

- **No made-up numbers, ever.** Every line comes from rows the company's own team entered. Demo mode and preview servers show "Almost ready" instead of sample buildings. Empty sections say what will appear there and how to start.
- **Several buildings per company, one company's buildings only.** Every read and write checks that the person is an active property manager or agent member of the company, and that the company is not suspended.
- **Who can do what.** Any active member can add buildings, vendors, tasks and links. Only the company's owners and admins can archive, restore or delete a building. Delete works only on an archived building and needs the word "delete" typed. Deleting removes the building's own vendor assignments, tasks and history; the contracts, certificates, RFPs and rosters stay in their own tools.
- **Nothing existing changes.** The four tools, the RFP board, their pages, links and emails work exactly as before. The menu gains "Properties" after Home only once the tables exist; the phone tab bar is unchanged. All of it sits under `/pm-dashboard`, which is already kept out of Google; the board report is also marked not to be followed. No sitemap, public page or sign-in change.

## Switching it on

1. Rishon says `ship` and the pull request merges (master deploys on its own).
2. Dev applies `deploy/vps/pm-properties.sql` to the production application D1 database. It only adds five tables. The order of 1 and 2 does not matter.
3. Within a minute the Properties menu item and the Command Centre card on the PM home appear for property managers.

---

## Technical appendix

### Files

| Area | Files |
| --- | --- |
| Database (Dev applies by hand) | `deploy/vps/pm-properties.sql` |
| Rules (pure, unit tested) | `src/lib/properties/rules.ts` |
| Reads and writes (D1) | `src/lib/properties/store.ts` |
| Server actions | `src/lib/properties/actions.ts` |
| Pages | `src/app/[lang]/pm-dashboard/properties/` (`page.tsx`, `new`, `[id]`, `[id]/edit`, `report`) |
| Components | `src/components/properties/` (`ui.tsx`, `forms.tsx`, `copy.ts`, `home-card.tsx`) |
| Copy (en, Quebec fr, es) | `src/i18n/messages/properties.ts`, menu label in `src/i18n/messages/dash.ts` |
| Menu | `pmNav()` and `PM_PROPERTIES_NAV` in `src/lib/site.ts`, used by `src/app/[lang]/pm-dashboard/layout.tsx` |
| PM home card | `src/app/[lang]/pm-dashboard/page.tsx` (property managers only, not realtors or GCs) |

### Tables

`pm_properties`, `pm_property_vendors`, `pm_property_tasks`, `pm_property_links` (property to an existing contract, certificate, bid comparison, roster or RFP, by id), `pm_property_activity`. CHECK constraints mirror the form rules, so a bad row cannot be written even by mistake. Composite foreign keys keep a vendor, task or link on the same company as its property.

### How the existing tools connect

- Contracts, certificates, bid comparisons and rosters are read from their own tables, scoped to the company. RFPs are the company's own (posted by the company or by any of its members).
- Certificates attach to a building through an assigned vendor (same PMRFP company, same email, or same name) or an explicit link.
- Trusted trades: assigning from the list stores the trade's PMRFP company only if it is on the signed-in user's own list (checked in SQL).
- Attention items from records not linked to any building still show on the Command Centre ("Not linked to a property yet"), so nothing the tools already flag is lost.

### Safety

- `propertiesAvailable()` checks `sqlite_master` for all five tables (cached 60 seconds) and never throws. Before Dev's SQL, the menu item and home card are hidden and every page shows "Almost ready".
- Writes require `_customer_app_authority` = `native-v1`, like every other native write.
- History is written after a successful change; a failed history write is logged and does not undo the change.

### Tests

- `test/d1-api/pm-properties.test.ts`: the SQL against a copy of the live schema (only adds five tables, idempotent, CHECK constraints), company isolation, suspended members, the authority gate, history, vendor matching, Trusted trades, repeating tasks, linking only own records, archive and delete permissions, attention from real rows only.
- `test/unit/properties-command-centre.test.ts`: form rules, attention list order and exclusions, empty input gives an empty list, suggestions, known vendors, wording, French and Spanish completeness, menu placement and unchanged phone tabs.
- `test/unit/properties-pages.test.tsx`: the pages rendered with mocked data: demo mode, not switched on, no company, a new company, a filled company, the workspace, an archived building, the board report.
- Guards proven: breaking the company check or the Trusted trades check makes their tests fail.

### Message for Dev (draft, not sent)

Subject: PMRFP: one new SQL file, Property Command Centre

Hi Dev,

When you have a moment, please apply deploy/vps/pm-properties.sql to the production application D1 database (pmrfp-app-production-candidate). It only adds five new tables for the Property Command Centre (pm_properties, pm_property_vendors, pm_property_tasks, pm_property_links, pm_property_activity) and seven indexes. It changes no existing table or row and can run before or after the release. The rollback lines are at the top of the file.

Once it is applied, the Properties menu item shows up for property managers within a minute. Until then the app hides it.

Thanks,
Rishon
