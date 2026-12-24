import { describe, expect, it, vi } from "vitest";

/**
 * Someone who pressed "Start 14-day free trial" landed on a sign-up page that
 * said "Plan: Free, $0" and "Free is a full membership, not a trial" (seen on
 * pmrfp.com Dec 23, 2026). The link carried the trial; the page never said so.
 * Now every step names it, for the one kind of company that can have it.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/actions", () => ({ signUpAction: vi.fn() }));

import { renderToStaticMarkup } from "react-dom/server";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { SignUpFlow, type SignupProps, type SignupRole } from "@/components/home-v3/signup-flow";
import { isStartTrialPath, startTrialPath, trialNextFromSignUp } from "@/lib/entitlement/gate";
import { TRIAL_DAYS } from "@/lib/entitlement/trial";

const NEXT = "/start-trial?source=pricing";
const LANGS = ["en", "fr", "es"] as Locale[];

/** React escapes quotes in text; compare against the same escaping. */
const esc = (s: string) => renderToStaticMarkup(<>{s}</>);

function page(lang: Locale, role: SignupRole | undefined, over: Partial<SignupProps> = {}) {
  const d = getDictionary(lang);
  return renderToStaticMarkup(
    <SignUpFlow
      lang={lang}
      t={d.v3Pages.signup}
      initialRole={role}
      roleFromLink={Boolean(role)}
      consent={d.auth.emailConsent}
      intent={null}
      next={NEXT}
      trial
      proInterval="monthly"
      award={null}
      google={false}
      nativeSignup
      turnstileSiteKey="test-key"
      signInHref="/sign-in"
      stats={{ open: 306, closing7: 1, trades: 45, regions: 88 }}
      trades={[{ slug: "hvac", name: "HVAC", n: 30 }]}
      regions={[{ slug: "toronto", name: "Toronto" }]}
      {...over}
    />,
  );
}

describe("sign-up after pressing the free trial button", () => {
  it.each(LANGS)("%s: names the trial and never calls the plan free or 'not a trial'", (lang) => {
    const t = getDictionary(lang).v3Pages.signup;
    const html = page(lang, "trade");
    for (const s of [t.trial.picked, t.trial.plan, t.trial.how]) expect(html).toContain(esc(s));
    // What they get is Trade Pro's list, not the free listing's.
    expect(html).toContain(esc(t.getPro));
    expect(html).toContain(esc(t.getsPro[0]));
    for (const s of [t.planFree, t.noteFree, t.planSub]) expect(html).not.toContain(esc(s));
    // Still carries the trial to the start page, and never asks for the paid plan.
    expect(html).toContain('name="next" value="/start-trial?source=pricing"');
    expect(html).not.toContain('name="plan"');
  });

  it("keeps the usual plan choice for everyone who did not ask for the trial", () => {
    const t = getDictionary("en").v3Pages.signup;
    const html = page("en", "trade", { trial: false, next: null });
    expect(html).toContain(esc(t.planFree));
    expect(html).toContain(esc(t.noteFree));
    for (const s of [t.trial.picked, t.trial.plan, t.trial.how]) expect(html).not.toContain(esc(s));
  });

  // trialRefusal: trade companies only.
  it.each(["supplier", "property_manager", "landlord", "general_contractor", "talent", "visitor"] as SignupRole[])("promises no trial to a %s, who cannot start one", (role) => {
    const t = getDictionary("en").v3Pages.signup;
    const html = page("en", role);
    for (const s of [t.trial.picked, t.trial.plan, t.trial.how]) expect(html).not.toContain(esc(s));
  });

  it("lets a paid plan picked on /pricing win over the trial", () => {
    const t = getDictionary("en").v3Pages.signup;
    const html = page("en", "trade", { intent: { plan: "pro", interval: "monthly", name: "Trade Pro" } });
    expect(html).not.toContain(esc(t.trial.picked));
    expect(html).toContain('name="plan" value="pro"');
  });

  it.each(LANGS)("%s: says the real trial length and that no card is needed", (lang) => {
    const { trial } = getDictionary(lang).v3Pages.signup;
    for (const s of [trial.picked, trial.plan, trial.how]) expect(s).toContain(String(TRIAL_DAYS));
    expect(trial.picked).toMatch(/no card|sans carte|sin tarjeta/i);
  });
});

describe("isStartTrialPath", () => {
  it("knows the page a trial sign-up goes on to, and nothing else", () => {
    expect(isStartTrialPath(startTrialPath("gate", "/rfps/roof-repair"))).toBe(true);
    expect(isStartTrialPath(trialNextFromSignUp({ plan: "trial", source: "pricing" }))).toBe(true);
    expect(isStartTrialPath("/start-trial")).toBe(true);
    for (const p of [null, undefined, "", "/checkout?plan=pro", "/start-trials", "/rfps/start-trial", "/start-trial/x"]) expect(isStartTrialPath(p)).toBe(false);
  });
});
