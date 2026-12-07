import { escHtml } from "@/lib/email/parts";
import { SUPPLIER_AD_PRODUCT } from "@/lib/ads/config";
import { FOUNDING_PRODUCT } from "@/lib/founding/config";
import { INTEL_PRODUCT } from "@/lib/intel/pricing";
import { FEATURED_PRODUCT } from "@/lib/marketplace/feature";
import { SPONSOR_PRODUCT } from "@/lib/sponsors/pricing";
import { SPOTLIGHT_PRODUCT } from "@/lib/spotlight/config";
import { adminLeadLink, roleLabel, type LeadEmail, type LeadRecord } from "./lead";

/**
 * The founder's morning email of people who stopped part-way
 * (docs/registration/BACKLOG.md, item 2): sign-ups that never confirmed their
 * email, accounts that never finished set-up, and checkouts opened and not
 * paid. People who finished set-up are left out: each of them already
 * produced a lead email (lib/registration/notify).
 *
 * Pure: the rows come from lib/registration/digest-data. Values people typed
 * are flattened to one capped line and escaped in the HTML. Nothing here is
 * sent to the people listed.
 */

const HOUR = 3_600_000;
const TORONTO = "America/Toronto";
/** Nobody is listed until their start is this old: they may still be mid-way. The next run picks them up. */
export const DIGEST_GRACE_MS = HOUR;
/** Longest period a manual run may ask for (`?hours=`). */
export const DIGEST_MAX_HOURS = 14 * 24;
/** Most people shown per section; the rest are counted. */
export const DIGEST_SECTION_LIMIT = 50;

export interface DigestWindow { from: Date; to: Date }

/**
 * The period one run covers. The schedule skips Saturday, so Sunday's run
 * covers two days and every other run one; consecutive runs meet without a
 * gap. The period ends an hour before the run. `hours` sets the length
 * instead (a missed day, a first run).
 */
export function digestWindow(now: Date, hours?: number | null): DigestWindow {
  const to = new Date(now.getTime() - DIGEST_GRACE_MS);
  const span = hours ?? (torontoWeekday(now) === "Sun" ? 48 : 24);
  return { from: new Date(to.getTime() - span * HOUR), to };
}

/** `?hours=` of a manual run: a whole number from 1 to DIGEST_MAX_HOURS, else null (the default period). */
export function parseDigestHours(value: string | null): number | null {
  if (!value || !/^\d{1,3}$/.test(value)) return null;
  const hours = Number(value);
  return hours >= 1 && hours <= DIGEST_MAX_HOURS ? hours : null;
}

function torontoWeekday(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, weekday: "short" }).format(d);
}

/** Filled in the sign-up form and never clicked the emailed link, so no account exists. */
export interface UnconfirmedSignup {
  email: string;
  name: string | null;
  role: string;
  buyerKind: LeadRecord["buyerKind"];
  /** The company typed on the sign-up form, when one was. */
  company: string | null;
  lang: string;
  signedUpAt: string;
}

/** Has an account (confirmed email, or Google) and never finished set-up. */
export interface UnfinishedAccount {
  userId: string;
  email: string;
  name: string | null;
  role: string;
  /** Buyers: the kind picked on the sign-up form, when known. */
  buyerKind: LeadRecord["buyerKind"];
  createdAt: string;
}

/** One Stripe Checkout page, as much as the digest needs. */
export interface CheckoutRow {
  id: string;
  /** Unix seconds. */
  created: number;
  status: "open" | "complete" | "expired" | null;
  email: string | null;
  userId: string | null;
  orgId: string | null;
  /** Readable product (checkoutProduct). */
  product: string;
  /** Smallest currency unit. */
  amount: number | null;
  currency: string | null;
  /** Unix seconds. */
  expiresAt: number | null;
}

/** One person who opened checkout in the period and has not paid since. */
export interface LeftCheckout {
  userId: string | null;
  email: string | null;
  orgId: string | null;
  /** The account's company, when the database has one. */
  company: string | null;
  product: string;
  amount: number | null;
  currency: string | null;
  /** The latest page they opened (unix seconds). */
  openedAt: number;
  /** Pages opened in the period. */
  times: number;
  /** "open": the latest page can still be paid, until expiresAt. */
  status: "open" | "expired";
  expiresAt: number | null;
}

export interface DigestInput {
  window: DigestWindow;
  unconfirmed: UnconfirmedSignup[];
  unfinished: UnfinishedAccount[];
  /** null: Stripe could not be read. Never shown as "none". */
  checkouts: LeftCheckout[] | null;
  /** Same period, for context: each of these produced a lead email. */
  finishedSetup: number;
  /** Same period: completed checkouts (paid, or discounted to zero). null when Stripe could not be read. */
  completedCheckouts: number | null;
}

/** Same shape as the lead email, so send.ts renders both alike. */
export type DigestEmail = LeadEmail;

/** What a checkout was for, from the metadata the site's checkout routes write. */
export function checkoutProduct(metadata: Record<string, string> | null | undefined, mode: string | null | undefined): string {
  const product = metadata?.product;
  if (product === INTEL_PRODUCT) return "Award Intelligence";
  if (product === SPONSOR_PRODUCT) return "Sponsorship";
  if (product === SUPPLIER_AD_PRODUCT) return "Supplier ad";
  if (product === FOUNDING_PRODUCT) return "Founding 500";
  if (product === FEATURED_PRODUCT) return "Marketplace featured listing";
  if (product === SPOTLIGHT_PRODUCT) return "Project Spotlight";
  if (metadata?.plan === "pro") return metadata.interval === "monthly" ? "Trade Pro monthly" : "Trade Pro annual";
  if (metadata?.plan === "featured") return "Featured annual";
  if (metadata?.plan === "realtor") return "Realtor Pro annual";
  return mode === "subscription" ? "Other subscription" : "Other payment";
}

/**
 * Checkout pages opened in the period that did not end in a payment, one
 * entry per person and product. A person who completed a page at or after
 * the one they left is not listed. `rows` should reach from the start of
 * the period to now, so a payment made after the period still counts.
 */
export function groupCheckouts(rows: CheckoutRow[], window: DigestWindow): { left: LeftCheckout[]; completed: number } {
  const from = window.from.getTime() / 1000;
  const to = window.to.getTime() / 1000;
  const inWindow = (r: CheckoutRow) => r.created >= from && r.created < to;
  const person = (r: CheckoutRow) => r.userId ?? r.email?.toLowerCase() ?? r.id;
  const completed = rows.filter((r) => r.status === "complete");
  const paidSince = (r: CheckoutRow) => completed.some((c) => person(c) === person(r) && c.created >= r.created);
  const groups = new Map<string, LeftCheckout>();
  for (const r of [...rows].sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))) {
    // A page with no status is not counted either way: it is not known to be unpaid.
    if (!inWindow(r) || (r.status !== "open" && r.status !== "expired") || paidSince(r)) continue;
    const key = `${person(r)}\n${r.product}`;
    const before = groups.get(key);
    groups.set(key, {
      userId: r.userId ?? before?.userId ?? null,
      email: r.email ?? before?.email ?? null,
      orgId: r.orgId ?? before?.orgId ?? null,
      company: null,
      product: r.product,
      amount: r.amount,
      currency: r.currency,
      openedAt: r.created,
      times: (before?.times ?? 0) + 1,
      status: r.status,
      expiresAt: r.expiresAt,
    });
  }
  return {
    left: [...groups.values()].sort((a, b) => b.openedAt - a.openedAt),
    completed: completed.filter(inWindow).length,
  };
}

/** One line, no control characters, capped with three dots. */
function flat(value: string | null | undefined, max = 120): string {
  const v = (value ?? "").replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ").replace(/\s+/g, " ").trim();
  const chars = Array.from(v);
  return chars.length > max ? chars.slice(0, max - 3).join("") + "..." : v;
}

const WHEN = new Intl.DateTimeFormat("en-US", {
  timeZone: TORONTO, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

/** SQLite's own "2026-12-06 16:02:00" is UTC; a JavaScript Date would read it as local time. */
const SQLITE_UTC = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

/** "Sat, Dec 5, 9:14 PM" in Toronto time; "time unknown" for a value that is not a date. */
function when(value: string | number | Date): string {
  const d = typeof value === "number" ? new Date(value * 1000)
    : new Date(typeof value === "string" && SQLITE_UTC.test(value) ? `${value.replace(" ", "T")}Z` : value);
  // ICU puts a narrow no-break space before AM/PM: a plain space reads the same everywhere.
  return Number.isNaN(d.getTime()) ? "time unknown" : WHEN.format(d).replace(/[  ]/g, " ");
}

function money(amount: number | null, currency: string | null): string | null {
  if (amount == null || !currency) return null;
  const dollars = (amount / 100).toLocaleString("en-CA", { minimumFractionDigits: amount % 100 ? 2 : 0, maximumFractionDigits: 2 });
  return `$${dollars} ${currency.toUpperCase()}`;
}

const LANGUAGE: Record<string, string> = { fr: "French", es: "Spanish" };

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** One listed person: a bold first line, a detail line, and an optional link. Text and HTML from the same values. */
interface Entry { head: string; detail: string[]; link?: { href: string; label: string } }

function section(title: string, note: string, entries: Entry[]): { text: string[]; html: string } {
  const shown = entries.slice(0, DIGEST_SECTION_LIMIT);
  const more = entries.length - shown.length;
  const text = [
    `${title} (${entries.length})`,
    note,
    ...shown.map((e) => `- ${[e.head, ...e.detail].join(" | ")}${e.link ? ` | ${e.link.label}: ${e.link.href}` : ""}`),
    ...(more > 0 ? [`And ${more} more.`] : []),
    "",
  ];
  const html = `<h2 style="margin:24px 0 4px 0;font-size:17px;line-height:24px;color:#0F172A">${escHtml(title)} (${entries.length})</h2>
<p style="margin:0 0 8px 0;font-size:14px;line-height:21px;color:#64748B">${escHtml(note)}</p>
<ul style="margin:0 0 8px 0;padding-left:18px">
${shown.map((e) => `<li style="margin:0 0 10px 0"><strong style="color:#0F172A">${escHtml(e.head)}</strong><br>${escHtml(e.detail.join(" | "))}${e.link ? `<br><a href="${escHtml(e.link.href)}" style="color:#282B59">${escHtml(e.link.label)}</a>` : ""}</li>`).join("\n")}
</ul>${more > 0 ? `\n<p style="margin:0 0 8px 0;font-size:14px">And ${more} more.</p>` : ""}`;
  return { text, html };
}

/**
 * The email, or null when there is nobody to list (no email that day). A
 * Stripe read that failed is reported, never shown as "no checkouts", so that
 * alone still produces an email.
 */
export function digestEmail(input: DigestInput, base: string): DigestEmail | null {
  const { unconfirmed, unfinished, checkouts, window } = input;
  if (!unconfirmed.length && !unfinished.length && checkouts !== null && !checkouts.length) return null;
  const root = base.replace(/\/+$/, "");
  const pendingList = `${root}/admin/users?stage=pending`;

  const parts: { text: string[]; html: string }[] = [];
  if (unconfirmed.length) {
    parts.push(section("Never confirmed their email",
      "They filled in the sign-up form and never clicked the link we emailed, so they have no account yet. The link works for 15 minutes; the check-email page lets them ask for a new one.",
      unconfirmed.map((p) => ({
        head: flat(p.name) || "Name not given",
        detail: [
          flat(p.email, 200),
          roleLabel(p.role, p.buyerKind),
          ...(flat(p.company) ? [`Company typed: ${flat(p.company)}`] : []),
          `Signed up ${when(p.signedUpAt)}`,
          ...(LANGUAGE[p.lang] ? [LANGUAGE[p.lang]] : []),
        ],
      }))));
  }
  if (unfinished.length) {
    parts.push(section("Have an account, did not finish set-up",
      "They confirmed their email (or used Google) and stopped before finishing set-up, so no lead email went out.",
      unfinished.map((a) => ({
        head: flat(a.name) || "Name not given",
        detail: [flat(a.email, 200), roleLabel(a.role, a.buyerKind), `Joined ${when(a.createdAt)}`],
        link: { href: adminLeadLink(root, a.userId), label: "Open account" },
      }))));
  }
  if (checkouts === null) {
    parts.push({
      text: ["Opened checkout, did not pay", "Stripe could not be read, so checkouts are not listed. Check the Stripe dashboard.", ""],
      html: `<h2 style="margin:24px 0 4px 0;font-size:17px;line-height:24px;color:#0F172A">Opened checkout, did not pay</h2>
<p style="margin:0 0 8px 0;font-size:14px;line-height:21px;color:#64748B">Stripe could not be read, so checkouts are not listed. Check the Stripe dashboard.</p>`,
    });
  } else if (checkouts.length) {
    parts.push(section("Opened checkout, did not pay",
      "They opened a Stripe checkout page in this period and have not paid since.",
      checkouts.map((c) => ({
        head: flat(c.company) || flat(c.email, 200) || "Email not known",
        detail: [
          ...(flat(c.company) && flat(c.email) ? [flat(c.email, 200)] : []),
          [c.product, money(c.amount, c.currency)].filter(Boolean).join(", "),
          `Opened ${when(c.openedAt)}${c.times > 1 ? ` (${c.times} times)` : ""}`,
          c.status === "open" && c.expiresAt ? `Page still open until ${when(c.expiresAt)}` : "Page expired",
        ],
        ...(c.userId ? { link: { href: adminLeadLink(root, c.userId), label: "Open account" } } : {}),
      }))));
  }

  const signups = unconfirmed.length + unfinished.length;
  const subject = `[PMRFP] Did not finish: ${count(signups, "sign-up")}, ${checkouts === null ? "checkouts unknown" : count(checkouts.length, "checkout")}`;
  const period = `Started between ${when(window.from)} and ${when(window.to)}, Toronto time. Anyone who finished set-up is not listed: you got a lead email for each.`;
  const context = `Same period: ${count(input.finishedSetup, "person", "people")} finished set-up, ${input.completedCheckouts === null ? "completed checkouts unknown" : count(input.completedCheckouts, "completed checkout")}.`;
  const link = unfinished.length ? pendingList : `${root}/admin/users`;
  const cta = unfinished.length ? "Open unfinished accounts" : "Open accounts";

  const text = [period, "", ...parts.flatMap((p) => p.text), context, "", `${cta}: ${link}`].join("\n");
  const bodyHtml = `<p style="margin:0 0 4px 0;font-size:15px">${escHtml(period)}</p>
${parts.map((p) => p.html).join("\n")}
<p style="margin:20px 0 0 0;font-size:14px">${escHtml(context)}</p>`;
  return { subject, text, bodyHtml, title: "Who stopped before finishing", link, cta };
}
