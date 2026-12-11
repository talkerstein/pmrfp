import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** /api/cron/signup-digest: who may run it, what a dry run shows, when it sends. Synthetic data only. */

const h = vi.hoisted(() => ({
  mail: vi.fn<(m: { to: string; subject: string; html: string; text?: string }) => Promise<{ accepted: boolean }>>(async () => ({ accepted: true })),
  mailOn: vi.fn(() => true),
  load: vi.fn(),
}));
vi.mock("@/lib/email/smtp", () => ({
  hostingerMailConfigured: h.mailOn,
  HostingerDeliveryError: class extends Error {},
  sendHostingerMail: h.mail,
}));
vi.mock("@/lib/registration/digest-data", () => ({ loadDigestInput: h.load }));

import { GET } from "@/app/api/cron/signup-digest/route";
import type { DigestInput, DigestWindow } from "@/lib/registration/digest";

const SECRET = "local-cron-fixture";
const B = "6f1c2b9e-1d2a-4c3b-8e4f-5a6b7c8d9e02";

const call = (query = "", authorization: string | null = `Bearer ${SECRET}`) =>
  GET(new Request(`https://pmrfp.com/api/cron/signup-digest${query}`, { headers: authorization ? { authorization } : {} }));

function rows(window: DigestWindow, people: boolean): DigestInput {
  return {
    window,
    unconfirmed: people ? [{ email: "jordan@example.com", name: "Jordan Lee", role: "trade", buyerKind: null, company: null, lang: "en", signedUpAt: window.from.toISOString() }] : [],
    unfinished: people ? [{ userId: B, email: "sam@example.com", name: "Sam", role: "supplier", buyerKind: null, createdAt: window.from.toISOString() }] : [],
    checkouts: [],
    finishedSetup: 2,
    completedCheckouts: 0,
  };
}

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", SECRET);
  vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "enabled");
  vi.stubEnv("PMRFP_SIGNUP_DIGEST", "");
  h.mailOn.mockReturnValue(true);
  h.load.mockImplementation(async (window: DigestWindow) => rows(window, true));
});

afterEach(() => {
  vi.unstubAllEnvs();
  h.mail.mockClear();
  h.load.mockReset();
});

describe("signup digest route", () => {
  it("refuses a missing secret or a wrong bearer, and reads nothing", async () => {
    expect((await call("", "Bearer wrong")).status).toBe(401);
    expect((await call("", null)).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "");
    expect((await call()).status).toBe(503);
    expect(h.load).not.toHaveBeenCalled();
  });

  it("does nothing when switched off or off the live account path", async () => {
    vi.stubEnv("PMRFP_SIGNUP_DIGEST", "off");
    expect(await (await call()).json()).toEqual({ skipped: "switched off" });
    vi.stubEnv("PMRFP_SIGNUP_DIGEST", "");
    vi.stubEnv("PMRFP_VPS_LIVE_AUTH", "");
    expect(await (await call()).json()).toEqual({ skipped: "live accounts only" });
    expect(h.load).not.toHaveBeenCalled();
    expect(h.mail).not.toHaveBeenCalled();
  });

  it("a dry run returns counts only: no names, no addresses, no email", async () => {
    const response = await call("?dry=1");
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body).toMatchObject({ dry: true, signups: 2, unconfirmed: 1, unfinished: 1, checkouts: 0, finishedSetup: 2, completedCheckouts: 0 });
    expect(JSON.stringify(body)).not.toMatch(/@|Jordan|Sam/);
    expect(h.mail).not.toHaveBeenCalled();
  });

  it("sends one email when somebody is listed", async () => {
    const response = await call();
    expect(await response.json()).toMatchObject({ sent: true, signups: 2 });
    expect(h.mail).toHaveBeenCalledOnce();
    expect(h.mail.mock.calls[0][0].subject).toBe("[PMRFP] Did not finish: 2 sign-ups, 0 checkouts");
  });

  it("sends nothing on a day with nobody to list", async () => {
    h.load.mockImplementation(async (window: DigestWindow) => rows(window, false));
    expect(await (await call()).json()).toMatchObject({ sent: false, signups: 0 });
    expect(h.mail).not.toHaveBeenCalled();
  });

  it("a manual run may set the period; a bad value is refused", async () => {
    await call("?dry=1&hours=72");
    const window = h.load.mock.calls[0][0] as DigestWindow;
    expect(window.to.getTime() - window.from.getTime()).toBe(72 * 3_600_000);
    const refused = await call("?hours=999");
    expect(refused.status).toBe(400);
    expect(h.load).toHaveBeenCalledOnce();
  });

  it("fails visibly when mail is not set up or a read fails", async () => {
    h.mailOn.mockReturnValue(false);
    expect((await call()).status).toBe(503);
    expect(h.load).not.toHaveBeenCalled();
    h.mailOn.mockReturnValue(true);
    h.load.mockRejectedValue(new Error("database_query_unavailable"));
    const failed = await call();
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ error: "Digest unavailable" });
  });

  it("a delivery failure fails the run", async () => {
    h.mail.mockRejectedValueOnce(new Error("SMTP down"));
    expect((await call()).status).toBe(503);
  });
});
