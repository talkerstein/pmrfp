# Release runbook

Nothing in this file has been run. A push to `master` deploys pmrfp.com on the VPS, so every step below waits for Rishon's go-ahead.

## What ships

- Code only. **No database change.** `users_profile.full_name` already exists in D1 and Supabase; the worker now fills it at onboarding.
- The worker code runs inside the web process (`src/lib/d1/vps-customer.ts`), so the web app and the worker change in one deploy. There is no window where one is new and the other old.
- One new, optional environment variable.

## Environment variables

| Name | New? | Default | Effect |
|---|---|---|---|
| `PMRFP_LEAD_ALERTS` | New | on (unset) | `off` stops the admin lead email. Nothing else changes. |
| `SIGNUP_ALERT_EMAIL` | Existing | Rishon's TCG inbox | Who receives the lead email. Check it on the VPS before deploy. |
| `PMRFP_SMTP_ENABLED`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL` | Existing | as set | Mail transport, unchanged |
| `NEXT_PUBLIC_SITE_URL` | Existing | `https://pmrfp.com` | Base of the link in the email |

No secret values belong in this file or in the repo.

## Before merging

1. Read the diff of `claude/registration-lead-intel` against `master`.
2. Ask Dev to confirm `SIGNUP_ALERT_EMAIL` on the VPS. Optional: set `PMRFP_LEAD_ALERTS=off` on the VPS first to ship the name field and admin page without emails, then switch it on.
3. Run `npx vitest run`. Expect only the 12 known `capture-*` / `incremental-capture` failures.

## After deploy (smoke test, about 10 minutes)

1. Open `/en/onboarding` signed out: it should send you to sign in (unchanged).
2. Create one test account with an address you control, finish onboarding with a made-up company and one trade. Check:
   - you land on the dashboard without delay;
   - one lead email arrives at `SIGNUP_ALERT_EMAIL`, with the name, company, trade, region, "verified" and an "Open this lead" button;
   - the button opens `/admin/users/{that id}`;
   - submitting onboarding again (back button, resubmit) sends no second email.
3. Delete or suspend the test account from the admin panel.

## Rollback

- **Emails only:** set `PMRFP_LEAD_ALERTS=off` on the VPS and restart the web process. The name field and admin page stay.
- **Everything:** revert the merge commit on `master` and push (this redeploys). No data needs undoing: names written to `full_name` are harmless to the old code, which already reads that column.

## Known limits at release

See `BACKLOG.md`: no durable outbox yet (a crash between the onboarding write and the send loses that one email), no re-qualification after later profile edits, no pending digest, no welcome email or CRM sync on the native path.
