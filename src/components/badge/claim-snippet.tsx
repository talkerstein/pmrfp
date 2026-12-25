"use client";

import { Snippet } from "@/components/public/badge-embed";
import { CLAIM_PATH, type BadgePlatform, type KitTheme } from "@/lib/badge/kit";

/** Count a badge claim (/api/badge-kit/claim). Fire and forget: a failed count never blocks the copy. */
export function postBadgeClaim(theme: KitTheme, platform: BadgePlatform | null): void {
  fetch(CLAIM_PATH, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ theme, platform }),
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {});
}

/** A badge code box on a signed-in page: copying it counts one claim. */
export function ClaimSnippet({ label, code, theme }: { label: string; code: string; theme: KitTheme }) {
  return <Snippet label={label} code={code} onCopied={() => postBadgeClaim(theme, null)} />;
}
