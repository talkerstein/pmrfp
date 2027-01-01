import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/i18n/link";
import { FinishSignInLinkForm, SignInForm } from "@/components/forms/auth-forms";
import { DemoNotice } from "@/components/forms/demo-notice";
import { ContinueWithGoogle } from "@/components/forms/google-button";
import { getSession } from "@/lib/access/access";
import { isGoogleAuthEnabled } from "@/lib/auth/google";
import { ForgetMeOnLeave } from "@/lib/auth/me-client";
import { safeNextPath } from "@/lib/auth/next";
import { nativeGoogleConfigured } from "@/lib/auth/vps-google";
import { authTurnstileSiteKey, isIsolatedD1Staging, isVpsLiveCustomerAuth, isVpsNativeAccountRecovery } from "@/lib/d1/staging-config";
import { customerTurnstileAction } from "@/lib/d1/staging-turnstile";
import { PHOTOS } from "@/lib/photos";
import { PLATFORM_HOME } from "@/lib/platform/nav";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";

/**
 * Canvas board "Sign in" (first column). The look is new; the forms are the
 * live ones (components/forms/auth-forms and the Google button), configured
 * exactly as on /sign-in, so sign-in, the emailed link, bot checks and
 * account recovery behave the same.
 */
export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").platformPeople.auth.metaTitle };
}

export default async function PlatformSignInPage({ params, searchParams }: { params: Promise<object>; searchParams: Promise<{ next?: string; error?: string; link?: string }> }) {
  await setLangFrom(params);
  const t = getT("platformPeople").auth;
  const live = getT("auth").signIn;
  const { next: rawNext, error, link } = await searchParams;
  const next = safeNextPath(rawNext) ?? PLATFORM_HOME;
  const session = await getSession().catch(() => null);
  const staging = isIsolatedD1Staging();
  const liveAuth = isVpsLiveCustomerAuth();
  const vpsGoogle = nativeGoogleConfigured();
  const google = !staging && (vpsGoogle || (!liveAuth && (await isGoogleAuthEnabled())));

  return (
    <div className="pf-navy pf-setwrap">
      <ForgetMeOnLeave />
      <section className="pf-dialog" style={{ maxWidth: 440, padding: 0, overflow: "hidden", borderRadius: 24 }}>
        <Image src={PHOTOS.roof.src} alt={PHOTOS.roof.alt} width={440} height={150} style={{ width: "100%", height: 150, objectFit: "cover" }} />
        <div className="pf-stack" style={{ padding: 28, gap: 12 }}>
          <h1 className="pf-h" style={{ fontSize: 30, letterSpacing: -1 }}>{t.h1a} <span className="pf-hl">{t.h1b}</span></h1>
          {session ? (
            <>
              <p className="pf-mu" style={{ margin: 0 }}>{t.signedIn}</p>
              <Link href={PLATFORM_HOME} className="pf-btn">{t.goHome}</Link>
            </>
          ) : (
            <>
              {(error === "google" || error === "link") && <p className="pf-tip" style={{ background: "var(--pf-red-bg)", color: "var(--pf-red)" }}>{error === "link" ? live.linkError : live.googleError}</p>}
              {google && <ContinueWithGoogle next={next} native={vpsGoogle} />}
              {liveAuth && link === "complete" ? (
                <FinishSignInLinkForm next={next} />
              ) : (
                <SignInForm
                  next={next}
                  startWithLink={error === "link"}
                  passwordOnly={staging}
                  nativeRecovery={isVpsNativeAccountRecovery()}
                  turnstileAction={liveAuth ? customerTurnstileAction : undefined}
                  turnstileSiteKey={staging || liveAuth ? authTurnstileSiteKey() : undefined}
                />
              )}
              <div className="pf-row" style={{ justifyContent: "space-between" }}>
                <Link href="/forgot-password" style={{ fontWeight: 700 }}>{t.forgot}</Link>
                <Link href="/sign-up" style={{ fontWeight: 700 }}>{t.join}</Link>
              </div>
              <DemoNotice />
            </>
          )}
        </div>
      </section>
    </div>
  );
}
