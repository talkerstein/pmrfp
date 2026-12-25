import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { recordOpen, isSendRef } from "@/lib/campaigns/holiday-2026/store";

/** A transparent 1x1 GIF. */
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/**
 * The holiday email's open image: marks the first open for this send. The
 * path carries only a random send token, never an id or an address. Image
 * blockers and privacy proxies make opens an undercount (or, with Apple Mail
 * Privacy Protection, an overcount): read them as a trend, not a fact.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  if (isSendRef(ref) && isVpsLiveCustomerAuth()) {
    try {
      await recordOpen(vpsAppDatabase(), ref);
    } catch {
      // Counting is best-effort.
    }
  }
  return new Response(new Uint8Array(GIF), {
    headers: { "content-type": "image/gif", "cache-control": "no-store, max-age=0", "x-robots-tag": "noindex, nofollow" },
  });
}
