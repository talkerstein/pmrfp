# Baseline audit, 2026-11-29

Scope: what PMRFP already has for property and construction intelligence, what is broken or thin, and what the permit-history slice reuses. Read from the repo at `46d1f10` (branch `claude/pmrfp-audit-implementation-c77248`) and checked against live sources where noted.

## What exists

| Area | Where | What it does | State |
|---|---|---|---|
| Major projects monitor | `src/lib/major-projects/` (sources, sources-wave2, sources-corridor, sync, registry, alerts) | 25 sources: permits ≥ C$5M (Toronto, Mississauga, Brampton, Oakville, Burlington, Kitchener, Waterloo, Cambridge, Surrey, Calgary, Edmonton, Halifax), development applications (Toronto, York, Oakville, Hamilton, Brampton, Calgary, Edmonton), capital programs (BC Major Projects, Ontario Builds, Infrastructure Canada, Quebec PQI, Manitoba, Edmonton capital). Sync with a stale guard (`MIN_FEED_RATIO = 0.5`). Pages at `/major-projects` | Live. Project-level, big-ticket only: it answers "what is being built", not "what happened at this address" |
| Open-data importers | `src/lib/open-data/` (cli, arcgis-permits, toronto, vancouver, calgary, federal-load, store) | Permit leads for 5 ArcGIS pilot cities (Surrey, Maple Ridge, Airdrie, Grande Prairie, Kitchener), Toronto capital pipeline and sole-source contracts, Vancouver awards/permits from files, federal contracts seed. Dry-run by default. Writes `permit_leads` (rolling window) | Live via D1 import. `PermitLead` carries **no street address by design** (lead privacy), so it cannot answer address questions |
| Shared name rule | `src/lib/open-data/business-name.mjs` | `businessOnly()`: business names only (OGL licences exclude personal information) | Live, shared by every importer. False negative found: "… Builds", "… Design Build", property-named companies (fixed, cycle 1) |
| Award / contract intel | `src/app/[lang]/(v3)/intel/*`, benchmarks | Award history, buyers, renewals, price benchmarks | Live. Procurement, not property |
| Licence credits | `src/lib/open-data/attribution.ts`, `credits.ts` | OGL statements per publisher | Reused |
| Fetch politeness | `src/lib/open-data/fetch.ts` | `RequestBudget`, per-host gap | Pattern reused (new strict CKAN client) |
| Toronto CKAN reader | `src/lib/open-data/toronto.ts` | `datastoreAll` for TOBids | HTTP errors and non-JSON bodies throw (`openDataJson`), but a `success:false` answer or a missing `records` array is read as **zero rows** (`r.result?.records ?? []`). The new client (`property-intel/toronto/ckan.ts`) rejects both |
| Rate limiting | `src/lib/rate-limit.ts` | Upstash, else a Supabase counter | On the VPS the Supabase fallback counts in the recovery copy, not the live DB, so the lookup uses its own in-process limit (`guard.ts`) |
| Paywall | `getSession().hasTradeAccess`, `gateKit` | Trade Pro gating, trial-first | Reused as is |

## Broken, thin or risky (found during the audit)

1. **No address-level product.** Nothing in the repo answers "what has been done at this property", which is the competitor's core.
2. **Toronto permits are cut at C$5M** (major-projects). 99% of Toronto permits (renovations, houses, plumbing, HVAC) are invisible today.
3. **Brampton's permit layer returned 0 rows** at about 03:30 ET on 2026-11-29 (Esri cache: 224,392). The major-projects stale guard protects existing rows, but a sync in that window imports nothing. Re-test in daytime (`BACKLOG.md`).
4. **Mississauga permits run about a month behind** (max issue date 2026-10-30).
5. **`businessOnly()` hid real businesses** named "… Build(s)", "… Design Build", "… Design(s)", "… Studio", and companies named after their property. Fixed, with measurement (cycle 1).
6. **Test setup:** `scripts/d1-auth` has its own `package.json`. In a fresh worktree, 5 suites fail to load until `npm ci` runs there. Separately, 12 tests in `test/d1-api/*capture*` fail with "Reviewed queue functions changed"; they compare stored SQL function definitions. They are unrelated to this work (no SQL touched) and were not investigated further.

## What the slice reuses vs adds

- **Reuses:**
  - `permitDate`, `businessOnly`, `OGL_TORONTO` and `OPEN_DATA_UA`.
  - The trade taxonomy slugs (`src/lib/leads/trades.ts`).
  - `SimplePage`, `gateKit`, `getSession`, the i18n system and `tradeName`.
- **Adds:**
  - `src/lib/property-intel/`: address parser, address-point resolver, strict CKAN client, normalizer, lifecycle, trade signals, report, lookup, guard, CLI.
  - The `/permit-history` page in en/fr/es.
  - Tests, these docs and a benchmark.
