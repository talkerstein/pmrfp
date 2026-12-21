/**
 * Home v2 switches (docs/creative/pmrfp-cinematic/LAUNCH-READINESS.md).
 *
 * PMRFP_HOME_V2  the new home at /home-v2, the "Trade Pro" link in the top bar
 *                and the first-steps card on the property manager dashboard. On
 *                unless set to an off value (0, false, off, no, disabled): the
 *                owner asked for it on Dec 21, 2026, and it is switched on in
 *                code so no server change is needed.
 */

type Env = Record<string, string | undefined>;

function switchedOff(v: string | undefined): boolean {
  return /^(0|false|off|no|disabled)$/i.test((v ?? "").trim());
}

export function homeV2Enabled(env: Env = process.env): boolean {
  return !switchedOff(env.PMRFP_HOME_V2);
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
