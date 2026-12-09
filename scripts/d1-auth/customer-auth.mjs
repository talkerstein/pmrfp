import { betterAuth } from 'better-auth';
import { rehearsalOptions } from './rehearsal.mjs';
import { CUSTOMER_SESSION_RENEW_SECONDS, CUSTOMER_SESSION_SECONDS } from './session-lifetime.mjs';

export function customerPasswordAuth(database, secret, origin, { extraPlugins = [], databaseHooks = undefined } = {}) {
  const options = rehearsalOptions(database, secret);
  return betterAuth({
    ...options, baseURL: origin, trustedOrigins: [origin],
    plugins: [...options.plugins, ...extraPlugins], databaseHooks,
    session: { ...options.session, expiresIn: CUSTOMER_SESSION_SECONDS, updateAge: CUSTOMER_SESSION_RENEW_SECONDS },
  });
}
