/**
 * Condo board pilot switches (docs/condo-boards/PILOT.md).
 *
 * PMRFP_CONDO_PILOT  the new entry points on /for/condo-boards. On unless set
 *                    to an off value (0, false, off, no, disabled): the pilot
 *                    owner said "pilot on" on Dec 15, 2026, and it is switched
 *                    on in code so no server change is needed. Setting it to
 *                    "off" on the server and restarting hides the block from
 *                    visitors again; admins still see it.
 * PMRFP_BOARD_EVENTS the board funnel events. The live site_events table only
 *                    accepts the names in its CHECK constraint, and events
 *                    share an all-or-nothing batch with page views, so these
 *                    stay off until Dev has run deploy/vps/condo-board-events.sql.
 */

type Env = Record<string, string | undefined>;

function truthy(v: string | undefined): boolean {
  return /^(1|true|on|yes|enabled)$/i.test((v ?? "").trim());
}

function switchedOff(v: string | undefined): boolean {
  return /^(0|false|off|no|disabled)$/i.test((v ?? "").trim());
}

export function condoPilotEnabled(env: Env = process.env): boolean {
  return !switchedOff(env.PMRFP_CONDO_PILOT);
}

/** The pilot block shows to everyone when the switch is on, and to admins always. */
export function showCondoPilot(p: { isAdmin: boolean; lang: string }, env: Env = process.env): boolean {
  // A GTA pilot in English; the French and Spanish pages stay as they are.
  if (p.lang !== "en") return false;
  return p.isAdmin || condoPilotEnabled(env);
}

export function boardEventsEnabled(env: Env = process.env): boolean {
  return truthy(env.PMRFP_BOARD_EVENTS);
}
