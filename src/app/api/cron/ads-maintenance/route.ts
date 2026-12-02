import { NextResponse } from "next/server";
import { adsDb } from "@/lib/ads/db";
import { inquiryDelivery } from "@/lib/ads/config";
import { sweepReservations } from "@/lib/ads/billing";
import { deliverOutbox } from "@/lib/ads/inquiries";
import { sendSupplierInquiryAlert } from "@/lib/email/send";

export const maxDuration = 60;

/**
 * Supplier ads upkeep, every 15 minutes: release expired holds and ended
 * periods and retry pricing-request notifications (retention runs daily from
 * ./retention). CRON_SECRET-protected. Does nothing harmful
 * when the ads tables are not there yet (adsDb() is null in production
 * until Dev applies deploy/vps/supplier-ads.sql).
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await adsDb();
  if (!db) return NextResponse.json({ skipped: "no_database" });
  try {
    const sweep = await sweepReservations(db);
    const outbox = await deliverOutbox(db, {
      adapter: inquiryDelivery(),
      notify: async ({ recipient, inquiry }) => {
        const i = inquiry as Record<string, string | null>;
        await sendSupplierInquiryAlert(recipient, { supplier: String(i.recipient_name), requesterName: String(i.requester_name), requesterEmail: String(i.requester_email), requesterPhone: i.requester_phone, company: i.company, projectArea: String(i.project_area), projectReference: i.project_reference, requirements: String(i.requirements), timing: i.timing, inboxUrl: "https://pmrfp.com/advertiser/inquiries" });
      },
    });
    return NextResponse.json({ sweep, outbox });
  } catch (error) {
    const message = (error as Error).message;
    if (/no such table/i.test(message)) return NextResponse.json({ skipped: "tables_missing" });
    console.error("[ads] maintenance failed", message);
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
