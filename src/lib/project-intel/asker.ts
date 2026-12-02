/**
 * Who is asking, for the routes and pages: the signed-in user, the
 * organization their answers belong to, and their Ask plan.
 *
 * Local preview only: with PMRFP_INTEL_LOCAL_SQLITE and PMRFP_INTEL_DEV_ORG
 * set (both refused in production by localIntelFile), a fixed dev asker is
 * used so the Ask box can be exercised against a local copy of real records.
 */
import "server-only";
import { getSession } from "@/lib/access/access";
import { localIntelFile } from "./db";
import { askPlanOf, askScope, type AskPlan } from "./ask/usage";

export interface Asker {
  userId: string;
  organizationId: string;
  plan: AskPlan;
  dev: boolean;
}

export async function currentAsker(): Promise<Asker | null> {
  const devOrg = process.env.PMRFP_INTEL_DEV_ORG;
  if (localIntelFile() && devOrg) {
    const plan = process.env.PMRFP_INTEL_DEV_PLAN;
    return { userId: "dev-user", organizationId: devOrg, plan: plan === "trial" || plan === "none" ? plan : "paid", dev: true };
  }
  const session = await getSession().catch(() => null);
  if (!session || session.profile.status === "suspended") return null;
  return { userId: session.userId, organizationId: askScope(session), plan: askPlanOf(session), dev: false };
}
