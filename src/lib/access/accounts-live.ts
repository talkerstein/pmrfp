import { usesD1CustomerAuth } from "@/lib/d1/staging-config";
import { isSupabaseConfigured } from "@/lib/supabase/config";

/**
 * Do real accounts run here? The live server signs people in through D1 and
 * holds no Supabase keys, so `isSupabaseConfigured()` alone reads as "demo"
 * there, and a page that opens its paid numbers in demo mode opens them to
 * everyone. Every page that hides something behind a plan asks this instead.
 */
export function accountsLive(): boolean {
  return usesD1CustomerAuth() || isSupabaseConfigured();
}
