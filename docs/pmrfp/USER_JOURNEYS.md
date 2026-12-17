# User journeys (as they work on the live site)

Written December 6, 2026, from the code and the Dec 3 phone walk-through. "Break" marks a step that fails
or misleads today, with its fix.

## Trade (contractor), free to paid

1. Lands from Google on a trade by city page, a Toronto supplier page, a tender page or the home page.
   Can join the free alert box (confirmation email only; the weekly email itself is switched off).
2. Signs up with email (Cloudflare bot check, then an emailed link). **Break:** the email address appears
   in the /check-email URL. Fix: `claude/live-signup-tracking`.
3. Opens the link, then sets up the company: trades, regions, location (steps 1 to 4).
   **Break:** re-opening /onboarding later shows a blank form and silently drops the answers. Fix: same PR.
4. Lands on the dashboard. **Break:** "Matching RFPs" counts every open tender in the country, and the feed
   says "matched to your categories and regions" while showing everything. Fix: `claude/honest-matches`.
5. Opens a tender: free preview, Save and the official notice link; full scope, documents and buyer
   contact are Pro. **Break (fixed and deployed Dec 4 by Dev's team; needs one retest):** saving failed
   on Dec 3. **Break:** some titles show ⍰ or are cut off. Fix: `claude/clean-tender-text`.
6. Goes to /pricing or an upgrade button, then Stripe Checkout (CA$249/year or CA$29/month).
   **Not proven:** that a paid checkout turns Pro on under the new server (no new subscription since Nov 27).
7. As Pro: full details and daily alerts (the founder approved the alert job Dec 3; whether its timer
   runs now is ❓).

No welcome email and no trial on the new server today.

## Supplier

Same as the trade path, with Toronto supplier pages as the main landing pages (about 1,900 pages; the
sitemap keeps Toronto building suppliers only).

## Property manager

1. Lands on the PM pages or free PM tools.
2. Signs up (role set by the page they came from; never asked again).
3. Posts an RFP for free, or searches vendors.
4. Gets quotes from trades. The count of live property-manager RFPs read 0 on Dec 5, so the board a trade
   sees today is public tenders.

## General contractor

1. Lands on "who wins" award pages or project intelligence pages.
2. Can sign up and set up a company; project intelligence Ask is inside Pro (paid 20 a month, trial 5).

## Visitor who never signs up

Can browse the board preview, comparison pages (`/vs/*`), award history and Toronto permit history
(`/permit-history`, live City data).
