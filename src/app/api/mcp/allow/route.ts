import { getSession } from "@/lib/access/access";
import { assistantOpenTo } from "@/lib/assistant/apps";
import { accountState, openConnection } from "@/lib/assistant/connections";
import { leaveFor, nothingToAllow, plain, readForm, toAllowPage } from "@/lib/assistant/form";
import { assistantDb, memberOf, whereItBroke } from "@/lib/assistant/gate";
import { answerTo, readConnectRequest } from "@/lib/assistant/request";
import { UUID } from "@/lib/d1/contracts";
import { vpsDatabase } from "@/lib/d1/http-binding";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { checkStagingRateLimit, stagingClientIp } from "@/lib/d1/staging-rate-limit";
import { DEFAULT_LOCALE, hasLocale } from "@/i18n/config";

/**
 * POST from our own Allow page: the member said yes or no. The form brings
 * the whole request and the member it was drawn for, and all of it is checked
 * again here. Yes makes the connection and hands the app a code; the app
 * trades it for its keys at /api/mcp/token.
 */
export async function POST(request: Request) {
  const db = assistantDb();
  if (!db) return plain(404, "Not found");
  // Only from our own page: another site can't press Allow for them.
  if (!matchesCustomerOrigin(request)) return plain(403, "Forbidden");
  const fields = await readForm(request);
  const given = fields?.get("lang");
  const lang = hasLocale(given) ? given : DEFAULT_LOCALE;
  const asked = fields && readConnectRequest(fields);
  if (!asked || "wrong" in asked) return nothingToAllow(lang);
  if (fields.get("answer") !== "allow") return leaveFor(answerTo(asked, { error: "access_denied" }));
  // The box above the buttons. A single click that another site lured onto this page can't do both.
  if (fields.get("mine") !== "yes") return toAllowPage(asked, lang);
  try {
    const ip = stagingClientIp(request.headers);
    const limit = await checkStagingRateLimit("auth-ip", ip && `assistant:${ip}`);
    if (limit.status !== 204) return toAllowPage(asked, lang, true);
    const owner = fields.get("owner") ?? "";
    // The password's date first, then the sign-in: a password that changes in between then ends this connection instead of slipping in.
    const account = UUID.test(owner) ? await accountState(vpsDatabase("auth"), owner) : null;
    const member = memberOf(await getSession());
    // Signed out since, or somebody else signed in on another tab: draw the page again, for whoever is there now.
    if (!account || member?.userId !== owner || !assistantOpenTo(member.organization.slug)) return toAllowPage(asked, lang);
    const { app, client, returnTo, challenge } = asked;
    const code = await openConnection(db, { userId: owner, app, client, returnTo, challenge, stamp: account.stamp });
    if (!code) return toAllowPage(asked, lang, true);
    console.info("[assistant]", asked.appName, "allowed");
    return leaveFor(answerTo(asked, { code }));
  } catch (e) {
    console.error("[assistant] allow", whereItBroke(e));
    return toAllowPage(asked, lang, true);
  }
}
