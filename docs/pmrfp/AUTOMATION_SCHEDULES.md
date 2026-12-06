# Automation schedules

Written December 6, 2026. The job list is the `crons` array in `vercel.json` (38 entries; the file name
is historical). On the VPS, `deploy/vps/render-cron-units.mjs` turns each entry into a systemd timer that
calls the app with the cron secret. Times below are as written in `vercel.json`.

Which timers are enabled is decided on the server by Dev's team, following
`docs/data-refresh/DEV-SWITCH-ON.md`. **Customer emails stay off until the founder approves each job.**

## Data imports and refreshes (on since Nov 30 to Dec 1; check `/admin/feed-health`)

| Job | Schedule | Does |
|---|---|---|
| `public-tenders` | daily 12:00 | Canadian open tenders (also posts a forum thread per new tender unless `FORUM_AUTO_THREADS=0`) |
| `canada-local-tenders` | daily 12:48 | Canadian municipal sources |
| `periscope-tenders` | daily 12:45 | Periscope-hosted buyers |
| `sc-tenders`, `us-tenders`, `us-state-tenders`, `us-local-tenders`, `unc-system-tenders` | daily 12:15 to 12:42 | US sources (US board only) |
| `closed-tenders` | Mondays 11:00 | Marks closed tenders |
| `project-intel` | 11:25 and 23:25 daily | Toronto tenders and awards into project pages |
| `major-projects`, `/funding`, `/local`, `/corridor` | Sundays 09:26 to 10:11 | Major projects tracker |
| `award-history/weekly`, `/monthly`, `/federal` | Mon 10:05; 3rd and 5th of the month | Contract award history |
| `open-data/weekly`, `/monthly` | Mon 10:15; 2nd of the month | Permit and open data |
| `site-tracking-purge` | Sundays 08:40 | Deletes first-party tracking older than 13 months |

## Customer and admin emails (each needs the founder's yes)

Dev switched off all 13 email timers on Nov 30. On Dec 3 the founder said yes to `rfp-alerts`,
`saved-rfp-alerts` and `admin-weekly`, and Dev was asked to dry-run and turn them on; whether those timers
run now is ❓ (check with Dev or the job logs). Every other email job below is still waiting for a yes.

| Job | Schedule | Sends | Extra switch |
|---|---|---|---|
| `lifecycle` | hourly at :33 | Welcome, sign-up rescue (2 h, 1 day, 3 days), trial and badge emails | `LIFECYCLE_EMAILS_ENABLED` |
| `weekly-digest` | Tuesdays 14:05 to 14:50 | The free weekly email promised by the alert box | `WEEKLY_DIGEST_ENABLED`, `UNSUBSCRIBE_SECRET` |
| `tender-digest` | Mondays 13:30 | Weekly email for signed-in free members | |
| `rfp-alerts` | daily 13:00 | Daily matched tenders for Pro members | |
| `saved-rfp-alerts` | daily 13:52 | Changes to saved tenders | |
| `rfp-expiry` | daily 14:00 | Notices when a posted RFP expires | |
| `lead-alerts` | daily 14:20 | Leads for members | `LEAD_ALERTS_ENABLED` |
| `pm-job-alerts` | hourly at :27 | Property-manager jobs to trades | `PM_JOB_ALERTS_ENABLED` |
| `buyer-follow-alerts` | hourly at :17 | New work from followed buyers | `BUYER_FOLLOW_ALERTS_ENABLED` |
| `insights-brief` | Mondays 13:40 | Market insights | `INSIGHTS_EMAIL_ENABLED` |
| `vendor-cert-reminders` | daily 13:12 | Insurance and certificate reminders | |
| `contract-renewals` | daily 13:18 | Contract renewal reminders | |
| `admin-weekly` | Mondays 12:50 | Internal weekly numbers to info@ | Status ❓ |

All 13 have a working D1 path (checked in code, Dec 6). The ones still off are off by choice, not because
they are broken.

## Outside services (each needs its own yes)

| Job | Schedule | Why it needs approval |
|---|---|---|
| `bid-checks` | every 15 minutes | Calls a paid AI API |
| `indexnow` | daily 13:45 | Pings search engines |
| `karma`, `link-signals`, `forum-recurring` | daily | Touch public pages or outside services |

## Off-server routines (scheduled tasks on the founder's computer)

- `pmrfp-daily-money-loop`, weekdays 8:45 AM Toronto: drafts the day's money actions; sends nothing.
- `pmrfp-daily-fb-videos`, Sunday to Friday 9:30 AM: Facebook group videos (kept on by the founder, Dec 2).
- `pmrfp-major-projects-monitor`, Mondays 7:00 AM.
- The weekly PMRFP specialist brief. The founder's True North page lists the current set.

## The Dec 6 brief's cadences, mapped

- Every 15 minutes: only `bid-checks` (paid, off).
- Hourly: `lifecycle`, `pm-job-alerts`, `buyer-follow-alerts` (all email, off).
- Daily: imports, alerts, reminders, outside services.
- Weekly: digests, admin email, major projects, award and open data, insights, tracking purge.
- Monthly: award history and open data.
- Self-improvement review: not automated on the server. The founder's weekly review and the parked agent
  system (Dec 22 test) cover it.
