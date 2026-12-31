import { getSession } from "@/lib/access/access";
import { assistantOrigin } from "@/lib/assistant/apps";
import { disconnect } from "@/lib/assistant/connections";
import { plain, readForm } from "@/lib/assistant/form";
import { assistantDb, PRIVATE, whereItBroke } from "@/lib/assistant/gate";
import { UUID } from "@/lib/d1/contracts";
import { matchesCustomerOrigin } from "@/lib/d1/staging-config";
import { DEFAULT_LOCALE, hasLocale, localizePath } from "@/i18n/config";

/**
 * POST from Settings: end one connection. The row is gone before the answer
 * goes out, so the next call with its key is refused. Settings then shows
 * what is left, and says so when it didn't work.
 */
export async function POST(request: Request) {
  const db = assistantDb();
  if (!db) return plain(404, "Not found");
  if (!matchesCustomerOrigin(request)) return plain(403, "Forbidden");
  const fields = await readForm(request);
  const [id, owner, lang] = ["id", "owner", "lang"].map((name) => fields?.get(name) ?? "");
  let ended = false;
  try {
    const session = await getSession();
    if (UUID.test(id) && session?.userId === owner) ended = await disconnect(db, owner, id);
  } catch (e) {
    console.error("[assistant] disconnect", whereItBroke(e));
  }
  const settings = localizePath("/dashboard/settings", hasLocale(lang) ? lang : DEFAULT_LOCALE);
  return new Response(null, { status: 303, headers: { ...PRIVATE, Location: `${assistantOrigin()}${settings}${ended ? "" : "?assistant=failed"}#assistants` } });
}
