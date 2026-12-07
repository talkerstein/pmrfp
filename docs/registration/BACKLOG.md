# Backlog

Ordered by value. "Owner" is who has to act before code can follow.

## Needs a decision from Rishon

1. **Native welcome email and CRM sync.** The live onboarding path skips the welcome email and the GHL sync that the old Supabase path ran (`AUDIT.md`, root cause 4). Both reach registrants or an outside system, so neither was switched on here. Decide: turn both back on, one, or neither.
2. **Pending digest.** Built Dec 6, 2026: `/api/cron/signup-digest` (`lib/registration/digest.ts`). One morning email, Sunday to Friday, to the lead email's inbox, listing sign-ups that never confirmed their email, accounts that never finished set-up (with links to each record), and checkouts opened and not paid; nothing on a quiet day, nothing to the people listed. Waits on `ship`, then Dev's timer (`DIGEST-SWITCH-ON.md`).
3. **P0-D pricing and entitlements.** Not audited in this branch. The spec also mentions a $25 CAD price; live pricing must not change without approval.

## Needs Dev (D1 schema, changed by hand on the server)

4. **Lead fields.** `users_profile.position`, `users_profile.objective`, `organizations.supplier_model`, `organizations.primary_category_id`. Draft SQL: `proposals/2026-11-29-lead-fields.sql`. Once applied, add them to onboarding, `LeadRecord` and `qualifyLead` (objective becomes part of "qualified").
5. **Durable lead outbox.** A `lead_events` table with a unique `event_key` (`lead.qualified:{user_id}`). Insert in the same batch as the onboarding write, send from a retrying job, mark sent. Replaces the per-process guard and survives a crash between the write and the send. Also drafted in the proposal file.
6. **Supplier product taxonomy.** A separate list of product families (for example water heaters, HVAC equipment, lumber) and the supplier model (manufacturer, distributor, dealer, rental). Needs a table and seed list agreed with the construction advisor.

## Code, no outside dependency

7. **Re-qualify on later edits.** An account that finishes onboarding as "pending" (say, no region) and adds the region a day later never sends a "qualified" email. Hook `notifyOnboardedLead`-style logic into the company-profile save, keyed so it sends once. Best done after item 5.
8. **Spam-rejected native listings.** The Supabase path emails the admin when the spam check rejects a listing (`sendAdminListingRejected`). The native path does not. Decide whether rejected listings need an email at all, or only the admin list filter.
9. **Independent or no-company option for trades.** A sole trader with no company name cannot finish onboarding as a trade today without typing something. Add an "I work on my own" option that uses the person's name, as landlords already can.
10. **Audit log of admin record views.** `/admin/users/{id}` shows contact details. Record who opened which record, when.
11. **Resend idempotency key.** When Resend is the transport, pass `lead.qualified:{user_id}` as its idempotency key, so a retried request cannot produce a second email.
12. **Admin list filter by stage.** The list filters by role, setup and missing name. A true "qualified / review / pending" filter needs `qualifyLead` per row, which means loading categories and regions for the whole page. Do it once item 4 lands, in one query.
