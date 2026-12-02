import type { ReactNode } from "react";
import { getLang, getT } from "@/i18n/server";
import type { PublicAdContext } from "@/lib/ads/context";
import type { PlacementId } from "@/lib/ads/placements";
import { serveAd } from "@/lib/ads/serve";
import { AdCard } from "./ad-card";
import { AdObserver } from "./ad-observer";

/**
 * The one way a page asks for a supplier ad:
 *   <AdSlot placement="opportunity_detail_supplier" context={ctx} fallback={<SponsorSlot .../>} />
 * With ads switched off (the default) this renders `fallback` exactly as the
 * page did before. Any failure also renders the fallback.
 */
export async function AdSlot({ placement, context, fallback = null, className }: { placement: PlacementId; context: PublicAdContext; fallback?: ReactNode; className?: string }) {
  const result = await serveAd({ ...context, placement });
  if (result.kind === "fallback") return <>{fallback}</>;
  if (result.kind === "empty") return null;
  const lang = getLang();
  return (
    <AdCard ad={result.ad} text={getT("supplierAds").card} lang={lang} className={className}>
      <AdObserver token={result.ad.token} preview={result.ad.preview} />
    </AdCard>
  );
}
