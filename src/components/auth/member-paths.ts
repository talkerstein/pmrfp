/**
 * A signed-in member's own pages, where "Join free" and "Start Trade Pro" send them instead.
 *
 * A plain file on purpose: server pages (/pricing) read these too, and every
 * export of a "use client" file reaches the server as a client reference, not
 * a string. Read from member-links.tsx, they crashed /fr/pricing and
 * /es/pricing (Dec 9 to 11, 2026). Guarded by
 * test/unit/server-imports-from-client-files.test.ts.
 */
export const MEMBER_DASHBOARD_PATH = "/dashboard";
export const MEMBER_BILLING_PATH = "/dashboard/billing";
