import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { getSession, isAdminRole } from "@/lib/access/access";
import { runAgendaImport } from "@/lib/agendas/run";
import { ESCRIBE_PORTALS } from "@/lib/agendas/escribe";
import { AGENDA_TAG } from "@/lib/agendas/store";

// At most 70 agendas a run, 1.5 seconds apart per city, and no new agenda after 220 seconds.
export const maxDuration = 300;

/**
 * Building and facility work on Canadian council agendas, from each city's
 * public eScribe portal (src/lib/agendas). Daily timer at 12:40 UTC.
 *
 * Writes nothing until Dev applies deploy/vps/council-agendas.sql (the run
 * records "skipped" in feed_health). COUNCIL_AGENDAS_OFF=1 on the app stops it.
 *
 * Options: ?dry=1 (fetch and parse, write nothing; 2 agendas a city),
 * ?days=60 (look back 60 days instead of 7, for the first back-fill),
 * ?agendas=N (cap agendas this run), ?city=ottawa (one portal).
 * Bearer CRON_SECRET, or a signed-in admin.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    const session = await getSession().catch(() => null);
    if (!session || !isAdminRole(session.profile.primary_role) || session.profile.status === "suspended") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const q = new URL(request.url).searchParams;
  const dry = q.get("dry") === "1";
  const city = q.get("city")?.trim().toLowerCase();
  const portals = city ? ESCRIBE_PORTALS.filter((p) => p.key === `escribe:${city}`) : undefined;
  if (city && !portals?.length) return NextResponse.json({ error: `Unknown city: ${city}` }, { status: 400 });
  const db = isVpsLiveCustomerAuth() ? vpsAppDatabase() : null;
  const report = await runAgendaImport({
    db,
    dry,
    today: new Date().toISOString().slice(0, 10),
    days: Number(q.get("days")) || undefined,
    maxAgendas: Number(q.get("agendas")) || undefined,
    portals,
  });
  if (!dry && report.agendas > 0) revalidateTag(AGENDA_TAG, "max");
  return NextResponse.json(report, { status: report.error ? 500 : 200 });
}
