"use client";

import { useRef, useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Snippet } from "@/components/public/badge-embed";
import { postBadgeClaim } from "@/components/badge/claim-snippet";
import type { BadgePlatform, KitTheme } from "@/lib/badge/kit";
import { badgeHtml, badgeImageUrl, badgeTextLink, BADGE_SIZE } from "@/lib/badge/snippet";
import { cn } from "@/lib/utils";

export interface BadgeKitStrings {
  themeLabel: string;
  light: string;
  dark: string;
  preview: string;
  getBadge: string;
  copiedCode: string;
  copyFailed: string;
  codeLabel: string;
  codeLabelDark: string;
  textLinkLabel: string;
  platformsLabel: string;
  emailWebPerson: string;
}

/**
 * /dashboard/badge: the member's own badge, light or dark, its copy-paste
 * code (lib/badge/snippet: one link to their profile, their company name as
 * the alt, nothing hidden) and short install steps per website platform.
 * Copying the code counts one badge claim (/api/badge-kit/claim), once per
 * theme and platform per visit; a failed count never gets in the way.
 */
export function BadgeKit({
  base,
  slug,
  profileUrl,
  name,
  lang,
  platforms,
  mailto,
  strings: s,
}: {
  base: string;
  slug: string;
  profileUrl: string;
  name: string;
  lang: "en" | "fr" | "es";
  platforms: { id: BadgePlatform; title: string; desc: string }[];
  mailto: Record<KitTheme, string> | null;
  strings: BadgeKitStrings;
}) {
  const [theme, setTheme] = useState<KitTheme>("light");
  const [platform, setPlatform] = useState<BadgePlatform>(platforms[0]?.id ?? "custom");
  const [chosen, setChosen] = useState(false);
  const claimed = useRef(new Set<string>());

  const input = { kind: "listed" as const, base, slug, pageUrl: profileUrl, name, lang, theme };
  const code = badgeHtml(input);
  const img = badgeImageUrl(input);
  const { width, height } = BADGE_SIZE.listed;
  const active = platforms.find((p) => p.id === platform) ?? platforms[0];

  function claim() {
    const sent = chosen ? platform : null;
    const key = `${theme}:${sent ?? "none"}`;
    if (claimed.current.has(key)) return;
    claimed.current.add(key);
    postBadgeClaim(theme, sent);
  }

  async function getBadge() {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(s.copiedCode);
      claim();
    } catch {
      toast.error(s.copyFailed);
    }
  }

  return (
    <div className="space-y-8" data-section="badge-kit" data-theme={theme}>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">{s.preview}</h2>
          <div role="group" aria-label={s.themeLabel} className="inline-flex rounded-md border border-border p-0.5">
            {(["light", "dark"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={theme === v}
                onClick={() => setTheme(v)}
                className={cn("rounded px-3 py-1 text-sm font-medium", theme === v ? "bg-indigo text-white" : "text-muted-foreground hover:text-foreground")}
              >
                {v === "light" ? s.light : s.dark}
              </button>
            ))}
          </div>
        </div>
        <div className={cn("mt-3 flex items-center justify-center rounded-lg border border-border p-8", theme === "dark" ? "bg-indigo" : "bg-white")}>
          {/* The real badge image, as it will appear on the member's site. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt={name} width={width} height={height} />
        </div>
        <Button className="mt-4" onClick={getBadge}>
          <Copy className="size-4" aria-hidden />
          {s.getBadge}
        </Button>
      </div>

      <Snippet label={theme === "dark" ? s.codeLabelDark : s.codeLabel} code={code} onCopied={claim} />

      <div>
        <h2 className="text-sm font-semibold">{s.platformsLabel}</h2>
        <div role="tablist" aria-label={s.platformsLabel} className="mt-3 flex flex-wrap gap-2">
          {platforms.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              id={`badge-tab-${p.id}`}
              aria-selected={p.id === active?.id}
              aria-controls="badge-tab-panel"
              onClick={() => {
                setPlatform(p.id);
                setChosen(true);
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-medium",
                p.id === active?.id ? "border-indigo bg-indigo text-white" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {p.title}
            </button>
          ))}
        </div>
        {active && (
          <p id="badge-tab-panel" role="tabpanel" aria-labelledby={`badge-tab-${active.id}`} className="mt-3 rounded-lg border border-border bg-card p-4 text-sm leading-relaxed">
            {active.desc}
          </p>
        )}
        {mailto && (
          <a href={mailto[theme]} className="mt-3 inline-block text-sm font-medium text-teal-700 hover:underline">
            {s.emailWebPerson} →
          </a>
        )}
      </div>

      <Snippet label={s.textLinkLabel} code={badgeTextLink(input)} onCopied={claim} />
    </div>
  );
}
