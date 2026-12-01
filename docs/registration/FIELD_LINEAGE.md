# Field lineage: trade and supplier sign-ups

Status as of 2026-11-29. **Live** means the native VPS/D1 path, which has served production since Nov 27.
- "Before" is master at 46d1f10.
- "After" is this branch.
- File paths are relative to the repo root.

Legend:
- **OK**: complete from form to admin.
- **GAP**: a link in the chain is missing.
- **NEEDS DEV**: needs a D1 column Dev must add by hand.

## Person and contact

| Field | UI | Payload key | Validator | Canonical store (live) | Lead email | CRM (GHL) | Admin view | Test | Before | After |
|---|---|---|---|---|---|---|---|---|---|---|
| Full name | Sign-up (offer links only), **onboarding (new, required for business roles)** | `fullName` | `personNameSchema` (new) | `users_profile.full_name` | Name row and subject line | `firstName`/`lastName` (Supabase path only) | `/admin/users/{id}` | `test/unit/registration/*` | GAP: never asked for email sign-ups | OK |
| Email | Sign-up | `email` | `signUpSchema.email` | auth `user.email`, `users_profile.email` | Email row, marked verified | `email` | List and record | existing | OK | OK |
| Email verified | Confirmation link | (server) | worker `emailVerified` | auth `user.emailVerified` | "verified" / "not verified" | none | Record | `lead.test.ts` | GAP: never shown | OK |
| Role | Sign-up role picker | `role` | `nativeSignUpSchema.role` | `users_profile.primary_role` | Role label | tag `pmrfp-{role}` | List and record, filter | existing | OK | OK |
| Phone (business) | Onboarding, "More details" | `phone` | `companyProfileSchema.phone` | `organizations.phone` | Row when given | `phone` (Supabase only) | Record | existing | OK (not emailed) | OK |
| Position/title | none | none | none | none | none | none | none | none | GAP | NEEDS DEV (proposal) |

## Business

| Field | UI | Payload key | Validator | Canonical store (live) | Lead email | CRM (GHL) | Admin view | Test | Before | After |
|---|---|---|---|---|---|---|---|---|---|---|
| Company name | Sign-up (offer only) prefill, onboarding (required) | `name` | `companyProfileSchema.name` | `organizations.name` | Headline and company row | `orgName` (Supabase only) | Record | existing | GAP in email | OK |
| Independent / no company | none | none | none | none | none | none | none | none | GAP | Backlog (needs a privacy rule for publishing a person's name as a listing) |
| Trades / product categories | Sign-up chips (prefill), onboarding (required for trade and supplier) | `categories` | slug list, re-checked against `trade_categories` | `organization_categories` | Primary, then the rest | `tradeCategory` = first slug (Supabase only) | Record | `lead-email.test.ts` | GAP in email | OK |
| Supplier business model | none | none | none | none | none | none | none | none | GAP | NEEDS DEV (proposal) |
| Service regions | Sign-up chips (prefill), onboarding (required) | `regions` | slug list, re-checked against `regions` | `organization_regions` | Markets row and subject line | none | Record | `lead-email.test.ts` | GAP in email | OK |
| City / province | Onboarding | `city`, `province` | `companyProfileSchema` | `organizations.city/province/country` | Location row and subject line | `city`, `province` (Supabase only) | Record | existing | GAP in email | OK |
| Website | Onboarding | `website` | `normalizeWebsite` | `organizations.website` | Row when given (shown as text, not a link) | none | Record | existing | GAP in email | OK |
| Objective | none | none | none | none | none | none | none | none | GAP | NEEDS DEV (proposal) |

## Status and context

| Field | UI | Payload key | Validator | Canonical store (live) | Lead email | CRM (GHL) | Admin view | Test | Before | After |
|---|---|---|---|---|---|---|---|---|---|---|
| Listing status (spam check) | none | (server) | `scoreOrgRisk` | `organizations.profile_status` | Approved: qualified; held: "needs review"; rejected: no lead email | none | Record | `lead.test.ts` | OK in DB | OK |
| Signup source | (cookie) | (server) | `lib/attribution` | `signup_attribution` | Source row when known | none | Record | existing | GAP in email | OK |
| Marketing consent | Onboarding checkbox | `marketing` | boolean | `email_consents` (scope `marketing`) | Granted / not granted | none | Record | existing | GAP in email | OK |
| Lead qualified | (server) | none | `qualifyLead` (new) | derived, not stored | Sent once, when onboarding first completes | none | Record stage, list filter | `lead.test.ts`, `onboarding-lead-alert.test.ts` | GAP | OK (derived; a durable outbox needs Dev) |

## What "qualified" means in this branch

The rule is in `src/lib/registration/lead.ts` (`qualifyLead`), written for the fields that exist today.
1. The email is verified. Native onboarding refuses unverified users. On Supabase, `email_confirmed_at` must be set.
2. There is a person's name (`personNameSchema`). It is never derived from the email.
3. Trade and supplier roles need a company name, at least one category and at least one region.
4. Buyer roles (property manager, GC, landlord) need a company name or a landlord's own name, plus a province.
5. The spam check did not hold or reject the listing.

The spec's `objective` is not part of the rule until it has storage (`proposals/`). The lead email marks it "not collected yet", so its absence is visible.
