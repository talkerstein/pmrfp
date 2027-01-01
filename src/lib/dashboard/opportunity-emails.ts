import "server-only";
import type { D1Binding } from "@/lib/d1/contracts";
import { allowedAlertMailbox } from "@/lib/d1/saved-alerts";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isServiceConfigured } from "@/lib/supabase/config";
import { createServiceClient } from "@/lib/supabase/service";
import { customerAppAuthority } from "../../../workers/d1-api/customer-signup";

/**
 * A member's "emails about work" setting: notification_preferences.new_rfps,
 * the one every opportunity email checks and the unsubscribe link turns off.
 *
 * Turning it back on never touches an address that unsubscribed or bounced, or
 * the switch for every email (channel_email): `blocked` says one of those is
 * in the way, so the page can say so instead of showing a box that does nothing.
 */
export interface OpportunityEmails {
  on: boolean;
  blocked: boolean;
}

export async function readD1OpportunityEmails(db: D1Binding, userId: string): Promise<OpportunityEmails | null> {
  const row = await db.prepare(`SELECT coalesce(p.new_rfps,'daily')<>'off' AS is_on,
      NOT (coalesce(p.channel_email,1)=1 AND ${allowedAlertMailbox}) AS blocked
    FROM users_profile u LEFT JOIN notification_preferences p ON p.user_id=u.id
    WHERE u.id=? AND ${customerAppAuthority}`).bind(userId).first<{ is_on: number; blocked: number }>();
  return row ? { on: Number(row.is_on) === 1, blocked: Number(row.blocked) === 1 } : null;
}

/** On keeps a weekly or instant choice already made; only 'off' goes back to the default. */
export async function setD1OpportunityEmails(db: D1Binding, userId: string, on: boolean): Promise<boolean> {
  const result = await db.prepare(`INSERT INTO notification_preferences(user_id,new_rfps)
    SELECT id,? FROM users_profile WHERE id=? AND status='active' AND ${customerAppAuthority}
    ON CONFLICT(user_id) DO UPDATE SET new_rfps=CASE WHEN excluded.new_rfps='off' OR notification_preferences.new_rfps='off'
      THEN excluded.new_rfps ELSE notification_preferences.new_rfps END`)
    .bind(on ? "daily" : "off", userId).run();
  return result.meta.changes === 1;
}

/** The saved setting, or null when it can't be read. */
export async function readOpportunityEmails(userId: string, email: string): Promise<OpportunityEmails | null> {
  try {
    if (isVpsLiveCustomerAuth()) return await readD1OpportunityEmails(vpsAppDatabase(), userId);
    if (!isServiceConfigured()) return null;
    const admin = createServiceClient();
    const [pref, suppressed] = await Promise.all([
      admin.from("notification_preferences").select("new_rfps,channel_email").eq("user_id", userId).maybeSingle<{ new_rfps: string; channel_email: boolean }>(),
      admin.from("email_suppressions").select("email_key").eq("email_key", email.trim().toLowerCase()).limit(1),
    ]);
    if (pref.error || suppressed.error) return null;
    return { on: pref.data?.new_rfps !== "off", blocked: pref.data?.channel_email === false || suppressed.data.length > 0 };
  } catch {
    return null;
  }
}

export async function saveOpportunityEmails(userId: string, on: boolean): Promise<boolean> {
  if (isVpsLiveCustomerAuth()) return setD1OpportunityEmails(vpsAppDatabase(), userId, on);
  if (!isServiceConfigured()) return false;
  const table = createServiceClient().from("notification_preferences");
  if (!on) return !(await table.upsert({ user_id: userId, new_rfps: "off" }, { onConflict: "user_id" })).error;
  // No row yet means the default, which is on.
  return !(await table.update({ new_rfps: "daily" }).eq("user_id", userId).eq("new_rfps", "off")).error;
}
