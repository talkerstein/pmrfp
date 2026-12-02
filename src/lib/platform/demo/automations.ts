import { TINT } from "@/lib/platform/demo/feed";

/**
 * Structure for the automations store demo (canvas boards D-Automations and
 * A-*). The product does not exist: no automation runs, nothing is sent and
 * no price is set. Copy lives in i18n/messages/platformAuto.ts; this file
 * only holds slugs, icons and colours, in the same order as `detail.items`.
 */
export const AUTO_HOME = "/platform/automations";

export const AUTOMATIONS = [
  { slug: "missed-call", icon: "phone", tint: TINT.mint },
  { slug: "reviews", icon: "star", tint: TINT.amber },
  { slug: "quote-follow-up", icon: "repeat", tint: TINT.lilac },
  { slug: "tender-calendar", icon: "calendar", tint: TINT.coral },
  { slug: "expiry", icon: "shield", tint: TINT.sky },
  { slug: "lead-inbox", icon: "mail", tint: TINT.mint },
  { slug: "invoices", icon: "dollar", tint: TINT.amber },
  { slug: "booking", icon: "clock", tint: TINT.lilac },
] as const;
export type AutomationSlug = (typeof AUTOMATIONS)[number]["slug"];

/** The other screens under /platform/automations/<slug>. */
export const AUTO_PAGES = ["bundles", "setup-1", "setup-2", "setup-3", "live", "checkout", "mine", "log", "results", "templates", "builder", "done-for-you", "property-managers", "suppliers"] as const;
export type AutoPage = (typeof AUTO_PAGES)[number];

export const AUTO_SCREENS: readonly string[] = [...AUTOMATIONS.map((a) => a.slug), ...AUTO_PAGES];
export const isAutoScreen = (v: string): boolean => AUTO_SCREENS.includes(v);
export const automationIndex = (slug: string): number => AUTOMATIONS.findIndex((a) => a.slug === slug);
