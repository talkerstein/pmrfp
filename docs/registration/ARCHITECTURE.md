# Registration and lead alert architecture

Date: 2026-11-29. Branch `claude/registration-lead-intel`.

## In one paragraph

A person signs up with an email and a trade, as before. Onboarding now asks for their name as well, next to the company name.
When onboarding finishes for the first time, the server re-reads the stored account and works out what kind of lead it is. It then sends the admin one email: qualified, needs review, or pending (with what is missing).
That email has the person's name, company, trades or product categories, regions, verification state, and a link to that one account at `/admin/users/{id}`. It has no referral P.S.
Nothing is sent for an account that was already set up, so old accounts never trigger an email.

## Lifecycle stages

| Stage | Meaning | Where it lives today |
|---|---|---|
| Registered | An account row exists | Native: auth `user` after the sign-up link is confirmed. Supabase: `auth.users`. |
| Verified | The email address is confirmed | Native: `user.emailVerified` (the worker refuses onboarding without it). Supabase: `email_confirmed_at`. |
| Qualified | Verified, has a person's name, finished onboarding, and has the fields its role needs | Derived by `qualifyLead` (`src/lib/registration/lead.ts`). Not stored. |
| Activated | First real use (a bid, a quote request, a profile view) | Not defined yet. See `BACKLOG.md`. |
| Monetized | A paid plan | Stripe subscription rows, unchanged by this branch. |

The first two are facts in the database. "Qualified" is computed from them each time it is needed, so it can never disagree with the stored account.

## The flow

```
sign-up page (email + trade chips)
  -> account created, email confirmed            [registered, verified]
  -> onboarding form: your name, company, trades, regions, province
       -> completeOnboardingAction (src/lib/auth/actions.ts)
            validates the name (personNameSchema)
            native: worker /v1/account/onboarding
                    writes full_name, org, categories, regions in one transition
                    returns alreadyComplete=false only to the request that made the change
            supabase: same writes; first completion is read from the session
       -> queueLeadAlert(userId)                 (only on the first completion)
            Next after(): runs after the response, even when the action redirects
       -> notifyOnboardedLead(userId)             (src/lib/registration/notify.ts)
            kill switch PMRFP_LEAD_ALERTS=off
            loadLeadRecord -> qualifyLead -> leadEmail -> sendAdminLead
```

## Modules

| File | Job |
|---|---|
| `src/lib/registration/person-name.ts` | One rule for a person's name: 2 to 120 characters, at least one letter, no email address or web link, no control characters. Used by the form action, the worker and the Google sign-in. |
| `src/lib/registration/lead.ts` | Pure code, no I/O. `LeadRecord`, `qualifyLead`, the labels, and `leadEmail`, which builds the subject, plain text and HTML from one view model. Every value is escaped and kept on one line. |
| `src/lib/registration/record.ts` | Server only. `loadLeadRecord` reads one account from D1 (live) or Supabase (fallback), optionally behind an active-admin check. |
| `src/lib/registration/notify.ts` | Server only. The kill switch, the per-process repeat guard, and `queueLeadAlert`. Never throws. |
| `src/lib/email/send.ts` | `sendAdminLead` and `adminLeadHtml` (no P.S.). `send()` now accepts a plain-text part. `sendAdminNewSignup` uses the same lead view. |
| `src/app/[lang]/admin/users/[id]/page.tsx` | The single-account admin page the email links to. Admin only, `noindex`, 404 for a malformed id. |
| `src/app/[lang]/admin/users/page.tsx` | Filters: role, setup finished or not, name missing. Each row links to its account page. |

## Sending once

- **Native (live):** the worker changes `onboarding_completed` from 0 to 1 inside a guarded write. Only the request that made that change gets `alreadyComplete: false`, so two tabs or a retry cannot both send. A worker answer without the flag counts as "already complete", so an older worker never causes a false email.
- **Supabase (fallback):** the check is `session.profile.onboarding_completed` before the update. Two requests within the same instant could both pass it. That path is not live, and the per-process guard catches a retry in the same process.
- **Historic accounts:** no migration is needed. The email fires only on the change to "set up", and accounts that are already set up never make that change again.
- **Not yet:** a durable outbox row keyed `lead.qualified:{user_id}`. It needs a D1 table, so it is a Dev item in `BACKLOG.md`.

## Failure behaviour

A mail or database failure never breaks onboarding. `notifyOnboardedLead` catches everything and logs one line, `[lead alert] unavailable`, with no personal data in it. The person still reaches their next page.

## Privacy

- The name is asked for "so we know who to talk to" and is not shown on the public listing (checked: `full_name` is not read by any public page).
- No name is derived from an email address. If no valid name exists, the email says "Not provided" and lists the name as missing.
- No home address, date of birth or government ID is collected. Phone stays optional.
- Committed tests use synthetic people and `example.com` addresses only.
