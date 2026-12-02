"use client";

import { startTransition, useActionState, useState } from "react";
import { Loader2, Reply } from "lucide-react";
import { replyToReviewAction, type ReplyFormState } from "@/lib/reviews/actions";
import { REPLY_MAX } from "@/lib/reviews/reply";
import { useT } from "@/i18n/provider";
import { fmt } from "@/i18n/format";

/** The company's one reply to a published review. Final once posted. */
export function ReviewReplyForm({ reviewId, reviewerName }: { reviewId: string; reviewerName: string }) {
  const t = useT("dashClient").reviewReply;
  const [state, action, pending] = useActionState(replyToReviewAction, {} as ReplyFormState);
  const [text, setText] = useState("");
  // On success the page re-renders with the saved reply in place of this form.
  if (state.done) return null;
  const id = `rr-${reviewId}`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="mt-3 space-y-2"
    >
      <input type="hidden" name="reviewId" value={reviewId} />
      <label htmlFor={id} className="block text-sm font-medium">{fmt(t.label, { name: reviewerName })}</label>
      <textarea
        id={id}
        name="reply"
        required
        rows={3}
        maxLength={REPLY_MAX}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t.placeholder}
        aria-describedby={`${id}-hint`}
        className="w-full rounded-lg border border-border bg-background px-3 py-2 text-base sm:text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {t.once} {text.length > REPLY_MAX - 200 && fmt(t.left, { n: REPLY_MAX - text.length })}
        </p>
        <button
          type="submit"
          disabled={pending || text.trim().length === 0}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Reply className="size-4" />}
          {pending ? t.posting : t.post}
        </button>
      </div>
      {state.error && <p role="alert" className="text-sm text-red-700">{t.errors[state.error]}</p>}
    </form>
  );
}
