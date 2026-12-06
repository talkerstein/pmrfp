import { betterAuth } from 'better-auth';
import { rehearsalOptions } from './rehearsal.mjs';

/** A sign-in lasts 30 days from the member's last visit. */
export const CUSTOMER_SESSION_SECONDS = 30 * 24 * 60 * 60;
/** Using the site pushes the end date back out, at most one write a day per sign-in. */
export const CUSTOMER_SESSION_RENEW_AFTER_SECONDS = 24 * 60 * 60;

export function customerPasswordAuth(database, secret, origin, { extraPlugins = [], databaseHooks = undefined } = {}) {
  const options = rehearsalOptions(database, secret);
  return betterAuth({
    ...options, baseURL: origin, trustedOrigins: [origin],
    plugins: [...options.plugins, ...extraPlugins], databaseHooks,
    session: { ...options.session, expiresIn: CUSTOMER_SESSION_SECONDS, updateAge: CUSTOMER_SESSION_RENEW_AFTER_SECONDS },
  });
}
