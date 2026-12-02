import { NextResponse } from "next/server";
import { getSession } from "@/lib/access/access";

export const dynamic = "force-dynamic";

/**
 * Whether the browser is signed in: one boolean, nothing about the account.
 * Cached pages are built once for everyone, so their menu asks this once per
 * page load to show a member the member menu (components/platform/platform-chrome).
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    return NextResponse.json({ signedIn: !!(await getSession()) }, { headers });
  } catch {
    return NextResponse.json({ signedIn: false }, { headers });
  }
}
