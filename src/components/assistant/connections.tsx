import { buttonVariants } from "@/components/ui/button";
import type { SessionContext } from "@/lib/access/access";
import { appName, assistantAddress, assistantOpenTo } from "@/lib/assistant/apps";
import { listConnections, type ListedConnection } from "@/lib/assistant/connections";
import { assistantDb, memberOf } from "@/lib/assistant/gate";
import { vpsDatabase } from "@/lib/d1/http-binding";
import { daysUntil } from "@/lib/data/fomo";
import { fmt, formatDate } from "@/i18n/format";
import Link from "@/i18n/link";
import { getLang, getT } from "@/i18n/server";

/** The member's connected assistants, "unknown" when they couldn't be read, or null where the plugin isn't open to them: then no page shows anything of it. */
export type Connected = ListedConnection[] | "unknown" | null;

export async function connectedAssistants(session: SessionContext): Promise<Connected> {
  const db = assistantDb();
  const member = memberOf(session);
  if (!db || !member || !assistantOpenTo(member.organization.slug)) return null;
  return listConnections(db, vpsDatabase("auth"), member.userId).catch(() => "unknown" as const);
}

/** Opens Claude's own "add a connector" window with our name and address filled in. Claude tells them the address came from a link. */
const addToClaude = () => `https://claude.ai/customize/connectors?${new URLSearchParams({ modal: "add-custom-connector", connectorName: "PMRFP", connectorUrl: assistantAddress() })}`;

/** Settings: what is connected, how to end it, and how to connect one. */
export function AssistantCard({ connected, owner, pro, failed }: { connected: Exclude<Connected, null>; owner: string; pro: boolean; failed: boolean }) {
  const { settings: t, free } = getT("assistant");
  const lang = getLang();
  const on = (day: string) => formatDate(day, lang);
  return (
    <section id="assistants" className="scroll-mt-24 rounded-lg border border-border bg-card p-6" data-clarity-mask="True">
      <h2 className="text-base font-semibold">{t.title}</h2>
      <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{t.body}{!pro && ` ${free}`}</p>
      {failed && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t.failed}</p>}
      {connected === "unknown" ? (
        <p role="status" className="mt-4 text-sm">{t.unknown}</p>
      ) : (
        connected.length > 0 && (
          <ul className="mt-4 divide-y divide-border border-y border-border">
            {connected.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="text-sm">
                  <p className="font-medium">{appName(c.app)}</p>
                  <p className="text-muted-foreground">{fmt(t.connected, { date: on(c.since) })} {c.lastUsed ? fmt(t.used, { date: on(c.lastUsed) }) : t.unused}</p>
                </div>
                <form method="post" action="/api/mcp/disconnect">
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="owner" value={owner} />
                  <input type="hidden" name="lang" value={lang} />
                  <button type="submit" className={buttonVariants({ variant: "outline", className: "h-11 sm:h-9" })} aria-label={fmt(t.disconnectNamed, { app: appName(c.app), date: on(c.since) })}>{t.disconnect}</button>
                </form>
              </li>
            ))}
          </ul>
        )
      )}
      <a href={addToClaude()} target="_blank" rel="noopener" className={buttonVariants({ size: "lg", className: "mt-4" })}>
        {t.add}<span className="sr-only"> ({t.newTab})</span>
      </a>
      <p className="mt-4 text-sm text-muted-foreground">
        {t.chatgpt} <code className="rounded bg-muted px-1.5 py-0.5 break-all text-foreground select-all">{assistantAddress()}</code> {t.chatgptPlans}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{t.stays}</p>
    </section>
  );
}

/** For this many days a new connection is said out loud on My bids, in case somebody else made it. */
const FRESH_DAYS = 7;

/** One line above My bids: how to connect an assistant, or which ones were connected just now. Each by itself: a stranger's next to the member's own has to show. */
export function AssistantLine({ connected }: { connected: Connected }) {
  if (connected === null || connected === "unknown") return null;
  const t = getT("assistant").myBids;
  const fresh = connected.filter((c) => (daysUntil(c.since) ?? 0) >= -FRESH_DAYS);
  if (connected.length && !fresh.length) return null;
  const said = fresh.map((c) => fmt(t.fresh, { app: appName(c.app), date: formatDate(c.since, getLang()) }));
  return (
    <p className="mb-4 text-sm text-muted-foreground" data-assistant={fresh.length ? "fresh" : "offer"}>
      {fresh.length ? [...said, t.notYou].join(" ") : t.offer}{" "}
      <Link href="/dashboard/settings#assistants" prefetch={false} className="font-medium text-teal-700 underline">{fresh.length ? t.freshLink : t.offerLink}</Link>
    </p>
  );
}
