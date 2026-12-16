/**
 * Portfolio entries imported from a company's own website by
 * scripts/portfolio-import. They live in the repository
 * (src/data/portfolio-imports/<directory-slug>.json, photos under
 * public/portfolio/<slug>/), so an import needs no database change and a
 * rollback is one command. They are never mixed into the company's own
 * posted projects (case_studies): pages label them as imported.
 */
export interface ImportedImage {
  id: string;
  alt: string;
  role: "before" | "after" | "progress" | "detail" | null;
  width: number;
  height: number;
  /** Up to 1600 px wide WebP under /portfolio. */
  src: string;
  /** Up to 640 px wide WebP. */
  thumb: string;
  /** Where the original was found: kept for attribution, never shown as a hotlink. */
  sourceUrl: string;
  sourcePage: string | null;
}

export interface ImportedEntry {
  slug: string;
  /** "project": the source presents it as one job. "showcase": an example of a service. */
  kind: "project" | "showcase";
  title: string;
  description: string;
  trade: string;
  /** PMRFP trade category slug, when the trade maps to one. */
  tradeSlug: string | null;
  service: string;
  sector: "residential" | "commercial" | "both" | "unknown";
  propertyType: string | null;
  city: string | null;
  workPerformed: string[];
  materials: string[];
  tags: string[];
  /** Image id of the cover. */
  cover: string;
  images: ImportedImage[];
  sourcePages: string[];
  /** When PMRFP first imported it (real time of the import, never backdated). */
  importedAt: string;
  /**
   * Where the photos came from. Absent or "website": the company's own website.
   * "job-records": photos from the company's job records (for example a
   * ServiceTitan export), shared with PMRFP by the company's agency.
   */
  origin?: "website" | "job-records";
  /** Month the job was completed (YYYY-MM), only when the job records state it. */
  completed?: string;
}

export interface ImportedPortfolio {
  /** The company's /directory slug. */
  slug: string;
  site: string;
  importId: string;
  importedAt: string;
  updatedAt: string;
  crawledAt: string;
  reviewedBy: string;
  permission: { basis: string; confirmedBy: string; confirmedOn: string };
  flagged: { id: string; concern: string }[];
  profileSuggestions: Record<string, unknown>;
  counts: { imagesDiscovered: number; imagesUnique: number; imagesApproved: number; rejected: number };
  entries: ImportedEntry[];
}

export interface ImportHistoryRow {
  importId: string;
  slug: string;
  site: string;
  action: "import" | "reimport" | "rollback";
  at: string;
  entries: number;
  images: number;
  by: string;
}

/** An entry with the company it belongs to. */
export interface WorkItem {
  orgSlug: string;
  entry: ImportedEntry;
}
