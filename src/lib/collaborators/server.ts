import "server-only";
import type { D1Binding } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { growthAvailable } from "@/lib/growth/member-tables";
import { isDemoMode } from "@/lib/access/access";
import { SITE } from "@/lib/site";

/** The live database once deploy/vps/member-growth.sql is applied, else null (feature hidden). */
export async function collabDb(): Promise<D1Binding | null> {
  if (isDemoMode()) return null;
  return (await growthAvailable()) ? vpsAppDatabase() : null;
}

export function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || SITE.url).replace(/\/$/, "");
}
