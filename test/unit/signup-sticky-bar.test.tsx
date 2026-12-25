import { describe, expect, it, vi } from "vitest";

/**
 * The bar stuck to the bottom of the sign-up form (Dec 22, 2026). It used to
 * show "Step N of 4" beside one button, "Post an RFP free", which sent a trade
 * mid-sign-up to the property managers' RFP writer while the form's own
 * Continue sat below the fold. Now its button is the step's own action. The
 * check-your-email page (sign-up already sent) keeps its link out.
 */

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/actions", () => ({ signUpAction: vi.fn() }));

import { renderToStaticMarkup } from "react-dom/server";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { SignUpFlow, type SignupRole } from "@/components/home-v3/signup-flow";
import { SignupSticky } from "@/components/home-v3/signup-ui";

function page(lang: Locale, initialRole?: SignupRole) {
  const d = getDictionary(lang);
  return renderToStaticMarkup(
    <SignUpFlow
      lang={lang}
      t={d.v3Pages.signup}
      initialRole={initialRole}
      roleFromLink={Boolean(initialRole)}
      consent={d.auth.emailConsent}
      intent={null}
      next={null}
      proInterval="monthly"
      award={null}
      google={false}
      nativeSignup
      turnstileSiteKey="test-key"
      signInHref="/sign-in"
      stats={{ open: 314, closing7: 9, trades: 45, regions: 88 }}
      trades={[{ slug: "hvac", name: "HVAC", n: 30 }]}
      regions={[{ slug: "toronto", name: "Toronto" }]}
    />,
  );
}

/** The sticky bar's own markup (the form's footer has a Continue of its own). */
const bar = (html: string) => html.slice(html.indexOf('class="v3-sticky"'));

describe("the sign-up form's bottom bar", () => {
  it.each(["en", "fr", "es"] as Locale[])("never sends a %s visitor out of the form to the RFP writer", (lang) => {
    for (const role of [undefined, "trade", "supplier", "property_manager"] as (SignupRole | undefined)[]) {
      const html = bar(page(lang, role));
      expect(html).toContain("v3-sticky");
      expect(html).not.toContain("rfp-writer");
      expect(html).not.toContain(getDictionary(lang).v3Pages.signup.postFree);
    }
  });

  it("offers the step's own button: Continue before a role is picked, Continue with email on the details step", () => {
    const t = getDictionary("en").v3Pages.signup;
    expect(bar(page("en"))).toContain(`data-testid="signup-sticky-go">${t.cont}</button>`);
    expect(bar(page("en", "trade"))).toContain(`data-testid="signup-sticky-go">${t.contEmail}</button>`);
  });

  it("is a button, never a submit: the bar can't send the form by itself", () => {
    expect(bar(page("en", "trade"))).toMatch(/<button type="button" class="v3-pill mint" data-testid="signup-sticky-go">/);
  });

  it("still shows the step and the live counts", () => {
    const html = bar(page("en", "trade"));
    expect(html).toContain("314 contracts open.");
    expect(html).toContain("Step 2 of 4");
  });
});

describe("SignupSticky", () => {
  it("keeps a plain link for pages outside the form (check your email)", () => {
    const html = renderToStaticMarkup(<SignupSticky a="1 open." b="" meta="Done" cta={{ href: "/rfp-writer", label: "Post an RFP free" }} />);
    expect(html).toContain('<a href="/rfp-writer" class="v3-pill ghost">Post an RFP free</a>');
  });

  it("can show no button at all", () => {
    expect(renderToStaticMarkup(<SignupSticky a="1 open." b="" meta="Done" cta={null} />)).not.toMatch(/<a |<button/);
  });
});
