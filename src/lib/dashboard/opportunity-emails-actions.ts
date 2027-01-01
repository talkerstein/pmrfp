"use server";

import { getSession } from "@/lib/access/access";
import { saveOpportunityEmails } from "./opportunity-emails";

/** Settings: the signed-in member's own "emails about work" box. The member always comes from the session. */
export async function setOpportunityEmailsAction(on: boolean): Promise<{ ok: boolean }> {
  const session = await getSession();
  if (!session || session.profile.status !== "active") return { ok: false };
  try {
    return { ok: await saveOpportunityEmails(session.userId, on === true) };
  } catch {
    return { ok: false };
  }
}
