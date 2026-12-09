import type { SponsorUnit } from "@/lib/sponsors/pick";
import { SponsorSeen } from "./sponsor-seen";

/**
 * One sponsor unit in the platform's tile style (the home page's fourth door,
 * the live feed's in-list and side-column ads). Same rules as every sponsor
 * unit: labelled, rel="sponsored noopener", the click goes through /go/<id>
 * (counted, UTM-tagged with the spot's name), the view is counted once when
 * the tile is half on screen (SponsorSeen).
 */
export function SponsorTile({ unit, label, compact }: { unit: SponsorUnit; /** Translated (common.sponsor[unit.label]). */ label: string; /** Side-column size: smaller logo panel. */ compact?: boolean }) {
  return (
    <a
      href={unit.href}
      target="_blank"
      rel="sponsored noopener"
      aria-label={`${label}: ${unit.name}`}
      data-sponsor={unit.id}
      data-placement={unit.placement}
      className={`pf-card pf-vdoor pf-vad${compact ? " sm" : ""}`}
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
      <strong className="pf-h md" style={{ fontSize: compact ? 17 : 20 }}>{unit.headline}</strong>
      <span className="pf-mu">{unit.body}</span>
      <span className="pf-btn out sm" style={{ alignSelf: "flex-start" }}>{unit.cta}</span>
      <SponsorSeen s={unit.id} p={unit.placement} t={unit.trade} r={unit.region} />
    </a>
  );
}
