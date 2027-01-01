# Project Authority 01: what PMRFP already has (Dec 31, 2026)

Audit of the code at `30de1c2f` plus a small number of public page reads. Nothing in production was changed.
Tags: ✅ seen in code or live · 🟡 likely · ❓ not checked.

## The short answer

Nearly every page family in the brief exists already. The brief's ceiling is 250 new pages; the sitemap read on Dec 31 held 8,905 URLs, 452 of them English trade × place pages. ✅ So the first slice does not add pages. It makes the pages people already land on truthful, and keeps the repeated ones out of search.

## How it is built

| Part | What it is |
|---|---|
| Web | Next.js 16 app router, React 19, TypeScript, English / French / Spanish |
| Database | Cloudflare D1, reached from the VPS. Supabase is a recovery copy, not read live |
| Hosting | One VPS behind nginx. A merge to `master` deploys (see `deploy/vps/GITHUB.md`) |
| Imports | `/api/cron/*` routes run by systemd timers, listed in `vercel.json` and `src/lib/feeds/schedule.ts` |
| Sign-in | Own D1 sign-in with sessions; roles checked on the server |
| Billing | Stripe webhooks, signed and replay-limited, written by a separate D1 writer. Not touched by this work |

## Page families

| Brief family | Where it is today | State |
|---|---|---|
| Trade × region | `/trades/[category]/[city]` | Live. Opens with 2 companies or 3 tenders, otherwise 404 |
| Trade and region hubs | `/trades/[category]`, `/regions/[slug]`, `/ontario`, `/alberta` | Live |
| Buyer pages | `/buyers`, `/buyers/[province]`, `/buyers/[province]/[slug]` | Live |
| Company profiles | `/directory/[slug]`, `/contract-winners/[slug]`, `/toronto-contracts/[slug]` | Live, thin ones noindexed |
| RFP templates | `/rfp-templates/[slug]`, `/cost-guides/[slug]` | Live |
| Research | `/insights`, `/benchmarks`, `/reports/*`, `/building-permits`, `/major-projects` | Live |
| Tender detail | `/rfps/[slug]` | Live. Closed tenders are noindexed and leave the sitemap |
| Alerts | Weekly email sign-up, daily match email for members, saved tenders | Built. Which jobs are on is a server setting ❓ |

## Sources

The full list is [source-registry.json](source-registry.json), built from the importers' own lists by `src/lib/feeds/source-registry.ts`. A test fails when a scheduled source has no entry.

Licences a person still has to confirm are the entries with `"licenceChecked": false`. The background is in [COST-AND-LICENCES.md](../data-refresh/COST-AND-LICENCES.md).

## What already works and should not be rebuilt

- One sync for every tender feed. The same notice twice gives one record; a short or failed download closes nothing. ✅ (`test/d1-api/feed-health.test.ts`)
- Deadline extensions are logged and shown on the page. ✅
- One list decides translations, canonicals, hreflang and sitemap. ✅ (`src/i18n/translated.ts`)
- Public readers use fixed column lists and published status only. ✅ (`test/d1-api/board.test.ts`, `directory.test.ts`)
- Procurement notices are never marked up as job postings. ✅

## What was wrong

The audit found about 90 gaps. Each was re-checked by a second reviewer. The ones that mislead a visitor were fixed first; the rest are in [04-backlog.md](04-backlog.md).

## Not measured

- How many trade × place pages are repeats. They were not counted before release. After release, `/admin/search-pages` shows the real number.
- Whether the same tender arrives from two feeds.
- Live server settings, timers and Feed Health. These need server or admin access.
- Search Console by page.
