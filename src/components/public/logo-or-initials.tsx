"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { loadsDirect } from "@/lib/images/direct";

/**
 * A company logo that fills its box, or the fallback (the company's
 * initials) when there is no logo or the file fails to load, so a card
 * never shows a broken image. next/image re-checks the src after
 * hydration, so a load that failed before React started still swaps.
 */
export function LogoOrInitials({
  src,
  alt = "",
  sizes,
  className,
  fallback,
}: {
  src: string | null | undefined;
  alt?: string;
  sizes: string;
  className?: string;
  fallback: ReactNode;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <>{fallback}</>;
  return <Image src={src} alt={alt} fill sizes={sizes} className={className} unoptimized={loadsDirect(src)} onError={() => setFailed(src)} />;
}
