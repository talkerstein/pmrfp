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

**The main problem is thin supply, not marketing.** The product people would pay for is a board full of open work in their trade. Tonight it has 53 open Canadian listings, and Quebec, our biggest source, shows about 1% of its open calls. Selling alerts into a near-empty board would burn the warm leads we have.

---

## 2. Changed tonight

**Archived tenders now come back when the buyer still lists them as open** (`src/lib/tenders/sync.ts`, `src/lib/tenders/d1-sync.ts`).

- **Bug:** the sync never touched a listing once it was archived. One short download, or one stale SEAO file list, archived hundreds of open Quebec calls, and they never returned.
- **Fix:** if the buyer's open feed lists the same notice again with a future closing date, the listing goes back on the board.
  - Not reopened: closed history, a past closing date, or a notice already published under another listing.
- **Effect:** on the first real run after deploy, roughly 228 Quebec listings should return 🟡 (243 matched in Dev's dry run, minus the 15 it proposed to insert). Dry runs now report `wouldReopen`.
- **Tests:** `src/lib/tenders/reopen.test.ts` (5 new). Typecheck passes. The full suite has 3,390 passing and 12 failing; the 12 are in four `test/d1-api/capture*` database-migration files this change does not touch 🟡 (not rerun on master).
- **Status:** a pull request, **not merged**. Merging deploys pmrfp.com, so it waits for Rishon's "ship".

---

## 3. Plan for the first 8 paying subscribers

Each step names who does it. Nothing is sent or charged without Rishon's "send" for that item.

| # | When | Step | Who | Gate |
|---|---|---|---|---|
| 1 | Dec 1 | Ship the reopen fix | Rishon says "ship" | his OK |
| 2 | Dec 1-2 | Dev confirms the tender imports write to the live database (D1), not the Supabase backup copy (Appendix A has the 4 checks) | Dev | Rishon forwards |
| 3 | Dec 2 | Count open Canadian listings again. **Go when 200+ are open** and Quebec is back | Claude | none |
| 4 | Dec 2-3 | Look up a public business inbox (website "contact" address, not a person's) for the 15 **High** Toronto prospects | Claude | none |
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

- [ ] "ship" the reopen-fix pull request (Rishon)
- [ ] Dev: the four import checks in Appendix A
- [ ] Recheck Stripe (count and plan type of paying subscribers) before quoting MRR
- [ ] Funnel walkthrough not done tonight: `/pricing` → sign-up → checkout as a trade, on a phone
- [ ] Duplicate award rows on supplier pages
- [ ] Mark SaskTenders sent in `briefs/outreach/2026-11-30-tender-permission-queue.json` (sent Nov 30, 9:04 PM)
- [ ] Second Toronto prospect batch from the supplier pages

---

## Appendix A: why the scheduled imports may not show up on the board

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
