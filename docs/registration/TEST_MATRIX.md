# Test matrix

Run on 2026-11-29 on Windows, Node with Vitest 4.1.7. All data is synthetic (`example.com` addresses, made-up people and companies).

## Results

| Run | Files | Tests | Result |
|---|---|---|---|
| Registration and onboarding set (`test/unit/registration`, `signup-dropoff-actions`, `dedupe-actions`, `test/d1-api/customer-auth`) | 6 | 87 | 87 pass |
| Full suite (`npx vitest run`) | 281 (276 pass, 4 fail, 1 skipped) | 3,407 | 3,392 pass, 12 fail, 3 skipped |
| `npx tsc --noEmit` | | | 0 errors |
| ESLint on every changed file | | | 0 problems |
| `node scripts/check-db-grants.mjs` | | | pass |

The 12 failures are all in four `test/d1-api/capture-*` and `incremental-capture` files ("Reviewed queue functions changed"). They failed in the same way before this branch's first change and touch none of its files.

## New tests (25)

`test/unit/registration/lead.test.ts` (15)
- Real names are kept, including accents, apostrophes and non-Latin scripts.
- Spaces are collapsed. An email address, a web address, digits only or control characters are never accepted as a name.
- A verified, complete trade and a verified, complete supplier qualify.
- Complete but unverified stays pending. Verified but incomplete stays pending.
- An email address typed as a name never counts as a name.
- A listing held or rejected by the spam check goes to review, not qualified.
- A landlord qualifies without a company name, but not without a province.
- Browsing accounts and job seekers are not business leads.
- Synthetic trade lead email: name, company, trade, market, verified, exact link.
- Synthetic supplier lead email: product categories and sales markets, no installer wording.
- A pending account says so in the subject, lists what is missing, and links to the pending list.
- Typed values are escaped and the subject stays on one line.
- Very long Unicode names are capped without breaking a character.
- The HTML and text parts carry the same facts.
- The exact-record link is used only for a real id.

`test/unit/registration/onboarding-lead-alert.test.ts` (6), through the real server action on the native path
- The name goes to the worker and the lead email is asked for once.
- Not asked again when the account was already set up (second tab or retry).
- An older worker answer without the flag counts as already set up (no false email).
- An email address as a name is refused before anything is saved.
- A form opened before the name field existed still works.
- Nothing is sent when the worker fails.

`test/unit/registration/admin-lead-email.test.ts` (4), through the real `send.ts` and a mocked SMTP
- No referral P.S., a plain-text part, and the exact-record link.
- The account-created email is a labelled pending registration, never a lead.
- `adminLeadHtml` escapes typed values.
- The contact-request email (an injection that existed before this branch) is escaped.

## Extended tests

`test/d1-api/customer-auth.test.ts` (21 tests, 2 extended), against the real worker code and a local SQLite D1
- Onboarding: an email address as the name gets 400; "  Jordan   Lee " is stored as "Jordan Lee" with `alreadyComplete: false`; a second submit gets `alreadyComplete: true` and does not overwrite the name.
- Google sign-up: a Google display name is stored as the profile name; an email address given as the Google name is stored as no name.

## Checked in the browser (demo mode, no database, no mail)

- The onboarding name field shows first, is required, is pre-filled from the account, and fits a 375-pixel phone screen without sideways scrolling.
- `/admin/users/{id}` renders the synthetic record at 375 pixels. A malformed id gives a 404.
- The admin list filters work ("1 of 5" for one filter).

## Not tested here

- A real send through Hostinger SMTP or Resend. Only the mocked transport was used, by design.
- The native path against the live D1 database. The worker was tested on a local SQLite copy of the schema.
- Two simultaneous onboarding submits on the Supabase fallback path (see `ARCHITECTURE.md`, "Sending once").
