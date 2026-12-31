import "server-only";
/**
 * The door every call from Claude or ChatGPT comes through. Nothing behind
 * it runs for a key that is missing, made up, ended or disconnected, nor for
 * an account the site itself would turn away. All of it is asked again on
 * every single call: a ban, a new password or the end of a plan counts from
 * the next one.
 *
 * The member's website cookie is never read here, and the key never counts
 * anywhere else on the site.
 */
import type { SessionContext } from "@/lib/access/access";
import { FREE_SAVE_ROLES } from "@/lib/access/free-actions";
import { bidRoomDb } from "@/lib/bid-room/store";
import { D1ApiError, readD1Json, type D1Binding } from "@/lib/d1/contracts";
import { vpsDatabase } from "@/lib/d1/http-binding";
import { checkStagingRateLimit } from "@/lib/d1/staging-rate-limit";
import type { Organization } from "@/types/db";
import { readCustomerSession } from "../../../workers/d1-api/customer-session";
import { allowedOrigin, assistantOpenTo, assistantStage, BIDS, signInChallenge } from "./apps";
import { accountState, connectionOf, dropConnection, type Connection } from "./connections";

/** Every answer here is one member's own, or says something about their key. */
export const PRIVATE = { "Cache-Control": "private, no-store" } as const;
const MAX_BODY = 64 * 1024;

/** The live database, or null where the plugin doesn't exist: switched off, or a copy without one. */
export const assistantDb = (): D1Binding | null => (assistantStage() === "off" ? null : bidRoomDb());

export interface Member extends SessionContext {
  organization: Organization;
}

/**
 * A trade or supplier login that belongs to one company: who can open My bids,
 * and Settings to disconnect. Not a manager's login that joined a paying trade
 * company, which the site gives neither page.
 */
export function memberOf(session: SessionContext | null): Member | null {
  return session?.organization && (FREE_SAVE_ROLES as readonly string[]).includes(session.profile.primary_role) ? (session as Member) : null;
}

/** Whose call this is, for the tools. */
export interface Caller {
  db: D1Binding;
  member: Member;
  connection: Connection;
}

/** One message of the protocol. Only what the door looks at. */
export interface Message {
  id?: unknown;
  method?: unknown;
  params?: { name?: unknown };
}

/** A refusal, in the protocol's own shape so the assistant can read the sentence out. */
function refuse(status: number, message: string, headers: Record<string, string> = {}, code = -32000, id: unknown = null): Response {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, { status, headers: { ...PRIVATE, ...headers } });
}

const signIn = (dead: boolean) => refuse(401, dead ? "This connection to PMRFP has ended. Connect PMRFP again." : "Connect PMRFP first.", { "WWW-Authenticate": signInChallenge(dead) });
const later = () => refuse(503, "PMRFP can't be reached right now. Nothing was changed. Try again in a minute.", { "Retry-After": "30" });

/** What doesn't need the database: is the plugin on, does the call come from somewhere it may, and did it bring a key at all? */
export function atTheDoor(request: Request): { db: D1Binding; key: string } | Response {
  const db = assistantDb();
  if (!db) return refuse(404, "Not found");
  // A web page that guessed the address of a member's own browser can't call us with it.
  const origin = request.headers.get("origin");
  if (origin !== null && !allowedOrigin(origin)) {
    // If Claude or ChatGPT ever starts to send another one, this line is how we find out: see allowedOrigin.
    console.warn("[assistant] origin refused:", origin.slice(0, 80));
    return refuse(403, "Forbidden");
  }
  const key = /^Bearer ([\w.-]{1,200})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  return key ? { db, key } : signIn(false);
}

/** These two keep a line open for as long as they like, and we have nothing to say on it. */
const STREAMS: ReadonlySet<unknown> = new Set(["subscriptions/listen", "events/stream"]);

/** One message, of a sensible size. A list of them would be many calls for the price of one. */
async function readMessage(request: Request): Promise<Message | Response> {
  let body: unknown;
  try {
    body = await readD1Json(request, MAX_BODY);
  } catch (e) {
    return refuse(e instanceof D1ApiError ? e.status : 400, "PMRFP couldn't read that message.", {}, -32700);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return refuse(400, "Send one message at a time.", {}, -32600);
  const message = body as Message;
  return STREAMS.has(message.method) ? refuse(404, "Method not found", {}, -32601, message.id ?? null) : message;
}

/** No such account, or one that may not sign in: that is an answer. Everything else is an outage. */
const noSession = (e: unknown): null => {
  if (e instanceof D1ApiError && e.status < 500) return null;
  throw e;
};

/**
 * `isWrite`: does this message change something, or read a lot? Those are
 * counted apart, thirty a minute for one member. The rest gets 120.
 */
export async function enter(request: Request, isWrite: (message: Message) => boolean): Promise<(Caller & { message: Message }) | Response> {
  const door = atTheDoor(request);
  if (door instanceof Response) return door;
  const { db, key } = door;
  try {
    const connection = await connectionOf(db, key);
    if (!connection) return signIn(true);
    const message = await readMessage(request);
    const { userId } = connection;
    const [account, session, limit] = await Promise.all([
      accountState(vpsDatabase("auth"), userId),
      readCustomerSession(db, userId).catch(noSession),
      checkStagingRateLimit(!(message instanceof Response) && isWrite(message) ? "api-write" : "api-read", `assistant:${userId}`),
    ]);
    // Banned, no longer confirmed, or another password than the day they pressed Allow: it ends here, for good.
    if (account?.stamp !== connection.stamp) {
      await dropConnection(db, connection.id);
      return signIn(true);
    }
    const member = memberOf(session);
    if (!member) return signIn(true);
    if (!connection.may.includes(BIDS) || !assistantOpenTo(member.organization.slug)) return refuse(403, "The PMRFP plugin isn't open to this company yet.");
    if (limit.status === 429) return refuse(429, `That's a lot of calls. Try again in ${limit.retry} seconds.`, { "Retry-After": String(limit.retry) });
    if (limit.status !== 204) return later();
    // Only now, so that a message nobody can read is counted like any other.
    if (message instanceof Response) return message;
    return { db, member, connection, message };
  } catch (e) {
    console.error("[assistant] door", e instanceof D1ApiError ? e.code : whereItBroke(e));
    return later();
  }
}

/** An error's kind and place in our code. Never its message: that can quote what a member wrote, so the search starts behind it. */
export function whereItBroke(e: unknown): string {
  if (!(e instanceof Error)) return "unknown";
  const stack = e.stack ?? "";
  const message = stack.indexOf(e.message);
  const at = message < 0 ? undefined : /\n {4}(at .+)/.exec(stack.slice(message + e.message.length))?.[1];
  return at ? `${e.name} ${at}` : e.name;
}
