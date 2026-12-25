"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/provider";
import { fmt } from "@/i18n/format";
import { badgeHtml, badgeImageUrl, badgeMarkdown, badgeTextLink } from "@/lib/badge/snippet";

/**
 * The /badge page's code box. Every snippet comes from lib/badge/snippet, so
 * the code here, on /dashboard/badge, in the dashboard card and in the badge
 * emails is the same: one link to the company's own profile (badge UTMs),
 * the company's name as the image alt / anchor text, nothing hidden.
 */
export function BadgeEmbed({
  base,
  slug,
  profileUrl,
  name,
  lang,
}: {
  base: string;
  slug: string;
  profileUrl: string;
  /** The company's name: the alt text and the text link's anchor. */
  name: string;
  lang?: "en" | "fr" | "es";
}) {
  const t = useT("partnersClient").badge;
  const input = { kind: "listed" as const, base, slug, pageUrl: profileUrl, name, lang };
  const img = badgeImageUrl(input);
  const imgDark = badgeImageUrl({ ...input, theme: "dark" });
  const html = badgeHtml(input);
  const htmlDark = badgeHtml({ ...input, theme: "dark" });
  const textLink = badgeTextLink(input);
  const signature = fmt(t.signature, { url: profileUrl });
  const markdown = badgeMarkdown(input);

  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-sm font-semibold">{t.preview}</h3>
        <div className="mt-3 flex flex-wrap items-center gap-6 rounded-lg border border-border bg-card p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={img} alt={t.previewLight} width={214} height={54} />
          <div className="rounded-lg bg-indigo p-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imgDark} alt={t.previewDark} width={214} height={54} />
          </div>
        </div>
      </div>

      <Snippet label={t.light} code={html} />
      <Snippet label={t.dark} code={htmlDark} />
      <Snippet label={t.textLink} code={textLink} />
      <Snippet label={t.email} code={signature} />
      <Snippet label={t.markdown} code={markdown} />
    </div>
  );
}

export function Snippet({ label, code, onCopied }: { label: string; code: string; onCopied?: () => void }) {
  const t = useT("partnersClient").snippet;
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      toast.success(t.toastCopied);
      setTimeout(() => setCopied(false), 1500);
      onCopied?.();
    } catch {
      toast.error(t.toastFailed);
    }
  }
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{label}</h3>
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? t.copied : t.copy}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg border border-border bg-secondary/40 p-3 text-xs leading-relaxed text-foreground/90"><code>{code}</code></pre>
    </div>
  );
}
