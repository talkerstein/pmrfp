"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "@/i18n/link";
import { useLang } from "@/i18n/provider";
import { fetchMe, forgetMe, type Me } from "@/lib/auth/me-client";
import type { BannerCopy } from "@/lib/entitlement/banner-copy";

/**
 * "Trial day 3 of 14 · 11 days left · what you've used" with an Upgrade
 * button, in every page's frame while a company is on its free trial, and a
 * calm "your trial ended" note after. It asks /api/trial/state once per page
 * load, and only once /api/me says someone is signed in, so public pages stay
 * static and a visitor's browser asks only what the header asks anyway. After
 * a trial starts, the page it returns to carries ?trial=started, which makes
 * the banner ask again right away.
 */
const FRESH_MS = 60_000;
/** `me` is the /api/me answer it was read under: once that is forgotten (sign-in, sign-out, trial start), so is this. */
let cache: { at: number; me: Me; lang: string; banner: BannerCopy | null } | null = null;

/** Reads the address bar, so a page built once for everyone needs it inside <Suspense>. */
export function TrialBanner() {
  const lang = useLang();
  const pathname = usePathname();
  const started = useSearchParams().get("trial") === "started";
  const [banner, setBanner] = useState<BannerCopy | null>(cache?.banner ?? null);

  useEffect(() => {
    if (!pathname || pathname.includes("/embed/")) return;
    if (started) forgetMe(); // they have Trade Pro access now: nothing kept from before counts
    let live = true;
    void fetchMe()
      .then(async (me) => {
        if (!live) return;
        if (!me.signedIn) {
          cache = null;
          setBanner(null);
          return;
        }
        if (cache && cache.me === me && cache.lang === lang && Date.now() - cache.at < FRESH_MS) {
          setBanner(cache.banner);
          return;
        }
        const r = await fetch(`/api/trial/state?lang=${lang}`, { credentials: "same-origin", cache: "no-store" });
        const d: { banner: BannerCopy | null } = r.ok ? await r.json() : { banner: null };
        cache = { at: Date.now(), me, lang, banner: d.banner };
        if (live) setBanner(d.banner);
      })
      .catch(() => {
        if (live) setBanner(null);
      });
    return () => {
      live = false;
    };
  }, [pathname, lang, started]);

  if (!banner) return null;
  const urgent = banner.tone !== "normal";
  const upgradeHref = "/dashboard/billing?plan=pro&interval=annual";
  return (
    <div
      role="status"
      data-section="trial-banner"
      data-tone={banner.tone}
      className={`border-b px-4 py-2 text-sm ${
        banner.kind === "expired"
          ? "border-border bg-muted/50 text-foreground"
          : urgent
            ? "border-amber-300 bg-amber-50 text-amber-950"
            : "border-teal-300 bg-teal-50 text-teal-950"
      }`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <span className="font-semibold">{banner.title}</span>
          {banner.detail && <span className="ml-2">{banner.detail}</span>}
          {banner.lostHead && (
            <div className="mt-1">
              <span>{banner.lostHead}</span>
              <ul className="ml-5 list-disc">
                {banner.lost.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <Link
            href="/pricing"
            className="text-xs underline underline-offset-2"
          >
            {banner.plansLabel}
          </Link>
          <Link
            href={upgradeHref}
            data-track="trial_banner_upgrade_clicked"
            data-source={banner.kind === "expired" ? "banner_expired" : "banner"}
            className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
          >
            {banner.upgradeLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
