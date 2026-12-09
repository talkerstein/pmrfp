/**
 * Checks the fixed form key before the production build.
 *
 * Next.js names every form action (Server Action) with a hash salted by the
 * build's encryption key. Without NEXT_SERVER_ACTIONS_ENCRYPTION_KEY each
 * build makes a new random key, so every deploy renames every form action and
 * any page opened before a deploy cannot save after it ("Server Action was
 * not found"). On Dec 8, 2026 about six deploys in an hour did exactly that to
 * sign-up and admin forms. With one fixed key the names stay the same across
 * deploys (node_modules/next: build/index.js generateEncryptionKeyBase64, used
 * as serverReferenceHashSalt).
 *
 * The key lives in the GitHub secret PMRFP_SERVER_ACTIONS_KEY: base64 of 16,
 * 24 or 32 random bytes. Unset: the build goes ahead as before, with a
 * warning. Set but malformed: the deploy stops here, before anything ships,
 * because a bad key would break every form on the live site.
 */
import { pathToFileURL } from "node:url";

const VALID_BYTES = [16, 24, 32];

/** @returns {{ ok: true, warning?: string } | { ok: false, error: string }} */
export function checkActionKey(value) {
  if (value === undefined || value.trim() === "") {
    return { ok: true, warning: "PMRFP_SERVER_ACTIONS_KEY is not set: every form open during this deploy will fail to save after it." };
  }
  if (/\s/.test(value)) {
    return { ok: false, error: "PMRFP_SERVER_ACTIONS_KEY has a space or line break in it. Set it again with the base64 text only." };
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return { ok: false, error: "PMRFP_SERVER_ACTIONS_KEY is not base64 text." };
  }
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value || !VALID_BYTES.includes(bytes.length)) {
    return { ok: false, error: `PMRFP_SERVER_ACTIONS_KEY must be base64 of 16, 24 or 32 bytes (it decodes to ${bytes.length}).` };
  }
  return { ok: true };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = checkActionKey(process.env.PMRFP_SERVER_ACTIONS_KEY);
  if (!result.ok) {
    console.log(`::error::${result.error}`);
    process.exit(1);
  }
  console.log(result.warning ? `::warning::${result.warning}` : "Form key is set: form actions keep their names across deploys.");
}
