"use client";

import { useEffect, useRef, useState } from "react";
import { homeEvent } from "@/lib/home-v2/track";
import { gaEvent } from "@/lib/tracking/ga-events";

export interface PriceOption {
  key: "monthly" | "annual";
  tab: string;
  price: string;
  per: string;
  note: string | null;
  href: string;
}

/**
 * The price, the monthly or yearly choice, and the button that buys exactly
 * what is shown. Counts one view when it is on screen and one click with the
 * interval; what happens after the click (checkout started, paid) is counted
 * on the server.
 */
export function ProPrice({ options, cta, second }: { options: PriceOption[]; cta: string; second: { label: string; href: string; role?: string } }) {
  const [key, setKey] = useState(options[0].key);
  const box = useRef<HTMLDivElement>(null);
  const o = options.find((x) => x.key === key) ?? options[0];

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((seen) => {
      if (!seen.some((e) => e.isIntersecting)) return;
      io.disconnect();
      homeEvent("home_pro_viewed", { place: "pro" });
    }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Our own count of the click comes from the site tracker (data-track below); this is only the GA4 copy.
  const clicked = () => gaEvent("upgrade_clicked", { where: `home_${o.key}`, plan: "pro" });

  return (
    <div ref={box} className="hv2-price">
      {options.length > 1 && (
        <fieldset className="hv2-price-tabs">
          <legend className="hv2-sr">Pay monthly or yearly</legend>
          {options.map((x) => (
            <label key={x.key}>
              <input type="radio" name="hv2-interval" value={x.key} checked={x.key === key} onChange={() => setKey(x.key)} />
              <span>{x.tab}</span>
            </label>
          ))}
        </fieldset>
      )}
      <p className="hv2-price-n" aria-live="polite">
        <strong>{o.price}</strong> <span>{o.per}</span>
        {o.note && <em>{o.note}</em>}
      </p>
      <div className="hv2-hero-ctas">
        <a href={o.href} className="pf-btn mint hv2-cta" data-track="upgrade_clicked" data-plan="pro" data-where={`home_${o.key}`} onClick={clicked}>{cta}</a>
        <a href={second.href} className="hv2-cta2" data-ev="home_cta_clicked" data-ev-place="pro" data-ev-role={second.role}>{second.label}</a>
      </div>
    </div>
  );
}
