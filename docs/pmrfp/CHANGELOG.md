# Changelog

Newest first. "Draft" means a pull request exists and nothing is on the site yet. Dates of earlier
releases live in the founder's True North page; this file starts with the Dec 6 session.

## December 6, 2026

- PR 277, live Dec 6, 11:34 AM: competitor pages and coverage copy corrected (8 competitor facts; CanadaBuys is not
  imported every morning; property-manager RFPs are not described as flowing in). English, French,
  Spanish.
- PR 278, live Dec 6, 1:02 PM: tender titles and descriptions cleaned at import and on display (no ⍰
  characters, no cut-off Toronto titles). Page addresses unchanged. Regression found the same hour: an
  awarded Toronto contract showed our own award line as its title.
- PR 283, live Dec 6, 5:01 PM: fixes that regression. An award's status line is never a title, a junk title keeps its
  own heading, a Toronto award with nothing better shows its notice label, and our own title clean-ups
  are no longer logged as changes to the listing.
- PR 279, live Dec 6, 12:17 PM: the live server records sign-up submitted, account created, email confirmed and
  onboarding finished, once each (a Google sign-up counts once, when its role is saved); an account that
  is already set up skips the onboarding form; the check-email page no longer carries the email address
  in its web address.
- PR 281, live Dec 6, 5:58 PM: the dashboard and feed show tenders that really match the trade (the alert
  email's rule), with reasons, and one honest upgrade card built on a reusable prompt component. Checked
  signed in that evening.
- Draft PR 282: `/admin/command-center`, the founder's one-page answer to "how is the company doing":
  money, this week against last, the sign-up funnel, what is broken, what needs the founder, automations,
  a revenue calculator and costs. Admins only.
- Draft PR 289: a morning email to the founder, Sunday to Friday, of everyone who stopped part-way the day
  before (unconfirmed sign-ups, unfinished set-ups, checkouts opened and not paid). Nothing goes to them.
- PR 291, live Dec 6, 10:36 PM: sign-up links say they work for 15 minutes (the email and the check-email page, which no
  longer says "same device"); a dead link says so and sends a new one in one tap, only to the sign-up's own
  address; a too-long password says so. English, French, Spanish. The link stays 15 minutes.
- Docs: this `docs/pmrfp/` folder, the operating record for PMRFP.

## Before December 6 (already live, for context)

PRs 265 (house ads), 271 (lead sync rewired), 272 and 273 (one offer, menu, sitemap), 274 (project
intelligence sources), 275 (a $0 code no longer grants Pro) and 276 (free bid-alert box on Toronto
supplier and trade pages).
