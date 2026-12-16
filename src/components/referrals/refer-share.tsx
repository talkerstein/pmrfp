"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Link2, Mail, MessageCircle, Share2 } from "lucide-react";
import { INVITE_MAX, inviteMessage, shareTargets, type InviteLang } from "@/lib/referrals/rules";

export interface ReferShareLabels {
  linkLabel: string;
  copyLink: string;
  copied: string;
  messageLabel: string;
  resetMessage: string;
  copyMessage: string;
  shareVia: string;
  whatsapp: string;
  email: string;
  linkedin: string;
  more: string;
  privacy: string;
}

/** Counts a share (which channel only) for the member's own stats and the admin report. Best-effort. */
function countShare(channel: string) {
  try {
    void fetch("/api/referrals/share", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channel }),
      keepalive: true,
      credentials: "same-origin",
    });
  } catch {
    // Never blocks sharing.
  }
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    window.prompt("", text);
    return false;
  }
}

const BTN = "inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/**
 * The member's referral link, an editable invitation and one-tap sharing
 * (copy, WhatsApp, email, LinkedIn, and the phone's own share sheet where
 * the browser has one). Nothing is sent from PMRFP: every share opens the
 * member's own app.
 */
export function ReferShare({ link, lang, defaultText, subject, labels }: {
  link: string;
  lang: InviteLang;
  defaultText: string;
  subject: string;
  labels: ReferShareLabels;
}) {
  const [text, setText] = useState(defaultText);
  const [copied, setCopied] = useState<"link" | "message" | null>(null);
  const message = inviteMessage(text, link, lang);
  const targets = useMemo(() => shareTargets(message, link, subject), [message, link, subject]);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const flash = (which: "link" | "message") => {
    setCopied(which);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="space-y-4" data-section="refer-share">
      <div>
        <label htmlFor="refer-link" className="text-sm font-medium">{labels.linkLabel}</label>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2">
            <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            <input id="refer-link" readOnly value={link} className="min-w-0 flex-1 bg-transparent text-sm outline-none" onFocus={(e) => e.currentTarget.select()} />
          </div>
          <button
            type="button"
            className={`${BTN} border-indigo-700 bg-indigo-700 text-white hover:bg-indigo-600`}
            onClick={async () => {
              if (await copy(link)) flash("link");
              countShare("copy_link");
            }}
          >
            {copied === "link" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied === "link" ? labels.copied : labels.copyLink}
          </button>
        </div>
      </div>

      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <label htmlFor="refer-message" className="text-sm font-medium">{labels.messageLabel}</label>
          {text !== defaultText && (
            <button type="button" className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" onClick={() => setText(defaultText)}>
              {labels.resetMessage}
            </button>
          )}
        </div>
        <textarea
          id="refer-message"
          value={text}
          maxLength={INVITE_MAX}
          rows={4}
          onChange={(e) => setText(e.target.value)}
          className="mt-1.5 w-full rounded-md border border-border bg-background px-3 py-2 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      <div>
        <p className="text-sm font-medium">{labels.shareVia}</p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          <a className={BTN} href={targets.whatsapp} target="_blank" rel="noopener noreferrer" onClick={() => countShare("whatsapp")}>
            <MessageCircle className="size-4 text-teal-600" aria-hidden />{labels.whatsapp}
          </a>
          <a className={BTN} href={targets.email} onClick={() => countShare("email")}>
            <Mail className="size-4 text-indigo-500" aria-hidden />{labels.email}
          </a>
          <a className={BTN} href={targets.linkedin} target="_blank" rel="noopener noreferrer" onClick={() => countShare("linkedin")}>
            <span aria-hidden className="inline-flex size-4 items-center justify-center rounded-[3px] bg-indigo-500 text-[9px] font-bold leading-none text-white">in</span>{labels.linkedin}
          </a>
          <button
            type="button"
            className={BTN}
            onClick={async () => {
              if (await copy(message)) flash("message");
              countShare("copy_message");
            }}
          >
            {copied === "message" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
            {copied === "message" ? labels.copied : labels.copyMessage}
          </button>
          {canShare && (
            <button
              type="button"
              className={BTN}
              onClick={async () => {
                countShare("native");
                try {
                  await navigator.share({ title: subject, text: message });
                } catch {
                  // Closing the share sheet is not an error.
                }
              }}
            >
              <Share2 className="size-4" aria-hidden />{labels.more}
            </button>
          )}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">{labels.privacy}</p>
    </div>
  );
}
