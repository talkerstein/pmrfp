/**
 * The PMRFP plugin for Claude and ChatGPT: the switch, where it lives, and
 * which apps may connect. Pure: no database, no secrets, nothing fetched.
 */

export type AssistantStage = "off" | "pilot" | "members";

/**
 * The switch.
 *  - "off": every plugin address answers 404.
 *  - "pilot": only our own company can connect. No other member sees it.
 *  - "members": every trade and supplier account. The privacy policy then
 *    shows its section about it, so give that page a new date too.
 */
export const ASSISTANT_STAGE: AssistantStage = "pilot";

/**
 * Our own company, by its whole address in the public directory. Never by its
 * name: a listing with our name on it isn't always an account of ours.
 */
const PILOT = "talkerstein-consulting-f3196592";

/**
 * A test copy on this computer says where it runs, because the sign-in
 * documents have to name their own address. Only a loopback address counts,
 * so on the live server this setting could never lead a member anywhere else.
 */
function localOrigin(): string | null {
  const origin = process.env.PMRFP_ASSISTANT_LOCAL_ORIGIN;
  return origin && /^http:\/\/(?:127\.0\.0\.1|localhost):\d{2,5}$/.test(origin) ? origin : null;
}

export const assistantStage = (): AssistantStage => (localOrigin() ? "members" : ASSISTANT_STAGE);

/** Is the plugin on for this company? `company` is its directory address. */
export function assistantOpenTo(company: string | null | undefined, stage = assistantStage()): boolean {
  return stage === "members" || (stage === "pilot" && company === PILOT);
}

export const assistantOrigin = (): string => localOrigin() ?? "https://pmrfp.com";

/** The plugin's one address, exactly as Claude and ChatGPT keep it. If it changes, every member has to connect again. */
export const assistantAddress = (): string => `${assistantOrigin()}/api/mcp`;

/** The one permission there is. A property manager's version gets its own, so a trade's assistant can never post a job. */
export const BIDS = "bids";
/** Stay connected until the member disconnects. It belongs in the sign-in server's document only. */
const STAY_CONNECTED = "offline_access";
export const GRANTED = `${BIDS} ${STAY_CONNECTED}`;

export type AppId = "claude" | "claudeCode" | "chatgpt";

interface App {
  id: AppId;
  name: string;
  /** The web address the app gives as its name: its own public ID document. */
  document: string;
  returnsTo: (address: string) => boolean;
  /** Connections made before this moment are dead. Moving it to today cuts every connection of one app, in one deploy. */
  since: string;
  /** Only while the plugin is ours alone, or on a test copy. */
  testOnly?: true;
}

/**
 * Who may connect. Each app's ID document names where it takes the answer,
 * and both are pinned here as whole addresses instead of fetched: our server
 * never opens an address somebody typed into a link. Claude's two were read
 * on Dec 24, 2026; ChatGPT's are in OpenAI's sign-in guide
 * (developers.openai.com/plugins/build/auth). If one of them moves,
 * connecting stops with "unknown app", and this list is the place to look.
 */
const APPS: readonly App[] = [
  {
    id: "claude",
    name: "Claude",
    document: "https://claude.ai/oauth/mcp-oauth-client-metadata",
    returnsTo: (address) => address === "https://claude.ai/api/mcp/auth_callback",
    since: "2026-12-24",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    document: "https://chatgpt.com/oauth/client.json",
    returnsTo: (address) => address === "https://chatgpt.com/connector_platform_oauth_redirect",
    since: "2026-12-24",
  },
  {
    // A program on the member's own computer, at a port that changes every
    // time. Nothing proves which program is listening there, so members
    // connect through Claude itself.
    id: "claudeCode",
    name: "Claude Code",
    document: "https://claude.ai/oauth/claude-code-client-metadata",
    // canParse: port 99999 has the right shape and isn't an address.
    returnsTo: (address) => /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d{1,5})?\/callback$/.test(address) && URL.canParse(address),
    since: "2026-12-24",
    testOnly: true,
  },
];

/** The app behind a request, or null for one we don't know or that wants the answer somewhere else. */
export function findApp(document: string, returnTo: string, stage = assistantStage()): { id: AppId; name: string } | null {
  const app = APPS.find((a) => a.document === document && a.returnsTo(returnTo));
  if (!app || (app.testOnly && stage === "members" && !localOrigin())) return null;
  return { id: app.id, name: app.name };
}

export const appName = (id: AppId): string => APPS.find((a) => a.id === id)?.name ?? "PMRFP plugin";

/** Milliseconds. An app that is no longer on the list has no working connections. */
export const cutOff = (id: AppId): number => Date.parse(APPS.find((a) => a.id === id)?.since ?? "9999-01-01");

/** Browsers send an Origin; the two companies' servers mostly don't. One that is sent has to be one of these. */
export const allowedOrigin = (origin: string): boolean => [assistantOrigin(), "https://claude.ai", "https://claude.com", "https://chatgpt.com"].includes(origin);

/** What the plugin protects, and who signs people in (RFC 9728). */
export const resourceDocument = () => ({
  resource: assistantAddress(),
  resource_name: "PMRFP",
  authorization_servers: [assistantOrigin()],
  scopes_supported: [BIDS],
  bearer_methods_supported: ["header"],
});

/** How to sign in (RFC 8414). Claude and ChatGPT both refuse a server that leaves out one of the last four lines. */
export const signInDocument = () => ({
  issuer: assistantOrigin(),
  authorization_endpoint: `${assistantAddress()}/authorize`,
  token_endpoint: `${assistantAddress()}/token`,
  scopes_supported: [BIDS, STAY_CONNECTED],
  response_types_supported: ["code"],
  grant_types_supported: ["authorization_code", "refresh_token"],
  token_endpoint_auth_methods_supported: ["none"],
  code_challenge_methods_supported: ["S256"],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
});

/** The header that makes Claude and ChatGPT offer "Connect". `dead`: a key was sent, and it no longer works. */
export function signInChallenge(dead: boolean): string {
  const where = `resource_metadata="${assistantOrigin()}/.well-known/oauth-protected-resource/api/mcp"`;
  return `Bearer ${where}, scope="${BIDS}"${dead ? ', error="invalid_token", error_description="Connect PMRFP again."' : ""}`;
}
