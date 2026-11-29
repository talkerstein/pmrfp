# Experiment log

The spec allows at most three build-and-critique cycles. All three ran on 2026-11-29. Each cycle used synthetic data, tests and the demo-mode browser only.

## Cycle 1: capture the name, qualify, and notify

- **Change.** Name field in onboarding (`personNameSchema`, shared with the worker). `qualifyLead` and `leadEmail` from one view model. `notifyOnboardedLead` on first onboarding completion. `/admin/users/{id}` page and list filters. Referral P.S. removed from admin emails. Plain-text part added to `send()`.
- **Measured.** Synthetic trade and supplier emails carry name, company, categories, regions, verification and the exact link. The pending email is labelled as pending. HTML and text parity holds.
- **Critique.** Native Google sign-ups still arrived with no name, because the Google `name` claim was dropped. Also found: the contact-request admin email put typed text into HTML without escaping.
- **Kept.** All of it. The contact email was escaped in the same cycle.

## Cycle 2: keep the Google name on the live path

- **Change.** `verifyGoogleSignIn` keeps the Google display name if it passes `validPersonName`. `provisionVpsGoogleProfile` stores it in the auth user and the profile.
- **Measured.** Worker tests: a normal Google name is stored cleaned; an email address given as the Google name is stored as no name. 67 tests passed in the registration set at this point.
- **Critique.** The lead email was sent inside the server action, before its redirect. A slow mail server would delay the person's next page by the length of the SMTP call.
- **Kept.** All of it.

## Cycle 3: send after the response

- **Change.** `queueLeadAlert` wraps `notifyOnboardedLead` in Next's `after()`, which runs after the response and also when the action redirects (Next 16 docs, `after.md`). Outside a request (scripts, tests) it runs detached instead of throwing.
- **Measured.** The first attempt called `after()` directly and broke 8 older onboarding tests that run the action outside a request. The fallback fixed them. Registration set: 87 of 87. Full suite: 3,392 pass; the only 12 failures existed before this branch.
- **Critique.** Remaining weaknesses need storage or decisions, not more code here: no durable outbox, no re-qualification when the profile is edited later, no pending digest for people who never finish onboarding. Listed in `BACKLOG.md`.
- **Stopped.** Cycle limit reached.
