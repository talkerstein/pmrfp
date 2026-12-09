/**
 * Signed, expiring decision tokens. Every view event, click and inquiry must
 * carry one; the server never trusts a campaign, advertiser or destination
 * sent by the browser. Tokens hold ids and public page facts only, never
 * personal or private project data (they appear in URLs).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { AdsEnvironment } from "./config";
import { isPlacementId, type PlacementId } from "./placements";

export interface DecisionClaims {
  /** decision id */
  d: string;
  /** campaign id */
  c: string;
  /** advertiser id */
  a: string;
  /** creative version id */
  v: string;
  p: PlacementId;
  /** province/state code of the page ("" when none) */
  r: string;
  /** public subject: opportunity slug or trade|region */
  s: string;
  /** issued at, ms */
  i: number;
  /** expires at, seconds */
  e: number;
  /** 1 = advertiser/admin preview: never counted */
  pv: 0 | 1;
  env: AdsEnvironment;
}

const b64 = (buf: Buffer) => buf.toString("base64url");

function sign(body: string, secret: string) {
  return b64(createHmac("sha256", secret).update(`pmrfp-ad-v1.${body}`).digest());
}

export function signDecision(claims: DecisionClaims, secret: string): string {
  const body = b64(Buffer.from(JSON.stringify(claims)));
  return `${body}.${sign(body, secret)}`;
}

export type VerifyResult =
  | { ok: true; claims: DecisionClaims; expired: boolean }
  | { ok: false; reason: "malformed" | "bad_signature" | "wrong_environment" };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Checks the signature first, then the shape. An expired but genuine token
 * returns ok with expired=true so callers can still redirect a late click
 * (without counting it) instead of breaking the visitor's navigation.
 */
export function verifyDecision(token: string, secret: string, env: AdsEnvironment, now = Date.now()): VerifyResult {
  if (typeof token !== "string" || token.length > 2048) return { ok: false, reason: "malformed" };
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return { ok: false, reason: "malformed" };
  const body = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const want = Buffer.from(sign(body, secret));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "bad_signature" };
  let c: DecisionClaims;
  try {
    c = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (!c || ![c.d, c.c, c.a, c.v].every((x) => typeof x === "string" && ID.test(x)) || !isPlacementId(c.p) || typeof c.e !== "number" || typeof c.i !== "number" || typeof c.s !== "string" || c.s.length > 240 || typeof c.r !== "string" || c.r.length > 3)
    return { ok: false, reason: "malformed" };
  if (c.env !== env) return { ok: false, reason: "wrong_environment" };
  return { ok: true, claims: c, expired: c.e * 1000 < now };
}
