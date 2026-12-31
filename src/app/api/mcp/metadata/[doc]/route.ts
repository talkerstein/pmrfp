import { resourceDocument, signInDocument } from "@/lib/assistant/apps";
import { plain } from "@/lib/assistant/form";
import { assistantDb, PRIVATE } from "@/lib/assistant/gate";

/**
 * GET: the two public documents that tell Claude and ChatGPT how a member
 * signs in. Their addresses are fixed by the standards, under /.well-known;
 * src/proxy.ts sends those here.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const document = doc === "resource" ? resourceDocument() : doc === "sign-in" ? signInDocument() : null;
  return document && assistantDb() ? Response.json(document, { headers: PRIVATE }) : plain(404, "Not found");
}
