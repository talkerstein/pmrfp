import { assistantAddress, GRANTED } from "@/lib/assistant/apps";
import { ACCESS_LIVES, connectionIn, redeemCode, refreshKeys } from "@/lib/assistant/connections";
import { readForm } from "@/lib/assistant/form";
import { assistantDb, PRIVATE, whereItBroke } from "@/lib/assistant/gate";
import { checkStagingRateLimit } from "@/lib/d1/staging-rate-limit";

/**
 * POST from Claude's or ChatGPT's own servers: a code, or a refresh key, for
 * a fresh pair of keys (OAuth 2.1). One trip to the database, and none for a
 * key we never signed. Thirty times a minute for one connection at most.
 *
 * "invalid_grant" tells an app to throw its keys away and ask the member to
 * connect again. So it is only said about a key that is really dead. When we
 * can't tell, or it came too often, the answer is 503 and the app keeps what
 * it has.
 */
const no = (status: number, error: string) => Response.json({ error }, { status, headers: { ...PRIVATE, ...(status === 503 ? { "Retry-After": "30" } : {}) } });

export async function POST(request: Request) {
  const db = assistantDb();
  if (!db) return no(503, "temporarily_unavailable");
  const fields = await readForm(request);
  if (!fields) return no(400, "invalid_request");
  const field = (name: string) => fields.get(name) ?? "";
  if (fields.has("resource") && field("resource") !== assistantAddress()) return no(400, "invalid_target");
  const grant = field("grant_type");
  if (grant !== "authorization_code" && grant !== "refresh_token") return no(400, "unsupported_grant_type");
  try {
    const connection = grant === "authorization_code" ? connectionIn("code", field("code")) : connectionIn("refresh", field("refresh_token"));
    if (!connection) return no(400, "invalid_grant");
    if ((await checkStagingRateLimit("api-write", `assistant-keys:${connection}`)).status !== 204) return no(503, "temporarily_unavailable");
    const keys = grant === "authorization_code"
      ? await redeemCode(db, { code: field("code"), client: field("client_id"), returnTo: field("redirect_uri"), verifier: field("code_verifier") })
      : await refreshKeys(db, { refresh: field("refresh_token"), client: field("client_id") });
    if (!keys) return no(400, "invalid_grant");
    return Response.json(
      { access_token: keys.access, token_type: "Bearer", expires_in: ACCESS_LIVES / 1000, refresh_token: keys.refresh, scope: GRANTED },
      { headers: { ...PRIVATE, Pragma: "no-cache" } },
    );
  } catch (e) {
    console.error("[assistant] keys", whereItBroke(e));
    return no(503, "temporarily_unavailable");
  }
}
