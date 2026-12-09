import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import type { TokenPayload } from "google-auth-library";
import { DEFAULT_LOCALE, isEnabledLocale } from "@/i18n/config";
import { safeNextPath } from "./next";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsDatabase } from "@/lib/d1/http-binding";
import { isVpsNativeAccountSignup } from "@/lib/d1/staging-config";
import { findOrLinkGoogleAccount, provisionVpsGoogleProfile } from "./vps-google-provision";
import { validPersonName } from "@/lib/registration/person-name";
import { isServiceConfigured } from "@/lib/supabase/config";

export const googleOrigin = "https://pmrfp.com";
export const googleCallback = googleOrigin + "/api/auth/callback/google";
export const googleStateCookie = "__Host-pmrfp-google-state";
export const googleStateOptions = { path: "/", secure: true, httpOnly: true, sameSite: "lax", maxAge: 600 } as const;
const randomVerifier = () => randomBytes(32).toString("base64url");
const verifierPattern = /^[A-Za-z0-9_-]{43}$/;

export function googleDashboardBridgeEnabled() {
  return !isVpsLiveCustomerAuth() && process.env.PMRFP_VPS_GOOGLE_DASHBOARD_BRIDGE === "enabled" && isServiceConfigured();
}

export function nativeGoogleConfigured() {
  return (isVpsLiveCustomerAuth() || googleDashboardBridgeEnabled()) &&
    /^[0-9]+-[a-z0-9-]+\.apps\.googleusercontent\.com$/.test(process.env.PMRFP_GOOGLE_OAUTH_CLIENT_ID ?? "") &&
    /^GOCSPX-[A-Za-z0-9_-]{15,128}$/.test(process.env.PMRFP_GOOGLE_OAUTH_CLIENT_SECRET ?? "");
}

let googleClient: { id: string; secret: string; oauth: OAuth2Client } | undefined;

function client() {
  if (!nativeGoogleConfigured()) throw new Error("Google sign-in unavailable");
  const id = process.env.PMRFP_GOOGLE_OAUTH_CLIENT_ID!;
  const secret = process.env.PMRFP_GOOGLE_OAUTH_CLIENT_SECRET!;
  // Reuse Google's signing certificate cache. This client never stores user tokens.
  if (!googleClient || googleClient.id !== id || googleClient.secret !== secret) {
    googleClient = { id, secret, oauth: new OAuth2Client(id, secret, googleCallback) };
  }
  return googleClient.oauth;
}

export function beginGoogleSignIn(next: string | null, locale: string | null, signup = false) {
  const state = {
    id: randomVerifier(),
    nonce: randomVerifier(),
    verifier: randomVerifier(),
    next: safeNextPath(next),
    signup: signup && isVpsNativeAccountSignup(),
    lang: isEnabledLocale(locale) ? locale : DEFAULT_LOCALE,
    expires: Date.now() + googleStateOptions.maxAge * 1000,
  };
  const challenge = createHash("sha256").update(state.verifier).digest("base64url");
  const url = client().generateAuthUrl({
    scope: ["openid", "email"],
    access_type: "online",
    code_challenge: challenge,
    code_challenge_method: CodeChallengeMethod.S256,
    state: state.id,
  });
  const authorization = new URL(url);
  authorization.searchParams.set("nonce", state.nonce);
  return { authorization, cookie: Buffer.from(JSON.stringify(state)).toString("base64url") };
}

export function readGoogleState(value: string | undefined, returned: string | null) {
  if (!value || value.length > 2048 || !returned || !verifierPattern.test(returned)) return null;
  try {
    const saved = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!saved || !verifierPattern.test(saved.id) || !verifierPattern.test(saved.verifier) ||
        !verifierPattern.test(saved.nonce) || !Number.isSafeInteger(saved.expires) || saved.expires <= Date.now() ||
        saved.expires > Date.now() + googleStateOptions.maxAge * 1000 ||
        !timingSafeEqual(Buffer.from(saved.id), Buffer.from(returned))) return null;
    return {
      verifier: saved.verifier as string,
      nonce: saved.nonce as string,
      next: safeNextPath(typeof saved.next === "string" ? saved.next : null),
      signup: saved.signup === true && isVpsNativeAccountSignup(),
      lang: isEnabledLocale(saved.lang) ? saved.lang : DEFAULT_LOCALE,
    };
  } catch {
    return null;
  }
}

export function verifiedGoogleEmail(payload: (TokenPayload & { nonce?: string }) | undefined, nonce: string) {
  if (!payload || payload.nonce !== nonce || payload.email_verified !== true || !payload.email ||
      !/^[0-9]{1,64}$/.test(payload.sub) || !/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(payload.email) ||
      payload.email.length > 320) return null;
  const email = payload.email.toLowerCase();
  const domain = email.split("@")[1];
  // Third-party addresses can outlive their association with a Google account.
  // Only Gmail or the current Google Workspace domain proves mailbox control.
  return domain === "gmail.com" || payload.hd?.toLowerCase() === domain ? email : null;
}

async function verifyGoogleSignIn(code: string, state: NonNullable<ReturnType<typeof readGoogleState>>) {
  const google = client();
  const { tokens } = await google.getToken({ code, codeVerifier: state.verifier, redirect_uri: googleCallback });
  if (!tokens.id_token) return null;
  const ticket = await google.verifyIdToken({ idToken: tokens.id_token, audience: process.env.PMRFP_GOOGLE_OAUTH_CLIENT_ID });
  const payload = ticket.getPayload();
  const email = verifiedGoogleEmail(payload, state.nonce);
  const rehearsalEmail = process.env.PMRFP_GOOGLE_OAUTH_REHEARSAL_EMAIL;
  // Google's display name only pre-fills onboarding, where the person confirms or changes it.
  return !payload || !email || (rehearsalEmail && email !== rehearsalEmail) ? null : { email, subject: payload.sub, name: validPersonName(payload.name) };
}

export async function finishGoogleSignIn(
  code: string,
  state: NonNullable<ReturnType<typeof readGoogleState>>,
  measure: <T>(name: string, action: () => Promise<T>) => Promise<T> = (_, action) => action(),
) {
  const identity = await measure("google", () => verifyGoogleSignIn(code, state));
  if (!identity) return null;
  const { email, subject, name } = identity;
  if (googleDashboardBridgeEnabled()) {
    return { dashboardEmail: email } as const;
  }
  const rehearsalEmail = process.env.PMRFP_GOOGLE_OAUTH_REHEARSAL_EMAIL;
  const auth = vpsDatabase("auth");
  const existing = await measure("account", () => findOrLinkGoogleAccount(auth, email, subject));
  if (rehearsalEmail || (existing && !existing.googleSignup)) {
    return existing ? { nativeEmail: existing.email } as const : null;
  }
  if (!existing && !state.signup) return null;

  const app = vpsDatabase("app");
  if (existing && await app.prepare("SELECT 1 FROM users_profile WHERE id=?").bind(existing.id).first()) {
    return { nativeEmail: existing.email } as const;
  }

  // An interrupted native Google signup can still finish writing its profile.
  const provisioned = await provisionVpsGoogleProfile(auth, app, {
    email, subject, name, lang: state.lang, allowCreate: !existing,
  });
  const nativeEmail = existing?.email ?? provisioned;
  return nativeEmail ? { nativeEmail } as const : null;
}
