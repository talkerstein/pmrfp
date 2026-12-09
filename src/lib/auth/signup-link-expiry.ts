/**
 * How long an emailed sign-up link works on the live site (the native account
 * service, workers/d1-api/customer-signup.ts). The sign-up email, the
 * check-your-email page and the dead-link screen all say this number, so they
 * read it from here and can never drift from what the service enforces.
 */
export const SIGNUP_LINK_MINUTES = 15;
export const SIGNUP_LINK_MS = SIGNUP_LINK_MINUTES * 60_000;
/** A new link for the same sign-up at most once a minute (resend, or renewing a dead link). */
export const SIGNUP_LINK_FLOOR_MS = 60_000;
