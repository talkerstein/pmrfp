/**
 * Home v2 switches (docs/creative/pmrfp-cinematic/LAUNCH-READINESS.md).
 *
 * PMRFP_HOME_V2      the prototype home at /home-v2 and the first-steps card on
 *                    the property manager dashboard. Off in production until the
 *                    server sets it to "on"; always on in development.
 * PMRFP_HOME_EVENTS  the home's own analytics events. The live site_events
 *                    table only accepts the names in its CHECK constraint, and
 *                    one refused row fails the whole batch (page views
 *                    included), so these stay off until Dev has run
 *                    deploy/vps/home-v2-events.sql.
 */

type Env = Record<string, string | undefined>;

function truthy(v: string | undefined): boolean {
  return /^(1|true|on|yes|enabled)$/i.test((v ?? "").trim());
}

export function homeV2Enabled(env: Env = process.env): boolean {
  return env.NODE_ENV !== "production" || truthy(env.PMRFP_HOME_V2);
}

export function homeEventsEnabled(env: Env = process.env): boolean {
  return truthy(env.PMRFP_HOME_EVENTS);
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
