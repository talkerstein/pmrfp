/**
 * Retention for supplier ads data (run daily by /api/cron/ads-maintenance?retention=1).
 *
 *   ad_events, ad_decisions          400 days, then deleted (reports keep ad_daily_metrics)
 *   ad_delivery_health               400 days
 *   ad_webhook_events                400 days (provider ids only)
 *   ad_inquiries contact details     24 months after the last update, then replaced with "redacted"
 *                                    (the request stays countable; the person is no longer identifiable)
 *   ad_outbox rows                   90 days after sending
 *   ad_audit_log, ad_reviews,
 *   ad_billing_periods               kept (financial and accountability records)
 */
import type { D1Binding } from "@/lib/d1/contracts";
import { nowIso, W } from "./store";

const DAY = 86_400_000;

export const RETENTION = { eventsDays: 400, healthDays: 400, webhookDays: 400, inquiryContactMonths: 24, outboxDays: 90 } as const;

export async function rollupDaily(db: D1Binding, day: string) {
  return db.prepare(`INSERT INTO ad_daily_metrics (day, campaign_id, creative_version_id, placement, region_code, environment, served, rendered, measurable, viewable, clicks_valid, clicks_invalid, events_invalid, computed_at)
    SELECT ?, d.campaign_id, d.creative_version_id, d.placement, d.region_code, d.environment, COUNT(*),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.kind = 'rendered' AND e.valid = 1),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.kind = 'measurable' AND e.valid = 1),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.kind = 'viewable' AND e.valid = 1),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.kind = 'click_valid' AND e.valid = 1),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.kind = 'click_candidate' AND e.valid = 0),
      (SELECT COUNT(*) FROM ad_events e WHERE e.decision_id IN (SELECT id FROM ad_decisions x WHERE x.campaign_id = d.campaign_id AND x.creative_version_id = d.creative_version_id AND x.placement = d.placement AND x.region_code = d.region_code AND substr(x.created_at,1,10) = ?) AND e.valid = 0),
      ?
    FROM ad_decisions d WHERE substr(d.created_at, 1, 10) = ? AND d.preview = 0 AND ${W}
    GROUP BY d.campaign_id, d.creative_version_id, d.placement, d.region_code, d.environment
    ON CONFLICT(day, campaign_id, creative_version_id, placement, region_code, environment) DO UPDATE SET
      served = excluded.served, rendered = excluded.rendered, measurable = excluded.measurable, viewable = excluded.viewable,
      clicks_valid = excluded.clicks_valid, clicks_invalid = excluded.clicks_invalid, events_invalid = excluded.events_invalid, computed_at = excluded.computed_at`)
    .bind(day, day, day, day, day, day, day, nowIso(), day)
    .run();
}

export async function runRetention(db: D1Binding, now = new Date()) {
  const before = (days: number) => nowIso(new Date(now.getTime() - days * DAY));
  const yesterday = nowIso(new Date(now.getTime() - DAY)).slice(0, 10);
  await rollupDaily(db, yesterday);
  const contactCutoff = nowIso(new Date(now.getFullYear(), now.getMonth() - RETENTION.inquiryContactMonths, now.getDate()));
  const res = await db.batch([
    db.prepare(`DELETE FROM ad_events WHERE received_at < ? AND ${W}`).bind(before(RETENTION.eventsDays)),
    db.prepare(`DELETE FROM ad_decisions WHERE created_at < ? AND ${W}`).bind(before(RETENTION.eventsDays)),
    db.prepare(`DELETE FROM ad_delivery_health WHERE day < ? AND ${W}`).bind(before(RETENTION.healthDays).slice(0, 10)),
    db.prepare(`DELETE FROM ad_webhook_events WHERE received_at < ? AND ${W}`).bind(before(RETENTION.webhookDays)),
    db.prepare(`DELETE FROM ad_outbox WHERE status = 'sent' AND sent_at < ? AND ${W}`).bind(before(RETENTION.outboxDays)),
    db.prepare(`UPDATE ad_inquiries SET requester_name = 'redacted', requester_email = 'redacted@invalid', requester_phone = NULL, company = NULL, requirements = 'redacted under retention policy',
      timing = NULL, project_reference = NULL WHERE updated_at < ? AND requester_email <> 'redacted@invalid' AND ${W}`).bind(contactCutoff),
  ]);
  return { events: res[0]?.meta?.changes ?? 0, decisions: res[1]?.meta?.changes ?? 0, health: res[2]?.meta?.changes ?? 0, webhooks: res[3]?.meta?.changes ?? 0, outbox: res[4]?.meta?.changes ?? 0, inquiriesRedacted: res[5]?.meta?.changes ?? 0 };
}
