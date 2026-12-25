"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { localizePath, type Locale } from "@/i18n/config";
import { useLang, useT } from "@/i18n/provider";

type Msgs = { unavailable: string; company: string; failed: string };

/** From a press until the browser has left. A press on another plan would close the payment page it is on its way to. */
let pressed = false;

async function go(
  endpoint: string,
  lang: Locale,
  setBusy: (b: boolean) => void,
  msgs: Msgs,
  body?: Record<string, unknown>,
) {
  if (pressed) return;
  const free = () => { pressed = false; setBusy(false); };
  pressed = true;
  setBusy(true);
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (json.url) {
      window.location.href = localizePath(json.url, lang);
      // Stripe takes a moment to load, and the button says so until then. It works again for someone
      // who comes back to this page as they left it, or who stopped it before Stripe came up.
      const back = (e: PageTransitionEvent) => { if (e.persisted) again(); };
      const again = () => { clearTimeout(stopped); window.removeEventListener("pageshow", back); free(); };
      const stopped = setTimeout(again, 10_000);
      window.addEventListener("pageshow", back);
      return;
    }
    toast.error(json.reason === "company_unavailable" ? msgs.company : (json.error ?? msgs.unavailable));
  } catch {
    toast.error(msgs.failed);
  }
  free();
}

export function ActivateButton({
  label,
  plan = "pro",
  interval = "annual",
  variant = "default",
  className,
}: {
  label?: string;
  plan?: "seo" | "pro" | "featured" | "realtor";
  interval?: "monthly" | "annual";
  variant?: "default" | "outline" | "accent";
  className?: string;
}) {
  const t = useT("dashClient").billing;
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="lg"
      variant={variant}
      disabled={busy}
      className={className}
      data-track="upgrade_clicked"
      data-plan={plan}
      data-where="billing"
      onClick={() => go("/api/stripe/checkout", lang, setBusy, t, { plan, interval })}
    >
      {busy ? t.redirecting : (label ?? t.activate)}
    </Button>
  );
}

/** Opens Stripe's own page for this company: the card, the receipts, the cancel button. */
export function ManageBillingButton({
  label,
  variant = "outline",
  size,
  className,
}: {
  label?: string;
  variant?: "outline" | "accent" | "link";
  size?: "lg";
  className?: string;
}) {
  const t = useT("dashClient").billing;
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  return (
    <Button variant={variant} size={size} className={className} disabled={busy} onClick={() => go("/api/stripe/portal", lang, setBusy, t, { lang })}>
      {busy ? t.opening : (label ?? t.manage)}
    </Button>
  );
}
