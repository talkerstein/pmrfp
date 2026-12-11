import type { Messages } from "@/i18n/dictionaries";
import { fmt, plural } from "@/i18n/format";
import type { AttentionItem, AttentionKind } from "@/lib/properties/rules";

/** The Command Centre's strings (src/i18n/messages/properties.ts). */
export type P = Messages["properties"];

/** "today", "tomorrow", "in 5 days", "3 days ago". Empty when there is no date. */
export function whenText(days: number | null, t: P["when"]): string {
  if (days === null) return "";
  if (days === 0) return t.today;
  if (days === 1) return t.tomorrow;
  if (days === -1) return t.yesterday;
  return days > 0 ? plural(days, t.inDays) : plural(-days, t.daysAgo);
}

const CTA: Record<AttentionKind, keyof P["attention"]["cta"]> = {
  task_overdue: "task",
  task_due: "task",
  task_urgent: "task",
  cert_expired: "cert",
  cert_expiring: "cert",
  vendor_no_cert: "cert",
  contract_ended: "contract",
  contract_ending: "contract",
  contract_window: "contract",
  rfp_closing: "rfp",
  bids_to_compare: "bids",
  no_roster: "roster",
};

/** One attention line in words: the sentence, an optional count, and the button label. */
export function attentionText(item: AttentionItem, t: P): { text: string; detail: string | null; cta: string } {
  const days = item.days ?? 0;
  const text = fmt(t.attention.kinds[item.kind], {
    subject: item.subject,
    when: whenText(item.days, t.when),
    days: plural(Math.abs(days), t.when.days),
  });
  const n = item.count ?? 0;
  const detail =
    item.kind === "rfp_closing" ? plural(n, t.attention.interested)
    : item.kind === "bids_to_compare" ? plural(n, t.attention.bids)
    : item.kind === "no_roster" ? plural(n, t.attention.properties)
    : null;
  return { text, detail, cta: t.attention.cta[CTA[item.kind]] };
}
