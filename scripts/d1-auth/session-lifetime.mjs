/**
 * How long a member stays signed in on pmrfp.com. The sign-in service keeps
 * the session this long and renews it once a day while it is used; the
 * browser cookie that carries it lasts as long (src/lib/d1/customer-staging-session).
 *
 * Until Dec 9, 2026 both were one hour with no renewal, left over from the
 * Nov 6 sign-in rehearsal: every member was signed out an hour after signing
 * in, even mid-visit.
 */
export const CUSTOMER_SESSION_SECONDS = 30 * 24 * 60 * 60;
export const CUSTOMER_SESSION_RENEW_SECONDS = 24 * 60 * 60;
