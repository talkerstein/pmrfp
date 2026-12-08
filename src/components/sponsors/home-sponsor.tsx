import { getSponsorSnapshot } from "@/lib/sponsors/data";
import { rotationSeed } from "@/lib/sponsors/model";
import { pickSponsorUnit } from "@/lib/sponsors/pick";
import { getLang, getT } from "@/i18n/server";
import { SponsorSeen } from "./sponsor-seen";

/**
 * The home page's one sponsor banner, shaped like the "pick your side"
 * tiles it sits beside (platform styles, not the Tailwind SponsorCard).
 * Same rules as every sponsor unit: labelled, rel="sponsored noopener",
 * the click goes through /go/<id> (counted, UTM-tagged), the view is
 * counted when the tile is on screen. The sponsor changes every hour
 * (model.rotationSeed). Renders nothing when no sponsor fits.
 */
export async function HomeSponsor({ market }: { market: "CA" | "US" }) {
  const lang = getLang();
  const unit = pickSponsorUnit({ placement: "home", market, seed: rotationSeed("home") }, await getSponsorSnapshot(), lang);
  if (!unit) return null;
  const label = getT("common").sponsor[unit.label];
  return (
    <a
      href={unit.href}
      target="_blank"
      rel="sponsored noopener"
      aria-label={`${label}: ${unit.name}`}
      data-sponsor={unit.id}
      data-placement={unit.placement}
      className="pf-card pf-vdoor pf-vad"
    >
      <span className="pf-vad-art">
        {unit.logo ? (
          // Sponsor logos are plain images from any https host (no next/image remote config).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={unit.logo} alt="" width={72} height={72} loading="lazy" decoding="async" />
        ) : (
          <span className="pf-vad-mono" aria-hidden>{unit.name.slice(0, 2).toUpperCase()}</span>
        )}
        <span className="pf-vad-name">{unit.name}</span>
        <span className="pf-vad-label">{label}</span>
      </span>
      <strong className="pf-h md" style={{ fontSize: 20 }}>{unit.headline}</strong>
      <span className="pf-mu">{unit.body}</span>
      <span className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{unit.cta}</span>
      <SponsorSeen s={unit.id} p={unit.placement} t={unit.trade} r={unit.region} />
    </a>
  );
}
