# Founder actions

Updated December 6, 2026. Only the founder can do these. In order of money impact. Each item names the
exact word that starts it. The founder's private Approvals list carries the same items.

1. **Prove that a payment turns Pro on (the CA$2.49 test).** On pmrfp.com, signed in as the trade test
   account: Start Trade Pro (annual), add the one-use promotion code from the Approvals list, pay CA$2.49
   with your own card, then say `paid, refund 2.49`. Claude checks Pro switched on, refunds, and cancels
   the test subscription (left active, it would count at full list price on the command center). No new
   subscription has been proven since the move to the new server on Nov 27.
2. **Keep the weekly email promise.** The alert box (live since Dec 6, 9:30 AM) and the sign-up form
   promise a free weekly email, but the weekly job is off. Look at the preview, then say `weekly email on`
   so Dev turns on `weekly-digest` (Tuesdays). Separately, `digest` turns on the Monday email for signed-in
   free members, and `welcome on` turns on the welcome email (`lifecycle`).
3. **Ship the Dec 6 pull requests** you agree with: say `ship N` for each (see `DEPLOYMENT_STATUS.md`).
   Suggested order: ~~competitor claims (277)~~ live Dec 6, ~~live sign-up tracking (279)~~ live Dec 6, ~~readable titles (278)~~
   live Dec 6, ~~the award-title fix (283)~~ live Dec 6, ~~honest matches (281)~~ live Dec 6 and checked
   signed in, ~~the sign-up link fix (291)~~ live Dec 6, 10:36 PM, command center (282), the morning
   "did not finish" email (289), docs (280). 291 keeps the link at 15 minutes; say so if you want it
   longer (one number, no Dev step; the trade-off is in the PR).
4. **Try a dead sign-up link (2 minutes of yours, 16 of waiting).** In Chrome, sign up on pmrfp.com with an
   inbox you can read (not an info+ address: those bounce). Wait 16 minutes, open the link, set a password:
   you should see "This link no longer works" and "Send me a new link". Tap it, open the new email, set
   the password again: the account opens. Tell Claude what you saw. Only you can do this: Claude does not
   type passwords on the live site. The test account can be deleted afterwards.
5. **Retest saving a tender** (Dev says it is fixed): save one tender on your trade account and open
   your saved list, or sign in on pmrfp.com in Chrome and say `retest`.
6. **Decide the trial:** PR 256 (first month free, off by default) needs one fix first: its offer sits on
   the old onboarding path, so the live site never shows it. Then `test it`, or ask for a no-card 14-day
   trial instead.
7. **Ask your accountant** whether Stripe Checkout must show sales tax (it shows none today).
8. **Optional:** sign in to pmrfp.com as admin in Chrome when you want Claude to read live admin numbers.

## For Dev's team (Claude drafts the email, the founder says `send`)

- Apply any "Needs Dev" SQL listed in the Dec 6 pull requests. PR 279 has one: rebuild `site_events` so
  its event-name CHECK also allows `rfp_saved` and `alert_signup` (before any code sends them).
- Recreate the Stripe webhook writer container after billing changes ship (it does not update with
  site deploys).
- Confirm which email timers run now (`rfp-alerts`, `saved-rfp-alerts` and `admin-weekly` were approved
  Dec 3).
