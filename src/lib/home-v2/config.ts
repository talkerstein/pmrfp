/**
 * Home v2 switches (docs/creative/pmrfp-cinematic/LAUNCH-READINESS.md).
 *
 * PMRFP_HOME_V2  the new home at / and /home-v2, the "Trade Pro" link in the top
 *                bar and the first-steps card on the property manager dashboard.
 *                On unless set to an off value (0, false, off, no, disabled): the
 *                owner asked for it on Dec 21, 2026, and it is switched on in
 *                code so no server change is needed. Off puts the previous home
 *                back at / for everyone.
 */

type Env = Record<string, string | undefined>;

function switchedOff(v: string | undefined): boolean {
  return /^(0|false|off|no|disabled)$/i.test((v ?? "").trim());
}

export function homeV2Enabled(env: Env = process.env): boolean {
  return !switchedOff(env.PMRFP_HOME_V2);
}

/**
 * Who gets the new home at `/`: signed-out visitors in English. Members keep the
 * feed matched to their trades and area, and the page is not translated yet, so
 * French and Spanish keep the home that is.
 */
export function newHomeAtRoot(who: { lang: string; signedIn: boolean }, env: Env = process.env): boolean {
  return homeV2Enabled(env) && who.lang === "en" && !who.signedIn;
}

/**
 * Built-in sample rows may only show while developing. `demo` is what the data
 * layer says (no database configured). A production server that somehow lost its
 * database shows empty sections instead: "blank".
 */
export function sampleMode(demo: boolean, env: Env = process.env): "real" | "sample" | "blank" {
  if (!demo) return "real";
  return env.NODE_ENV === "production" ? "blank" : "sample";
}
