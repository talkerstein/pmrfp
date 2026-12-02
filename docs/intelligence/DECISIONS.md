# Decisions

Each entry: the call, why, what would change it. Dated. Newest at the bottom.

## 2026-11-29 · First slice = address permit history for Toronto

**Call.** Build the address lookup the competitor example shows (5 Stratheden Rd: new house, $2.5M declared, builder, plumbing/drain/HVAC/demolition permits), for Toronto, before any other city or feature.

**Why.**
- The four Toronto datasets it needs are live, daily, datastore-queryable and openly licensed (verified, `SOURCE_PROOFS/2026-11-29-toronto.md`).
- The same report serves all four buyers named in the brief. Agents and investors get open or dormant permits, new builds and declared values. Contractors get trades and builders. Property managers get the open permits on their building.
- It works without D1 access (see the next decision), so it can ship without Dev.
- A one-address report is the unit a $25-29/mo customer actually pays for: "what has been done to this property, and what is still open".

**Would change it.** If the benchmark showed under 90% recall on realistically typed addresses, or the City API proved unreliable over a week of checks.

## 2026-11-29 · Live federated lookup, not a D1 copy

**Call.** Read the City's CKAN datastore at request time (5-6 calls, about 1 s). Cache complete answers 6 h in process memory. Store nothing.

**Why.**
- D1 schema and data changes go only through Dev (memory `project_pmrfp_cloudflare_migration`). A copy of 650k permit rows plus 525k address points would need tables, a daily sync, and roughly 200+ MB of D1.
- The City refreshes daily. A live read is never staler than the City.
- Measured latency: p50 1.06 s, p95 1.44 s (baseline, 40 random permits).

**Costs accepted.**
- Each lookup depends on the City being up. Failures show as "source did not answer", never as empty results.
- No cross-address analytics yet (no "every open permit in a ward", no watchlist alerts). Those need storage, so they are on `BACKLOG.md` for Dev.

**Guards.**
- `CallBudget(16)` per lookup.
- A per-process ceiling of 240 City calls per minute.
- Identical lookups in flight share one fetch.
- Per-visitor limits: 12 lookups per 10 min signed out, 120 signed in.
- The User-Agent names us (`PMRFP-data (info@pmrfp.com)`). robots.txt allows `/api/`.

## 2026-11-29 · Two permit routes: City address id AND filed street address

**Call.** Fetch permits by `GEO_ID IN (every address point of the address)` and by `STREET_NUM + STREET_NAME (+ type, direction)`, then dedupe on permit number + revision.

**Why (measured).** In the baseline, 20% of sampled permits were found only by the street route (the permit's GEO_ID was not the address point the City's address list returns), and 82% of permits' GEO_ID matched the resolved point. Either route alone would miss real history. `2 St Clair Ave W` has two address points; its permits use the second one.

## 2026-11-29 · Ambiguity is shown, never guessed

"100 King St" exists as King St E and King St W. The lookup lists the candidates and asks; it never picks one. A typed direction or street type must agree with the City's. "12A" and "12" are different addresses.

## 2026-11-29 · Privacy: what is shown and what is not

- **Builder:** shown only when `businessOnly()` says it is a business. Otherwise: "A builder is named on the permit; it may be a person, so we do not show it."
- **Free text:** the City's permit description is shown (it is the point of a history), with e-mail addresses and phone numbers removed, capped at 600 characters.
- **Development applications:** `CONTACT_NAME`, `CONTACT_PHONE` and `CONTACT_EMAIL` (the City planner) are never requested. A unit test asserts that.
- **No owner data of any kind**, no enrichment, no dossiers. Results pages are `noindex, nofollow`: a lookup is for the person who typed the address, not a public page per house.
- **Counsel item (open):** confirm with counsel that showing the City's scope text for a private house, and a builder trade name that contains a person's name ("Bob Plumbing"), is fine under PIPEDA and the OGL-Toronto's personal-information exclusion. To add to the counsel checklist (`briefs/legal/2026-10-16-lawyer-checklist.md`) before launch; listed in Rishon's Approvals.

## 2026-11-29 · `businessOnly()` widened, with measurement

Added "build(s)", "design-build", "design(s)/designer(s)", "studio(s)", plus companies named after their property ("782 Spadina Road Inc", legal suffix required). On 662 distinct sampled Toronto builder names: 15 more businesses shown, 0 people newly shown, 0 names lost (`ITERATION_LOG.md` cycle 1). This rule is shared with the other importers; all 100 tests that touch it pass.

## 2026-11-29 · Statuses: native string kept, unknown never guessed

CKAN `distinct=true` under-reports values on these resources: 3 statuses for cleared permits against 9 in a sample. So the stage table was built from 10,000 sampled rows, and any status not seen maps to `unknown`, which is displayed as "Other" and counts as open. `check` reports any status the table does not know.

## 2026-11-29 · Free vs Trade Pro

**Free.**
- The counts and the findings, except the builder line.
- The latest job with its permits.
- The gaps and the sources.

**Trade Pro.**
- Every job, the questions to ask, trades with their reasons, builders, and links to each source row.

The upgrade button is the site's standard `gateKit` (trial-first), with source `gate`. No new trial source was added, because that list may be checked by D1.

## 2026-11-29 · Price stays as it is

The brief says $25 CAD/mo; Trade Pro is live at $29/mo and $249/yr (`src/lib/site.ts`). Pricing and billing were not touched. Whether the property report should be its own cheaper plan for agents and investors is a decision for Rishon (Approvals).

## 2026-11-29 · Complexes: resolve the dash form, suggest the rest

**Call.** "1-87 Bredonhill Crt" resolves to the City's single range point. "51 Bredonhill Crt" does NOT resolve to the complex. It shows its own (often empty) record plus a link: "The City lists this number as part of a larger address."

**Why.** The City stores some complexes, strips and semis as one point with LO_NUM and HI_NUM (about 0.4% of points; 471 permits under 1-87 Bredonhill alone). It does not say which numbers a range covers. Silently merging "51" into "1-87" would show the whole complex's history as if it were one home's. Same-side rule: when both ends share parity, a number of the other parity is across the road and never suggested.

**Cost.**
- One extra City call, only when an address is not found, run in parallel with the permit calls. It asks for the points on that street whose range starts 0 to 100 numbers below the typed one (`LO_NUM IN [n-100 … n]`), so it is small and works on any street length.
- Attempt 1 scanned the first 500 points of the street instead, and missed complexes on Yonge, Weston, Eglinton W and Victoria Park (`ITERATION_LOG.md` cycle 3).
- A range starting more than 100 numbers below is missed: the suggestion is then absent, never wrong.

## 2026-11-29 · Ruled out (for now)

- **`datastore_search_sql`:** disabled on Toronto's CKAN (403 HTML page).
- **Mississauga "Growth Management – Issued Building Permits":** its licence says "may not be modified or copied without written consent". Use the `Issued_Building_Permits` layer the repo already uses.
- **Barrie:** licence PDF unread; active permits only; the applications layer has no address. Not usable for history.
- **Brampton:** the live layer returned 0 rows at about 03:30 ET on 2026-11-29, while Esri's cache showed 224,392. Re-test in daytime before relying on it.
- **Norfolk (US):** right-of-way permits, not building permits.

## 2026-12-02 · Project intelligence: first slice = Toronto solicitations + awards

**Call.** Collect the City of Toronto's open solicitations and its awarded contracts (OGL-Toronto, CKAN API) into a project store, and build one project page and the paid Ask on top. Reuse the live permit and planning lookups from the permit-history build for site checks.

**Why.**
- Both datasets are openly licensed, API-served and already trusted by the tender board.
- The awards give real buyer history and comparable values, so the page has something to say beyond the notice.
- It needs no new platform terms and no scraping.

**Would change it.** If production shows the City API drops pages or changes fields more often than the drift check can handle.

## 2026-12-02 · Answers are built from records, not free text

**Call.** Ask answers are composed deterministically from the project's records and the member's profile. Then a verifier rejects any company name, date, dollar figure or evidence key not in the records, any win probability, and any "pursue" after the deadline. A failed answer is never shown.

**Why.** The brief forbids invented budgets, buyers, competitors and probabilities. A check that runs every time is stronger than an instruction to a model.

**Would change it.** A model can be added later for wording only, behind the same verifier.

## 2026-12-02 · Research units, proposed allowance, no price change

**Call.** 1 unit for a normal question, 2 with a live site check, 0 for cached, unanswerable, clarifying or failed answers. 20 a month on paid plans and 5 on a trial (Rishon, 2026-12-02; proposed was 40 and 10). Prices and existing plans are unchanged.

**Why.** It bounds the cost of live lookups and gives a usage number to price against later. Charging nothing for "the public record doesn't say" keeps the honest answer free.

**Would change it.** Real usage after a month: members hitting the cap often, or never using it.

## 2026-12-02 · Generated answers never become source facts

**Call.** Answers live in `intel_answers`, scoped to the asking organization. They are never written back into records, projects or links, and are never shown to another company. The cache key includes the organization.

**Why.** It is required by the brief, and it prevents one member's strategy from leaking into another's answer.
