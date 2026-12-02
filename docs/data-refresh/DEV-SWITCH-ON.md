# DRAFT for Dev: switch the daily data refreshes back on (2026-11-29)

Not sent. Rishon sends it after he says `ship` for this PR. Run every step on
the VPS, as root, after the release with this PR is live on pmrfp.com.
Nothing here sends email or posts anywhere except as noted in step 7.

## 0. What this release adds

- One row per feed in a new D1 table `feed_health`: last run, last success, rows seen/added/updated/removed, last error. The admin page is `/admin/feed-health`.
- Safety: if a contractor list or the Toronto pipeline refresh would delete more rows than it keeps, it keeps the old rows. A D1 failure partway through a tender run now returns 503 with what was written, and the next run resumes.
- `deploy/vps/render-cron-units.mjs` has no defaults any more. It needs the live container and port.
- Each timer run logs one line: `PMRFP cron HTTP <status> {"inserted":…,"refreshed":…,"archived":…,"health":"recorded"}`.

## 1. Apply the table (once, additive)

```sh
npx wrangler d1 execute pmrfp-app-production-candidate --remote --file deploy/vps/feed-health.sql
```

Check: `SELECT count(*) FROM feed_health;` returns 0. Rollback: `DROP TABLE feed_health;` (nothing else reads it). The importers work before the table exists; they just record nothing.

## 2. Confirm the live container, flags and secret

```sh
docker ps --format '{{.Names}}  {{.Ports}}  {{.Status}}'
C=<the pmrfp.com app container, the one serving port 4323>
docker exec "$C" sh -c 'echo ENGINE=$PMRFP_VPS_CUSTOMER_ENGINE LIVE_AUTH=$PMRFP_VPS_LIVE_AUTH; test -n "$CRON_SECRET" && echo CRON_SECRET=set || echo CRON_SECRET=MISSING'
```

Expect `ENGINE=d1 LIVE_AUTH=enabled CRON_SECRET=set`. If the secret is missing, add it to `/opt/pmrfp/canonical/secrets/production-cron.env` and recreate the container.

## 3. Look at the timers that are there now

```sh
systemctl list-timers 'pmrfp-cron-*' --all
systemctl cat pmrfp-cron-public-tenders.service | grep ExecStart
```

If `ExecStart` names `pmrfp-vps-app-1` or port `4320`, the units point at the retired rehearsal app. Disable them all before step 5:

```sh
systemctl disable --now $(systemctl list-unit-files 'pmrfp-cron-*.timer' --no-legend | awk '{print $1}')
```

## 4. Dry-run each import once by hand (writes nothing)

```sh
for p in public-tenders canada-local-tenders us-tenders sc-tenders us-state-tenders us-local-tenders unc-system-tenders periscope-tenders; do
  docker exec "$C" node -e 'fetch("http://127.0.0.1:4323/api/cron/"+process.argv[1]+"?dry=1",{headers:{authorization:"Bearer "+process.env.CRON_SECRET,host:"pmrfp.com","x-forwarded-host":"pmrfp.com","x-forwarded-proto":"https","x-forwarded-port":"443"},signal:AbortSignal.timeout(600000)}).then(r=>r.json().then(b=>console.log(process.argv[1],r.status,JSON.stringify({failed:b.failed,matched:b.matched,wouldInsert:b.wouldInsert,wouldRefresh:b.wouldRefresh,wouldArchive:b.wouldArchive}))))' "$p"
done
```

Each line should show `200`, an empty or short `failed` list, and sane `matched` counts. A source listed in `failed` cannot be reached from the VPS. Send Rishon that line before enabling its job.

Weekly and monthly jobs take the same `?dry=1`: `open-data/weekly`, `open-data/monthly`, `major-projects`, `major-projects/funding`, `major-projects/local`, `major-projects/corridor`. The award-history jobs accept `?dry=1` too, but they download large files (USAspending zips, the ~640 MB federal contracts CSV), so dry-run them once at a quiet hour.

## 5. Render the import timers only

```sh
cd /path/to/the/release   # it holds deploy/vps and vercel.json
PMRFP_CRON_CONTAINER="$C" PMRFP_CRON_PORT=4323 node deploy/vps/render-cron-units.mjs /tmp/pmrfp-import-units \
  /api/cron/public-tenders /api/cron/canada-local-tenders /api/cron/closed-tenders \
  /api/cron/us-tenders /api/cron/sc-tenders /api/cron/us-state-tenders /api/cron/us-local-tenders \
  /api/cron/unc-system-tenders /api/cron/periscope-tenders \
  /api/cron/award-history/weekly /api/cron/award-history/monthly /api/cron/award-history/federal \
  /api/cron/open-data/weekly /api/cron/open-data/monthly \
  /api/cron/major-projects /api/cron/major-projects/funding /api/cron/major-projects/local /api/cron/major-projects/corridor \
  /api/cron/site-tracking-purge
install -m 0644 /tmp/pmrfp-import-units/* /etc/systemd/system/
systemctl daemon-reload
```

That is 19 units: 18 imports plus the weekly site-tracking purge (housekeeping, no email).

## 6. Enable them

```sh
systemctl enable --now $(ls /tmp/pmrfp-import-units/*.timer | xargs -n1 basename)
systemctl list-timers 'pmrfp-cron-*'
```

To try one job right away instead of waiting for its time:

```sh
systemctl start pmrfp-cron-canada-local-tenders.service
journalctl -u pmrfp-cron-canada-local-tenders --since '10 min ago' | grep 'PMRFP cron HTTP'
```

## 7. Not in this step (each needs its own yes)

- **Customer emails and alerts:** `rfp-alerts`, `saved-rfp-alerts`, `tender-digest`, `weekly-digest`, `lead-alerts`, `pm-job-alerts`, `buyer-follow-alerts`, `lifecycle`, `vendor-cert-reminders`, `contract-renewals`, `rfp-expiry` (sends notices), `admin-weekly`, `insights-brief`. These send email, so they wait for Rishon's yes on a separate list.
- **Outside services:** `indexnow` (pings search engines), `bid-checks` (Gemini, **paid**, only with Rishon's approval of the spend), `karma`, `link-signals`, `forum-recurring`.
- **Forum auto-threads:** `public-tenders` already posts one "PMRFP Board" forum thread per new tender. To import without posting, set `FORUM_AUTO_THREADS=0` in the app env.

## 8. Check after the first day

```sh
journalctl -u 'pmrfp-cron-*' --since today | grep 'PMRFP cron HTTP'
npx wrangler d1 execute pmrfp-app-production-candidate --remote --command \
  "SELECT feed, job, last_status, last_success_at, rows_added, rows_updated, rows_removed, consecutive_failures, last_error FROM feed_health ORDER BY country, job, feed"
```

Or open `https://pmrfp.com/admin/feed-health` as an admin. Every daily feed should show a run today. `skipped` is expected for the CanadaBuys feeds, SaskTenders, Nanaimo and Muskoka: they are switched off on purpose.

## Rollback

`systemctl disable --now pmrfp-cron-<job>.timer` stops one job. Imports never delete tender, award or project rows. Archived tenders come back the next time their source lists them.
