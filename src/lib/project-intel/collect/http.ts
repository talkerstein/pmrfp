/**
 * How the collector talks to a publisher: one polite, bounded, restartable
 * request at a time.
 *
 * - Per-host rate limit (requests/second from the source registry).
 * - Bounded retries with exponential backoff and jitter; Retry-After is
 *   honoured up to a cap, beyond which the run stops and resumes next time.
 * - Conditional requests (If-None-Match / If-Modified-Since) when the source
 *   gave us validators; a 304 is "nothing new", not an error.
 * - Access restrictions stop collection outright: 401/403/407/451, a bot
 *   wall or captcha page, or HTML where JSON was promised. The collector then
 *   marks the source blocked and files a review item; it never tries a
 *   different route on its own.
 */

export const PMRFP_DATA_UA = "PMRFP-data/1.0 (+https://pmrfp.com; info@pmrfp.com)";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
export type Sleep = (ms: number) => Promise<void>;

export class AccessRestrictedError extends Error {
  constructor(public readonly status: number, public readonly reason: string) {
    super(`access restricted (${status}): ${reason}`);
    this.name = "AccessRestrictedError";
  }
}

export class SourceHttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly retryable: boolean) {
    super(message);
    this.name = "SourceHttpError";
  }
}

export interface HttpPolicy {
  userAgent: string;
  timeoutMs: number;
  /** Attempts per request, including the first. */
  attempts: number;
  baseDelayMs: number;
  /** Longest wait the collector accepts (Retry-After or backoff) before giving up for this run. */
  maxDelayMs: number;
  /** Largest response body accepted, in bytes. */
  maxBytes: number;
}

export const DEFAULT_POLICY: HttpPolicy = {
  userAgent: PMRFP_DATA_UA,
  timeoutMs: 20_000,
  attempts: 3,
  baseDelayMs: 800,
  maxDelayMs: 30_000,
  maxBytes: 25 * 1024 * 1024,
};

export const realSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Spaces requests to the same host at no more than `rate` per second. */
export class HostLimiter {
  private next = new Map<string, number>();
  constructor(private readonly now: () => number = Date.now, private readonly sleep: Sleep = realSleep) {}

  async wait(url: string, ratePerSecond: number): Promise<void> {
    const host = new URL(url).host;
    const gap = 1000 / Math.max(0.1, ratePerSecond);
    const now = this.now();
    const at = Math.max(now, this.next.get(host) ?? 0);
    this.next.set(host, at + gap);
    if (at > now) await this.sleep(at - now);
  }
}

const BOT_WALL = /captcha|cf-chl|just a moment|are you a robot|access denied|attention required|radware|incapsula|perimeterx|ddos protection/i;

export interface FetchJsonOptions {
  policy?: Partial<HttpPolicy>;
  limiter: HostLimiter;
  hostRate: number;
  fetchImpl?: FetchLike;
  sleep?: Sleep;
  random?: () => number;
  etag?: string | null;
  lastModified?: string | null;
}

export type FetchJsonResult =
  | { status: "ok"; json: unknown; etag: string | null; lastModified: string | null; attempts: number }
  | { status: "not_modified"; attempts: number };

function retryAfterMs(header: string | null, now: number): number | null {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const at = Date.parse(header);
  return Number.isFinite(at) ? Math.max(0, at - now) : null;
}

async function readBounded(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new SourceHttpError(200, `response larger than ${maxBytes} bytes`, false);
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    bytes.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8").decode(bytes);
}

/** GET a JSON document under the collection policy. Throws AccessRestrictedError or SourceHttpError. */
export async function fetchJson(url: string, opts: FetchJsonOptions): Promise<FetchJsonResult> {
  const policy = { ...DEFAULT_POLICY, ...opts.policy };
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? realSleep;
  const random = opts.random ?? Math.random;
  let lastError: SourceHttpError | null = null;

  for (let attempt = 1; attempt <= policy.attempts; attempt++) {
    await opts.limiter.wait(url, opts.hostRate);
    const headers: Record<string, string> = { "User-Agent": policy.userAgent, Accept: "application/json" };
    if (opts.etag) headers["If-None-Match"] = opts.etag;
    if (opts.lastModified) headers["If-Modified-Since"] = opts.lastModified;

    let response: Response;
    try {
      response = await fetchImpl(url, { headers, redirect: "follow", signal: AbortSignal.timeout(policy.timeoutMs) });
    } catch (error) {
      lastError = new SourceHttpError(0, `network: ${(error as Error).message ?? "failed"}`.slice(0, 200), true);
      if (attempt < policy.attempts) await sleep(backoff(policy, attempt, random));
      continue;
    }

    if (response.status === 304) return { status: "not_modified", attempts: attempt };
    if ([401, 403, 407, 451].includes(response.status)) {
      throw new AccessRestrictedError(response.status, `HTTP ${response.status} from ${new URL(url).host}`);
    }
    if (response.status === 429 || response.status >= 500) {
      const wait = retryAfterMs(response.headers.get("retry-after"), Date.now()) ?? backoff(policy, attempt, random);
      lastError = new SourceHttpError(response.status, `HTTP ${response.status}`, true);
      if (wait > policy.maxDelayMs) throw new SourceHttpError(response.status, `HTTP ${response.status}; asked to wait ${Math.round(wait / 1000)}s, resuming next run`, true);
      if (attempt < policy.attempts) await sleep(wait);
      continue;
    }
    if (!response.ok) throw new SourceHttpError(response.status, `HTTP ${response.status}`, false);

    const type = response.headers.get("content-type") ?? "";
    const text = await readBounded(response, policy.maxBytes);
    const head = text.trimStart().slice(0, 600);
    if (head.startsWith("<") || /text\/html/i.test(type)) {
      throw new AccessRestrictedError(response.status, BOT_WALL.test(head) ? "bot wall or captcha page" : "HTML returned where JSON was expected");
    }
    try {
      return {
        status: "ok",
        json: JSON.parse(text),
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        attempts: attempt,
      };
    } catch {
      throw new SourceHttpError(response.status, "response was not valid JSON", false);
    }
  }
  throw lastError ?? new SourceHttpError(0, "no attempt made", true);
}

function backoff(policy: HttpPolicy, attempt: number, random: () => number): number {
  const base = policy.baseDelayMs * 2 ** (attempt - 1);
  return Math.min(policy.maxDelayMs, Math.round(base * (0.75 + random() * 0.5)));
}
