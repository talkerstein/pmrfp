# PMRFP growth plan

Started Nov 30, 2026. Living file: update it whenever a step closes or a number changes.

Goal: **$200 CAD in monthly recurring revenue by Dec 31, 2026.**
Trade Pro is $29/month or $249/year in Canada (`src/lib/markets.ts`). Seven monthly subscribers make $203. Annual plans count as $20.75 a month each.

Tags: ✅ checked tonight · 🟡 likely, from an earlier check · ❓ not known.

---

## 1. Where things stand (Nov 30, evening)

| Fact | Source | Tag |
|---|---|---|
| 2 paying subscriptions on the "PMRFP" Stripe account | Stripe check, Nov 19 | 🟡 not rechecked tonight; plan types ❓ |
| The board shows **53 open Canadian commercial RFPs** | pmrfp.com, after the 8:24 PM deploy | ✅ |
| Quebec: **3** open listings, while SEAO lists about **243** matching open calls | sitemap (3 `-qc-` of 1,815 RFP URLs); 20 sampled open SEAO calls return 404; Dev's dry run matched 243 | ✅ |
| 1,942 City of Toronto supplier pages are live, each with "Claim a free profile" and "Get alerts with Pro ($29/mo)" | sitemap and page code | ✅ |
| Open-tender feeds in Canada: City of Toronto, Quebec (SEAO), Yukon, federal (CanadaBuys, by admin upload only) | `src/lib/tenders/sources.ts` | ✅ |
| No Nova Scotia open-tender feed (we only have NS contract awards) | same file | ✅ |
| Daily imports: Dev says the timers run and return 200, but the board did not grow | Dev's reply, Nov 30 | ✅ reply; cause 🟡 (see Appendix A) |

**The main problem was thin supply, not marketing.** The product people would pay for is a board full of open work in their trade. On Nov 30 it had 53 open Canadian listings, and Quebec, our biggest source, showed about 1% of its open calls.

**Update, Dec 1, 1:15 AM: the board shows 525 open listings ✅.**
- Dev ran the importer by hand against the live database: 992 new listings (459 of them open) and 13 SEAO tenders reopened.
- Two things had held Quebec back:
  - The D1 part of the reopen fix never matched an archived row (see the correction in section 2).
  - The server's SEAO file list was stale. Dev refreshed it from the official weekly downloads.
- The 200-listing gate in section 3 is met.

---

## 2. Changed tonight

**Archived tenders now come back when the buyer still lists them as open** (`src/lib/tenders/sync.ts`, `src/lib/tenders/d1-sync.ts`).

- **Bug:** the sync never touched a listing once it was archived. One short download, or one stale SEAO file list, archived hundreds of open Quebec calls, and they never returned.
- **Fix:** if the buyer's open feed lists the same notice again with a future closing date, the listing goes back on the board.
  - Not reopened: closed history, a past closing date, or a notice already published under another listing.
- **Effect:** on the first real run after deploy, roughly 228 Quebec listings should return 🟡 (243 matched in Dev's dry run, minus the 15 it proposed to insert). Dry runs now report `wouldReopen`.
- **Tests:** `src/lib/tenders/reopen.test.ts` (5 new). Typecheck passes. The full suite has 3,390 passing and 12 failing; the 12 are in four `test/d1-api/capture*` database-migration files this change does not touch 🟡 (not rerun on master).
- **Status:** merged Nov 30 as PR 231 (deployed 9:50 PM).

**Correction, Dec 1.** Two things above were wrong:
- **The live database part did nothing.** Its update still required the row to be published, so it could never match an archived row. The test covered only the Supabase path. Dev fixed it in 0b20461 with a D1 test.
- **The "~228 Quebec listings" estimate was wrong.** It was inferred from dry-run totals, not checked in the database. Only 13 SEAO rows were archived and open; the big Quebec gain came from the refreshed SEAO file list.

**Also fixed (PR 232):** Feed Health counted every write twice.
- **Cause:** D1 reports its change count from `sqlite3_total_changes()`, which also counts the board-revision trigger's write.
- **Effect:** Dec 1 showed 1,984 SEAO inserts for 992 real ones, and 8 archives for 4.
- **Fix:** each counted statement writes at most one row, so the count per statement is capped at 1. Test: `test/d1-api/tender-sync-counts.test.ts`.

---

## 3. Plan for the first 8 paying subscribers

Each step names who does it. Nothing is sent or charged without Rishon's "send" for that item.

| # | When | Step | Who | Gate |
|---|---|---|---|---|
| 1 | Dec 1 | ~~Ship the reopen fix~~ Done: PR 231 merged Nov 30 | Rishon | done |
| 2 | Dec 1-2 | ~~Dev confirms the imports write to the live database~~ Done: they do (Dev, Dec 1) | Dev | done |
| 3 | Dec 2 | ~~Count open Canadian listings. **Go when 200+ are open**~~ Done: 525 open, Dec 1 1:15 AM ✅. Recheck after Dev watches the 7 AM run | Claude | done |
| 3b | **Before any send** | (a) **Alert emails are paused** (all 13 timers, Dev Dec 1). Pro is sold as alerts, so a new subscriber gets none until Rishon says `alerts`. (b) **pmrfp.com/ontario says "0 open"** (cached) while open Toronto tenders exist; every supplier page's main button goes there. (c) Supplier-page award counts include repeated rows | Rishon (a), Dev (b), Claude (c) | blockers |
| 4 | Dec 2-3 | ~~Look up a public business inbox for the 15 High Toronto prospects~~ Done Dec 1: only 2 clean role inboxes (Triumph Roofing, IPAC Paving), 2 contact forms, 11 with no confident website match. Drafts in the vault (`Ventures/PMRFP outreach batch 1 2026-12-01.md`). Small firms rarely publish an inbox, so batch 2 needs the phone or a contact form | Claude | done |
| 5 | Dec 3-12 | Send Email A to those 15 from info@pmrfp.com, at most 5 a day; follow up once on day 5 | Claude drafts | Rishon's "send" per batch |
| 6 | Dec 3 | Nudge existing free trade accounts to Pro (Email C). Count and list them first ❓ (Nov 2 audit: 17 real or unclear of 31 signups) | Claude drafts | "send" |
| 7 | Dec 8 | Read results: replies, `/toronto-contracts/*` → sign-up clicks (Clarity), new Pro subscriptions (Stripe) | Claude | none |
| 8 | Dec 10+ | Second Toronto batch: walk the 1,942 supplier pages for small trades with a 2026 award (same filter as the CSV) | Claude | "send" |

**Honest math.** There is no reply-rate history for this offer, so these are planning guesses, not data:
- 15 warm emails might give 2-4 replies and 0-2 subscriptions.
- Reaching 8 needs about 60-100 targeted contacts plus the upgrade nudge.
- The second Toronto batch (step 8) is where most of the volume comes from.

---

## 4. Revenue roadmap, highest value first

1. **Fill the board** (supply), in this order:
   - the reopen fix (built, waiting on "ship");
   - Dev's import check;
   - PEI and CanadaBuys permissions (drafts in `briefs/outreach/2026-11-30-tender-permission-queue.json`, unsent);
   - an Ontario municipal feed beyond Toronto.
2. **Turn award pages into accounts.** The 1,942 Toronto supplier pages are the warmest asset we have: each is a company's own public record, with a claim button. Measure page views to claims to Pro before building more.
3. **Warm outreach to recent winners** (section 3). The data is public, the hook is their own page, and the volume is small and personal.
4. **Upgrade existing free trade accounts.** These are the cheapest conversions, but we need the list first.
5. **Nova Scotia** waits for an NS open-tender source. Pitching NS trades "alerts" today would promise work we don't carry.
6. **Fix duplicate rows on supplier pages.** Triumph Roofing's page shows the Jun 18, 2024 award twice and the Feb 5, 2019 award three times. That reads as sloppy to the exact company we're pitching. Fix it before batch 2.

---

## 5. Prospect pipeline

File: `briefs/outreach/2026-11-30-award-winner-prospects.csv`. Prospect CSVs are git-ignored on purpose, so the vault copy is the durable one: `D:\Claude\TCG-Brain\Ventures\PMRFP prospects 2026-11-30.csv`.

Built from public award data only (City of Toronto awarded contracts; Nova Scotia awards, Open Government Licence). **No contacts collected; nothing is fabricated.**

| Fit | Count | Meaning |
|---|---|---|
| High | 15 | Toronto building trades, small or mid-size, won City work in the last 12 months; 13 have a live PMRFP page (checked ✅) |
| Medium | 1 | Toronto, cleaning/pressure washing |
| Hold | 28 | Nova Scotia trades: real repeat winners, but we carry no NS open tenders yet |
| Low | 4 | Large national firms; skip |

---

## 6. Outreach drafts (not sent)

Rules for every message:
- Send from info@pmrfp.com.
- Use only an address the business publishes for general contact, with no "no solicitations" notice.
- Include the sender's name, PMRFP's mailing address and a one-line opt-out (Canada's anti-spam law, CASL 🟡; not legal advice).
- One follow-up at most.
- Never claim work went through PMRFP.

**Email A: Toronto contract winner**

> Subject: {Company}'s City of Toronto contract record
>
> Hi,
>
> PMRFP keeps a public page for every City of Toronto contract winner, so trades can see who wins which work. {Company} has one: {pmrfp_page}. It shows {N} City awards, most recently {month year} with {division}.
>
> Two ways it can help you:
> 1. Claim the page (free). Property managers who look you up then see your trades and contact details next to that record.
> 2. Trade Pro ($29/month or $249/year) emails you new City of Toronto tenders and property-manager RFPs in {trade} as they're posted.
>
> If you'd rather not hear from us, reply "stop" and you won't.
>
> {Sender name}, PMRFP · info@pmrfp.com · {mailing address}

**Follow-up (day 5, same thread)**

> Quick follow-up in case this got buried. Your page is at {pmrfp_page}, and claiming it takes about two minutes. Reply "stop" and I won't write again.

**Email C: existing free trade account**

> Subject: {N} new {trade} jobs this week on PMRFP
>
> Hi {first name},
>
> You set up a free PMRFP profile in {month}. This week the board has {N} open {trade} tenders and RFPs in {province}. Pro sends them to your inbox as they're posted, for $29/month or $249/year: {upgrade link}.
>
> Manage your emails: {preferences link}

Fill `{N}` from the live board on the day you send. Never guess it.

---

## 7. Competition and how PMRFP is different

Prices below are **not verified tonight ❓**; check each site before quoting one.

| Option | What a trade gets | Where PMRFP is different |
|---|---|---|
| CanadaBuys (federal) | Free federal tenders | Federal only; no private property-manager work |
| SEAO (Quebec) | Official Quebec tenders, in French | PMRFP shows SEAO building calls in English and filters them by trade |
| City and municipal portals (Toronto's portal, bids&tenders sites) | Free, one buyer each | Trades must watch many portals; PMRFP puts them in one feed |
| MERX, Biddingo, ConstructConnect | Paid tender aggregators | Broad and construction-heavy. PMRFP adds private property-manager RFPs and each winner's public contract record. Price comparison ❓ |

**Positioning to test, one sentence:** "Every public building tender and property-manager RFP in your trade, in one email, plus the record of who wins them."

**Risk:** the free portals are the real competitor. PMRFP wins only if the feed is complete, so supply comes first (roadmap item 1).

---

## 8. Open items

- [x] "ship" the reopen-fix pull request (PR 231, merged Nov 30)
- [x] Dev: import checks (done Dec 1, see Appendix A)
- [ ] The RFP expiry sweep reports its "expired" count the same doubled way (`src/lib/d1/rfp-expiry.ts`; it updates many rows at once, so it needs `RETURNING id` rather than a cap). Report figure only
- [ ] Dev's question: a supported, machine-readable SEAO file index or a contact for permitted automated access. The Données Québec draft in the permission queue is the closest thing; it stays on hold
- [ ] Recheck Stripe (count and plan type of paying subscribers) before quoting MRR
- [ ] Funnel walkthrough not done tonight: `/pricing` → sign-up → checkout as a trade, on a phone
- [ ] Duplicate award rows on supplier pages
- [ ] Mark SaskTenders sent in `briefs/outreach/2026-11-30-tender-permission-queue.json` (sent Nov 30, 9:04 PM)
- [ ] Second Toronto prospect batch from the supplier pages

---

## Appendix A: why the scheduled imports may not show up on the board

**Resolved Dec 1** (Dev's reply).
- **Writes:** the timers were writing to the live database (D1) all along, so cause 2 below is ruled out ✅.
- **Real causes:**
  - The D1 reopen update required status "published", so it never matched an archived row.
  - The server could not read the SEAO index, and its backup file links were stale.
- Dev fixed both and ran the importer by hand: 525 open listings.

What follows is the Nov 30 diagnosis, kept for the record.

Dev reports the timers ran and returned 200, yet the board did not grow. Two causes, one confirmed in code:

**1. Archived listings never came back** ✅ in code; fixed by this pull request. Evidence:
- Dev's dry run matched 243 SEAO calls but proposed only 15 inserts.
- The rest already existed, archived.

**2. The jobs may write to the wrong database** 🟡.
- **Writes:** the tender jobs write to the live database (D1) only when `PMRFP_VPS_CUSTOMER_ENGINE=d1`; otherwise they write to the Supabase backup copy and still return 200.
- **Reads:** the site reads D1 when `PMRFP_VPS_LIVE_AUTH` is on.
- These are separate switches, so a container with only the second set would show exactly this.

Checks for Dev:
1. `docker exec pmrfp-native-auth-candidate-1 printenv PMRFP_VPS_CUSTOMER_ENGINE PMRFP_VPS_LIVE_AUTH`
2. `systemctl cat pmrfp-cron-public-tenders.service` (confirm it targets that container and port 4323)
3. `journalctl -u pmrfp-cron-public-tenders --since today` (the 12:00 UTC `PMRFP cron HTTP …` line, with its inserted/refreshed/archived counts)
4. In D1: `SELECT count(*) FROM feed_health;` after the next 7 AM run. Zero means nothing wrote to D1.

The timer exits 0 on any 200, even when a source failed. Read the counts in the log line, not just the status.
