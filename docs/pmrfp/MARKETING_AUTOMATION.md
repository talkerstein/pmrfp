# Marketing automation

Written December 6, 2026. Rule: **no campaign, digest or outreach email is sent without the founder's
explicit yes for that item.** Scheduled jobs count as sends.

## Email types

| Type | Examples | Consent basis | Status |
|---|---|---|---|
| Transactional | Sign-up and sign-in links, password reset, alert box confirmation, Stripe receipts | Requested by the person | On |
| Internal | New registration lead email to info@, admin weekly numbers | Internal | Registration emails on since PR 226 (first one not yet confirmed); admin weekly ❓ |
| Lifecycle | Welcome, sign-up rescue, trial and badge emails | Account holder | Off (job and flag) |
| Digests and alerts | Free weekly email, weekly tender digest, daily Pro alerts, saved-tender changes | Double opt-in (alert box) or account settings | Daily Pro alerts and saved-tender changes approved Dec 3 (timer state ❓); the weekly emails are off |
| Outreach | Emails to contract winners, property-manager invites | Approved batch by batch, sent from info@ | Manual; last batch Dec 5 |

## Consent and anti-spam (Canada's CASL and similar rules)

- The alert box uses double opt-in: a `pending` row in `digest_subscribers`, a confirmation email, then
  `active` after the click. Consent version and time are stored.
- Suppressed addresses (`email_suppressions`) are skipped by every job.
- Unsubscribe links are signed (`UNSUBSCRIBE_SECRET`).
- Sender: "R. Talkar · PMRFP" at info@pmrfp.com.
- Before any new campaign, check the footer has the sender's identity, a working unsubscribe and the
  required mailing information. Legal questions go to counsel, not to an AI session.

## Test mode (how to see an email before anyone gets it)

- **Lifecycle emails:** `/admin/lifecycle` previews every template in English, French and Spanish with
  sample data.
- **Weekly digest:** `/api/cron/weekly-digest?dry=1` (cron secret required) previews a run without
  sending. `/admin/weekly-email` shows subscribers and the switch state. Note: that page's help text still
  says "Set it to 1 in Vercel"; Vercel is gone, and the switch now lives in the VPS environment (Dev).
- **New campaigns:** drafted as files or Gmail drafts first, never sent from a script without approval.

## Turning on the free weekly email (the alert box promises it)

People who join the alert box today get only the confirmation email, because the weekly job is off.
To keep that promise:
1. Founder reviews a dry-run preview.
2. Founder says yes for `weekly-digest`.
3. Dev sets `WEEKLY_DIGEST_ENABLED` (and checks `UNSUBSCRIBE_SECRET` and SMTP) and enables the timer.
4. Check the first Tuesday send in `lifecycle_sends` and the admin page.

The same steps apply to `lifecycle` (the welcome email).
