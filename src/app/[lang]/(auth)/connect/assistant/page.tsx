import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getSession } from "@/lib/access/access";
import { assistantOpenTo } from "@/lib/assistant/apps";
import { assistantDb, memberOf } from "@/lib/assistant/gate";
import { allowPageFor, readWaiting, REQUEST_COOKIE, requestFields } from "@/lib/assistant/request";
import { signOutAction } from "@/lib/auth/actions";
import { ForgetMeOnLeave } from "@/lib/auth/me-client";
import { hasLocale, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { getT, setLangFrom } from "@/i18n/server";

// Which database there is, is a server setting the release is built without:
// a prebuilt copy of this page would say "not found" to everybody.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").assistant.allow.meta, robots: { index: false, follow: false } };
}

/** Who is signed in stands on this page, so Microsoft Clarity (after cookie consent) must not record it. */
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-4 rounded-xl border border-border bg-card p-6 text-sm break-words shadow-sm sm:p-8" data-clarity-mask="True">
      <ForgetMeOnLeave />
      <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
      {children}
    </div>
  );
}

/**
 * "Connect Claude to your company?" A member lands here after pressing
 * Connect in Claude or ChatGPT (api/mcp/authorize puts what the app asked in
 * a cookie), signs in when they have to, reads what the app gets to see, and
 * says yes or no. The form carries the whole request itself, so two of these
 * pages open at once never answer for each other.
 */
export default async function AllowAssistantPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ for?: string | string[] }> }) {
  const lang = await setLangFrom(params);
  if (!assistantDb()) notFound();
  const t = getT("assistant");
  const waiting = readWaiting((await cookies()).get(REQUEST_COOKIE)?.value, (await searchParams).for);
  if (typeof waiting === "string") return <Card title={t[waiting].title}><p className="text-muted-foreground">{t[waiting].body}</p></Card>;
  const { asked, later } = waiting;
  const here = allowPageFor(asked);

  const session = await getSession();
  if (!session) redirect(localizePath(`/sign-in?next=${encodeURIComponent(here)}`, lang));
  /** Signs out and comes back to this request. */
  const otherLogin = (
    <form action={signOutAction}>
      <input type="hidden" name="next" value={localizePath(here, lang)} />
      <button type="submit" className="py-1 font-medium text-teal-700 underline">{t.otherLogin}</button>
    </form>
  );
  const member = memberOf(session);
  if (!member) return <Card title={t.wrongLogin.title}><p className="text-muted-foreground">{fmt(t.wrongLogin.body, { email: session.profile.email })}</p>{otherLogin}</Card>;
  const company = member.organization.name;
  if (!assistantOpenTo(member.organization.slug)) return <Card title={t.closed.title}><p className="text-muted-foreground">{fmt(t.closed.body, { company })}</p>{otherLogin}</Card>;

  const a = t.allow;
  const app = asked.appName;
  const back = new URL(asked.returnTo);
  return (
    <Card title={fmt(a.title, { app, company })}>
      <div className="text-muted-foreground">
        <p>{fmt(a.as, { email: member.profile.email })}</p>
        {otherLogin}
      </div>
      {later && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{a.later}</p>}
      <div>
        <h2 className="font-semibold">{fmt(a.can, { app })}</h2>
        <ul className="mt-1.5 list-disc space-y-1 pl-5">
          {a.canDo.map((line) => <li key={line}>{line}</li>)}
        </ul>
        {!member.hasTradeAccess && <p className="mt-2">{t.free}</p>}
        <p className="mt-2 font-medium">{a.cannot}</p>
      </div>
      <p className="text-muted-foreground">{fmt(a.goesTo, { app })}</p>
      <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
        {back.protocol === "http:" && <>{a.local} </>}
        {fmt(a.careful, { app })}
      </p>
      <form method="post" action="/api/mcp/allow" className="space-y-4">
        {Object.entries({ ...requestFields(asked), owner: member.userId, lang }).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
        {/* Two clicks in two places: a page that slips this one under somebody's finger gets one. */}
        <label className="flex items-start gap-3 py-1 font-medium">
          <input type="checkbox" name="mine" value="yes" required className="size-5 shrink-0" />
          {fmt(a.mine, { app })}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {/* No comes first: it is what the Enter key presses. */}
          <button type="submit" name="answer" value="no" formNoValidate className={buttonVariants({ variant: "outline", size: "lg" })}>{a.no}</button>
          <button type="submit" name="answer" value="allow" className={buttonVariants({ size: "lg" })}>{a.yes}</button>
        </div>
      </form>
      <p className="text-xs text-muted-foreground">{fmt(a.answerTo, { host: back.host })}</p>
    </Card>
  );
}
