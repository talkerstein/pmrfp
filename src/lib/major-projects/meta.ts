import type { Messages } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/format";
import { compactDollars } from "@/lib/data/fomo";
import type { MajorProjectStatus } from "@/lib/major-projects/model";

/**
 * A project page's search description. Many permits and applications name no
 * owner, state no value or have no known status: those parts are left out, so
 * Google never shows "Owner: —" or "status unknown".
 */
export function projectDescription(
  p: { name: string; status: MajorProjectStatus; estValueCad: number | null; owner: string | null },
  m: Messages["majorProjects"],
  lang: Locale,
): string {
  const facts = [
    p.status === "unknown" ? null : m.statuses[p.status].toLowerCase(),
    p.estValueCad ? compactDollars(p.estValueCad, lang) : null,
  ].filter(Boolean);
  const owner = p.owner?.trim();
  return fmt(m.meta.projectDescription, {
    name: p.name,
    detail: facts.length ? fmt(m.meta.projectDetail, { facts: facts.join(", ") }) : "",
    owner: owner ? ` ${fmt(m.meta.projectOwner, { owner })}` : "",
  });
}
