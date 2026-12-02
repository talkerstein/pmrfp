import { notFound } from "next/navigation";
import { getSession, type SessionContext } from "@/lib/access/access";

export const isAdminRole = (role: string | null | undefined): boolean => role === "admin" || role === "super_admin";

/**
 * For the platform's back-office screens (email previews, activity). They
 * stay admin-only even when the preview switch is on: anyone else gets a 404.
 */
export async function requirePlatformAdmin(): Promise<SessionContext> {
  const session = await getSession().catch(() => null);
  if (!session || !isAdminRole(session.profile.primary_role)) notFound();
  return session;
}
