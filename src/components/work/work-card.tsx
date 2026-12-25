/* eslint-disable @next/next/no-img-element -- photos are pre-sized WebP files from the importer, served as they are */
import type { ImportedEntry } from "@/lib/portfolio-imports/types";
import { coverOf } from "@/lib/portfolio-imports/store";

export interface WorkCardData {
  href: string;
  title: string;
  service: string;
  kind: string;
  count: string | null;
  by: string | null;
  thumb: string;
  src: string;
  alt: string;
}

export function workCardData(entry: ImportedEntry, o: { href: string; kind: string; count: string | null; by: string | null }): WorkCardData {
  const cover = coverOf(entry);
  return { ...o, title: entry.title, service: entry.service, thumb: cover.thumb, src: cover.src, alt: cover.alt };
}

/** One imported entry as a card. Plain <img>: the files are already sized WebP. */
export function WorkCard({ c, eager = false }: { c: WorkCardData; eager?: boolean }) {
  return (
    <a className="pw-card" href={c.href}>
      <span className="ph">
        <img
          src={c.thumb}
          srcSet={`${c.thumb} 640w, ${c.src} 1600w`}
          sizes="(max-width: 560px) 50vw, 280px"
          alt={c.alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
        />
        <span className="kd">{c.kind}</span>
        {c.count && <span className="ct">{c.count}</span>}
      </span>
      <span className="bd">
        <span className="sv">{c.service}</span>
        <span className="ti">{c.title}</span>
        {c.by && <span className="by">{c.by}</span>}
      </span>
    </a>
  );
}
