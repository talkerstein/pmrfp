"use client";

import Link from "@/i18n/link";
import { useActionState, useEffect, useState } from "react";
import { localizePath } from "@/i18n/config";
import { StagingTurnstile } from "@/components/forms/staging-turnstile";
import { accountRecoveryTurnstileAction, customerLoginLinkTurnstileAction } from "@/lib/d1/staging-turnstile";
import { Building2, Hammer, HardHat, KeyRound, Package, Search, Home, UserRound } from "lucide-react";
import {
  forgotPasswordAction,
  finishNativeSignInLink,
  relinkSignupAction,
  resetPasswordAction,
  signInAction,
  signInLinkAction,
  signUpAction,
  type ActionState,
} from "@/lib/auth/actions";
import { onboardingPath, parseRoleChoice } from "@/lib/auth/oauth";
import { ContinueWithGoogle } from "@/components/forms/google-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useLang, useT } from "@/i18n/provider";

const initial: ActionState = {};

function Alert({ state }: { state: ActionState }) {
  if (state.error)
    return <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state.success)
    return <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{state.success}</p>;
  return null;
}

/** Tells the server action which language to answer in and redirect to. */
function LangField() {
  const lang = useLang();
  return <input type="hidden" name="lang" value={lang} />;
}

export function SignInForm({ next, startWithLink = false, passwordOnly = false, turnstileSiteKey, turnstileAction, nativeRecovery = false }: {
  next?: string | null;
  startWithLink?: boolean;
  passwordOnly?: boolean;
  turnstileSiteKey?: string;
  turnstileAction?: string;
  nativeRecovery?: boolean;
}) {
  const t = useT("auth").forms;
  const [useLink, setUseLink] = useState(startWithLink);
  if (passwordOnly) return <SignInPasswordForm next={nativeRecovery || turnstileAction ? next : undefined}
    passwordOnly turnstileSiteKey={turnstileSiteKey} turnstileAction={turnstileAction} nativeRecovery={nativeRecovery} />;
  if (useLink) {
    return (
      <div className="space-y-3">
        <SignInLinkForm next={next} requireTurnstile={Boolean(turnstileAction)} turnstileSiteKey={turnstileSiteKey} />
        <button type="button" className="w-full text-center text-sm font-medium text-teal-700 hover:underline" onClick={() => setUseLink(false)}>
          {t.passwordInstead}
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <SignInPasswordForm next={next} turnstileSiteKey={turnstileSiteKey} turnstileAction={turnstileAction} nativeRecovery={nativeRecovery} />
      <button type="button" className="w-full text-center text-sm font-medium text-teal-700 hover:underline" onClick={() => setUseLink(true)}>
        {t.linkInstead}
      </button>
    </div>
  );
}

function SignInLinkForm({ next, requireTurnstile, turnstileSiteKey }: {
  next?: string | null; requireTurnstile: boolean; turnstileSiteKey?: string;
}) {
  const t = useT("auth").forms;
  const [state, action, pending] = useActionState(signInLinkAction, initial);
  const [token, setToken] = useState("");
  return (
    <form action={action} className="space-y-4" data-form="sign-in-link">
      <Alert state={state} />
      <LangField />
      {next && <input type="hidden" name="next" value={next} />}
      <div className="space-y-1.5">
        <Label htmlFor="link-email">{t.email}</Label>
        <Input id="link-email" name="email" type="email" required autoComplete="email" />
      </div>
      {requireTurnstile && turnstileSiteKey && (
        <>
          <StagingTurnstile siteKey={turnstileSiteKey} action={customerLoginLinkTurnstileAction} attempt={state} onToken={setToken} />
          <input type="hidden" name="cf-turnstile-response" value={token} />
        </>
      )}
      <Button type="submit" className="w-full" disabled={pending || (requireTurnstile && !token)}>
        {pending ? t.sendingLink : t.sendLink}
      </Button>
    </form>
  );
}

export function FinishSignInLinkForm({ next }: { next?: string | null }) {
  const auth = useT("auth");
  const [state, action, pending] = useActionState(finishNativeSignInLink, initial);
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const value = url.hash.slice(1);
    setToken(current => current ?? (/^[a-f0-9]{64}$/.test(value) ? value : ""));
    if (url.hash) {
      url.hash = "";
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <LangField />
      {next && <input type="hidden" name="next" value={next} />}
      <input type="hidden" name="token" value={token ?? ""} />
      {token === "" && <p role="alert">{auth.signIn.linkError}</p>}
      <Button type="submit" className="w-full" disabled={pending || !token}>
        {pending ? auth.forms.signingIn : auth.forms.signIn}
      </Button>
      {(token === "" || state.error) && <Link href="/sign-in?error=link" className="text-sm underline">{auth.forms.sendLink}</Link>}
    </form>
  );
}

function SignInPasswordForm({ next, passwordOnly = false, turnstileSiteKey, turnstileAction, nativeRecovery = false }: {
  next?: string | null;
  passwordOnly?: boolean;
  turnstileSiteKey?: string;
  turnstileAction?: string;
  nativeRecovery?: boolean;
}) {
  const t = useT("auth").forms;
  const [state, action, pending] = useActionState(signInAction, initial);
  const [turnstileToken, setTurnstileToken] = useState("");
  const requireTurnstile = passwordOnly || Boolean(turnstileAction);
  const lang = useLang();
  const stagingPath = state.customerStagingPath ?? "/dashboard/saved-rfps";
  const stagingDashboard = localizePath(stagingPath, lang);
  useEffect(() => {
    if (state.stagingSignedIn) window.location.assign(stagingDashboard);
  }, [state.stagingSignedIn, stagingDashboard]);
  if (state.stagingSignedIn) return <Link href={stagingPath}>Continue to the staging dashboard</Link>;
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <LangField />
      {next && <input type="hidden" name="next" value={next} />}
      <div className="space-y-1.5">
        <Label htmlFor="email">{t.email}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t.password}</Label>
          {(!passwordOnly || nativeRecovery) && <Link href="/forgot-password" className="text-xs text-teal-700 hover:underline">
            {t.forgot}
          </Link>}
        </div>
        <Input id="password" name="password" type="password" required autoComplete="current-password" />
      </div>
      {requireTurnstile && turnstileSiteKey && (
        <>
          <StagingTurnstile siteKey={turnstileSiteKey} action={turnstileAction} attempt={state} onToken={setTurnstileToken} />
          <input type="hidden" name="cf-turnstile-response" value={turnstileToken} />
        </>
      )}
      {requireTurnstile && !turnstileSiteKey && <p role="alert">Sign-in is temporarily unavailable.</p>}
      <Button type="submit" className="w-full" disabled={pending || (requireTurnstile && !turnstileToken)}>
        {pending ? t.signingIn : t.signIn}
      </Button>
    </form>
  );
}

// Prestige-tone role picker. Industry-native labels — these are how
// people in each role describe themselves to peers, not how a SaaS sells
// them. Order: most common to least. Labels and hints live in messages/auth.
const ROLES = [
  { value: "trade", icon: HardHat },
  { value: "supplier", icon: Package },
  { value: "property_manager", icon: Building2 },
  { value: "landlord", icon: KeyRound },
  { value: "general_contractor", icon: Hammer },
  { value: "real_estate_agent", icon: Home },
  { value: "talent", icon: UserRound },
  { value: "visitor", icon: Search },
] as const;

export function SignUpForm({
  initialRole,
  next,
  lockRole = false,
  award,
  google = false,
}: {
  initialRole?: "trade" | "supplier" | "property_manager" | "visitor" | "real_estate_agent" | "general_contractor" | "landlord" | "talent";
  next?: string | null;
  /** Arrived from a paid-plan button: the role is decided, so don't show the picker. */
  lockRole?: boolean;
  /** Award notice a GC came from — prefills their first sub-trade package. */
  award?: string | null;
  /** Show "Continue with Google" (only when it's switched on in Supabase). */
  google?: boolean;
}) {
  const t = useT("auth").forms;
  const [state, action, pending] = useActionState(signUpAction, initial);
  const [role, setRole] = useState<string>(initialRole ?? "trade");
  // A GC is a buyer (same posting rights as a property manager) whose
  // organization is a 'builder'; the org type is set at onboarding.
  const isGc = role === "general_contractor";
  // A landlord is the same kind of buyer with a 'landlord' organization.
  const isLandlord = role === "landlord";
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <LangField />
      <input type="hidden" name="role" value={isGc || isLandlord ? "property_manager" : role} />
      {isGc && <input type="hidden" name="orgKind" value="builder" />}
      {isLandlord && <input type="hidden" name="orgKind" value="landlord" />}
      {isGc && award && <input type="hidden" name="award" value={award} />}
      {next && <input type="hidden" name="next" value={next} />}
      {!lockRole && (
      <div className="space-y-2">
        <Label>{t.iAm}</Label>
        <div className="grid gap-2">
          {ROLES.map((r) => (
            <button
              type="button"
              key={r.value}
              onClick={() => setRole(r.value)}
              className={cn(
                "flex items-center gap-3 rounded-lg border p-3 text-left transition-colors",
                role === r.value ? "border-teal-500 bg-teal-50" : "border-border hover:bg-secondary",
              )}
            >
              <r.icon className={cn("size-5", role === r.value ? "text-teal-600" : "text-muted-foreground")} />
              <span>
                <span className="block text-sm font-medium">{t.roles[r.value].label}</span>
                <span className="block text-xs text-muted-foreground">{t.roles[r.value].hint}</span>
              </span>
            </button>
          ))}
        </div>
        {role === "supplier" && (
          <Link href="/become-a-supplier" className="inline-block text-xs font-medium text-teal-700 hover:underline">
            {t.supplierInfo}
          </Link>
        )}
      </div>
      )}
      {google && role !== "talent" && (
        // The role rides to onboarding, where it's asked again (pre-selected) before anything is saved.
        <ContinueWithGoogle next={onboardingPath({ role: parseRoleChoice(role), award, next })} />
      )}
      <div className="space-y-1.5">
        <Label htmlFor="fullName">{t.fullName}</Label>
        <Input id="fullName" name="fullName" required autoComplete="name" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">{t.email}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">{t.password}</Label>
        <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      </div>
      <input type="text" name="company_website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? t.creating : t.createAccount}
      </Button>
    </form>
  );
}

export function ForgotPasswordForm({ native = false, turnstileSiteKey }: {
  native?: boolean; turnstileSiteKey?: string;
}) {
  const t = useT("auth").forms;
  const [state, action, pending] = useActionState(forgotPasswordAction, initial);
  const [turnstileToken, setTurnstileToken] = useState("");
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <LangField />
      <div className="space-y-1.5">
        <Label htmlFor="email">{t.email}</Label>
        <Input id="email" name="email" type="email" required autoComplete="email" />
      </div>
      {native && turnstileSiteKey && (
        <>
          <StagingTurnstile siteKey={turnstileSiteKey} attempt={state} onToken={setTurnstileToken}
            action={accountRecoveryTurnstileAction} />
          <input type="hidden" name="cf-turnstile-response" value={turnstileToken} />
        </>
      )}
      <Button type="submit" className="w-full" disabled={pending || (native && !turnstileToken)}>
        {pending ? t.sending : t.sendReset}
      </Button>
    </form>
  );
}

export function ResetPasswordForm({ native = false, signup = false, next }: {
  native?: boolean; signup?: boolean; next?: string | null;
}) {
  const t = useT("auth").forms;
  const [state, action, pending] = useActionState(resetPasswordAction, initial);
  const [token, setToken] = useState("");
  useEffect(() => {
    if (!native) return;
    const fragment = window.location.hash.slice(1);
    if (!/^[a-f0-9]{64}$/.test(fragment)) return;
    setToken(fragment);
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, [native]);
  if (signup && state.linkExpired) return <SignupLinkRenewal token={token} next={next} message={state.error} />;
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <LangField />
      {native && <input type="hidden" name="resetToken" value={token} />}
      {signup && <input type="hidden" name="flow" value="signup" />}
      {signup && next && <input type="hidden" name="next" value={next} />}
      <div className="space-y-1.5">
        <Label htmlFor="password">{t.newPassword}</Label>
        <Input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="confirm">{t.confirmPassword}</Label>
        <Input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
      </div>
      <Button type="submit" className="w-full" disabled={pending || (native && !token)}>
        {signup ? pending ? t.creating : t.createAccount : pending ? t.updating : t.updatePassword}
      </Button>
    </form>
  );
}

/**
 * The emailed sign-up link no longer works (expired, used or replaced). One tap
 * sends a new one to the address it was made for (relinkSignupAction); nothing
 * to type again. Signing in, or signing up again, stay one tap away.
 */
export function SignupLinkRenewal({ token, next, message }: { token: string; next?: string | null; message?: string }) {
  const auth = useT("auth");
  const [state, action, pending] = useActionState(relinkSignupAction, initial);
  const answered = Boolean(state.error || state.success);
  const back = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <div className="space-y-4" data-testid="signup-link-renewal">
      <Alert state={answered ? state : { error: message }} />
      {!state.success && (
        <form action={action}>
          <LangField />
          <input type="hidden" name="resetToken" value={token} />
          {next && <input type="hidden" name="next" value={next} />}
          <Button type="submit" className="w-full" disabled={pending || !token}>
            {pending ? auth.forms.sending : auth.forms.sendNewLink}
          </Button>
        </form>
      )}
      <p className="text-sm text-muted-foreground">
        {auth.signUp.haveAccount}{" "}
        <Link href={`/sign-in${back}`} className="font-medium text-foreground underline underline-offset-4">{auth.signUp.signIn}</Link>
      </p>
      {state.error && (
        <p className="text-sm">
          <Link href={`/sign-up${back}`} className="font-medium underline underline-offset-4">{auth.forms.signUpAgain}</Link>
        </p>
      )}
    </div>
  );
}
