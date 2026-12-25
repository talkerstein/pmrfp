import { createMcpHandler } from "@modelcontextprotocol/server";
import { noteUse } from "@/lib/assistant/connections";
import { atTheDoor, enter, PRIVATE, whereItBroke, type Caller } from "@/lib/assistant/gate";
import { assistantServer, isWrite } from "@/lib/assistant/tools";

/**
 * The PMRFP plugin's one address (lib/assistant): Claude and ChatGPT send
 * every question and every change here, one message at a time. Nothing is
 * kept between two calls, so it runs the same on one server or on ten.
 *
 * Switched off, it answers 404 like any address that doesn't exist.
 */
const kit = createMcpHandler(({ authInfo }) => assistantServer(authInfo!.extra!.caller as Caller), {
  responseMode: "json",
  // What the kit has to say goes nowhere, except that something broke, and where.
  logger: {},
  onerror: (e) => console.error("[assistant] kit", whereItBroke(e)),
});

export async function POST(request: Request) {
  const entered = await enter(request, isWrite);
  if (entered instanceof Response) return entered;
  const { message, ...caller } = entered;
  // Beside the answer, not before it. If it fails, all that's lost is a day in "last used".
  const noted = noteUse(caller.db, caller.connection, message.method === "tools/call").catch(() => {});
  // The key itself stops at the gate: neither the kit nor a tool ever holds it.
  const answer = await kit.fetch(request, { authInfo: { token: "", clientId: caller.connection.app, scopes: [...caller.connection.may], extra: { caller } }, parsedBody: message });
  await noted;
  const headers = new Headers(answer.headers);
  for (const [name, value] of Object.entries(PRIVATE)) headers.set(name, value);
  return new Response(answer.body, { status: answer.status, headers });
}

/** Nothing to read here, and no session to end. Without a key the answer is still "sign in first": some apps look that way before they connect. */
export function GET(request: Request) {
  const door = atTheDoor(request);
  return door instanceof Response ? door : new Response(null, { status: 405, headers: { ...PRIVATE, Allow: "POST" } });
}
export const DELETE = GET;
