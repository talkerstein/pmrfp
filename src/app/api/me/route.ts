import { NextResponse } from "next/server";
import { getSession } from "@/lib/access/access";

export const dynamic = "force-dynamic";

/**
 * Who the browser is, as three yes/no answers about its own account and
 * nothing else (no id, name, email or company): signed in, has Trade Pro,
 * is a "just looking" account. Cached pages are built once for everyone, so
 * their header, menu and pricing buttons ask this once per page load
 * (lib/auth/me-client). Never cached: private, no-store.
 */
export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const session = await getSession();
    return NextResponse.json(
      { signedIn: !!session, pro: !!session?.hasTradeAccess, visitor: session?.profile?.primary_role === "visitor" },
      { headers },
    );
  } catch {
    return NextResponse.json({ signedIn: false, pro: false, visitor: false }, { headers });
  }
}
