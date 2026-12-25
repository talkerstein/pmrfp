import { betterAuth } from 'better-auth';
import { rehearsalOptions } from './rehearsal.mjs';
import { CUSTOMER_SESSION_RENEW_SECONDS, CUSTOMER_SESSION_SECONDS } from './session-lifetime.mjs';

export function customerPasswordAuth(database, secret, origin, { extraPlugins = [], databaseHooks = undefined } = {}) {
  const options = rehearsalOptions(database, secret);
  return betterAuth({
    ...options, baseURL: origin, trustedOrigins: [origin],
    plugins: [...options.plugins, ...extraPlugins], databaseHooks,
    session: { ...options.session, expiresIn: CUSTOMER_SESSION_SECONDS, updateAge: CUSTOMER_SESSION_RENEW_SECONDS },
    // This service is built anew for every request, so the library's once-at-start
    // inspection of the tables ran on every page a member opened: three more trips
    // to the database, one after another. A table that doesn't fit still fails its query.
    advanced: { ...options.advanced, database: { ...options.advanced.database, validateSchema: false } },
  });
}
