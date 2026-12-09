/**
 * The page numbers a pager shows: the first, the last, and the current page with one
 * on each side; null is a gap ("…"). Six pages or fewer are all shown. Before Dec 8
 * 2026 the list pages printed every page (504 buttons on /major-projects).
 */
export function pageWindow(page: number, pages: number): (number | null)[] {
  if (pages <= 6) return Array.from({ length: pages }, (_, i) => i + 1);
  const around = page === 1 ? [1, 2, 3] : page === pages ? [pages - 2, pages - 1, pages] : [page - 1, page, page + 1];
  const want = [...new Set([1, ...around, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  for (const n of want) {
    const prev = out[out.length - 1];
    if (typeof prev === "number" && n - prev > 1) out.push(n - prev === 2 ? prev + 1 : null);
    out.push(n);
  }
  return out;
}
