import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { ONCE_A_DAY, nudgeCookieName, nudgeDecision, nudgeMaxAge, type NudgeRules } from "@/lib/growth/nudge";
import { NudgeFrame, type NudgeEvents } from "./nudge-frame";

/**
 * A small in-app card for one audience, with a frequency cap and a "hide"
 * button (rules in lib/growth/nudge). Decided on the server from the
 * nudge's own cookie, so it never flashes in and out.
 *
 *  - id: names the cookie and the card (data-nudge).
 *  - audience: the caller's check, e.g. lib/growth/nudge freeTradeOnly(session).
 *  - rules: frequency cap and how long "hide" lasts (default: once a day, hidden 7 days).
 *  - events: browser events for view and dismiss. Clicks are counted by the
 *    call to action's own data-track attributes (components/site-tracker),
 *    e.g. data-track="upgrade_clicked" data-where="dashboard_matches".
 */
export async function Nudge({
  id,
  audience,
  rules = ONCE_A_DAY,
  events,
  hideLabel,
  className,
  children,
}: {
  id: string;
  audience: boolean;
  rules?: NudgeRules;
  events?: NudgeEvents;
  hideLabel: string;
  className?: string;
  children: ReactNode;
}) {
  if (!audience) return null;
  const cookie = nudgeCookieName(id);
  const values = nudgeDecision({ audience, raw: (await cookies()).get(cookie)?.value, rules });
  if (!values) return null;
  return (
    <NudgeFrame id={id} cookie={cookie} maxAge={nudgeMaxAge(rules)} values={values} events={events} hideLabel={hideLabel} className={className}>
      {children}
    </NudgeFrame>
  );
}
