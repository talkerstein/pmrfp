import { closingCalendar } from "@/lib/bid-room/calendar";
import { RFP_SLUG } from "@/lib/d1/contracts";
import { localDays } from "@/lib/data/closing-day";
import { isPastContract } from "@/lib/data/fomo";
import { getRfpTeaser } from "@/lib/data/rfps";
import { checkPublicReadLimit, rateLimitResponse } from "@/lib/rate-limit";
import { cleanTenderTitle } from "@/lib/seo/rfp-meta";
import { SITE } from "@/lib/site";
import { hasLocale, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

/**
 * GET /api/bid-room/calendar?bid=<slug>&lang=<en|fr|es>: the closing date as a
 * calendar file. Public facts only (title, closing day, link to the tender
 * page), read from the shared board copy, so it asks nobody to sign in and
 * says nothing about who is bidding.
 */
export async function GET(request: Request) {
  const limited = await checkPublicReadLimit(request);
  if (limited) return rateLimitResponse(limited);
  const query = new URL(request.url).searchParams;
  const slug = query.get("bid") ?? "";
  const asked = query.get("lang") ?? "";
  const lang = hasLocale(asked) ? asked : "en";
  const missing = () => new Response("Not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  if (!RFP_SLUG.test(slug)) return missing();
  const tender = await getRfpTeaser(slug).catch(() => null);
  if (!tender || isPastContract(tender)) return missing();
  // Only a notice we read somewhere else has an "official notice" to check. A job posted here has its own page.
  const { noteHere, ...copy } = getDictionary(lang).bidRoom.calendar;
  const file = closingCalendar({
    slug: tender.slug,
    title: cleanTenderTitle(tender.title),
    deadline: tender.deadline,
    url: `${SITE.url.replace(/\/$/, "")}${localizePath(`/rfps/${tender.slug}`, lang)}`,
    today: localDays()(tender.province),
    copy: tender.sourceType === "public_source" ? copy : { ...copy, note: noteHere },
  });
  if (!file) return missing();
  return new Response(file, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      // Inline: an iPhone offers "Add to Calendar" instead of saving a file.
      "Content-Disposition": 'inline; filename="bid-closing-date.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
