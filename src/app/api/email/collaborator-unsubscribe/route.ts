import { NextResponse } from "next/server";
import { UUID } from "@/lib/d1/contracts";
import { vpsAppDatabase } from "@/lib/d1/http-binding";
import { isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { verifyCollabUnsubscribe } from "@/lib/collaborators/email";
import { suppressForCollaborator } from "@/lib/collaborators/store";

const privateHeaders = { "cache-control": "private, no-store", "referrer-policy": "no-referrer" };

/**
 * The unsubscribe link in a collaborator email. GET = the link; POST = the
 * inbox's one-click button (RFC 8058). The address goes on the do-not-contact
 * list (email_suppressions, reason 'unsubscribe'), which every PMRFP sender
 * checks first.
 */
async function unsubscribe(request: Request): Promise<boolean> {
  const url = new URL(request.url);
  const id = url.searchParams.get("c");
  if (!id || !UUID.test(id) || !verifyCollabUnsubscribe(id, url.searchParams.get("t"))) return false;
  if (!isVpsLiveCustomerAuth()) return false;
  try {
    return await suppressForCollaborator(vpsAppDatabase(), id);
  } catch {
    return false;
  }
}

export async function GET(request: Request) {
  const ok = await unsubscribe(request);
  const msg = ok
    ? "Done. PMRFP won't send you emails at this address."
    : "That link isn't valid. Email info@pmrfp.com and we'll remove you by hand.";
  return new NextResponse(
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>PMRFP</title>` +
      `<div style="font-family:Arial,sans-serif;max-width:520px;margin:64px auto;padding:0 16px;color:#282B59">` +
      `<h1 style="font-size:20px">PMRFP</h1><p>${msg}</p><p><a href="https://pmrfp.com" style="color:#282B59">pmrfp.com</a></p></div>`,
    { status: ok ? 200 : 400, headers: { ...privateHeaders, "content-type": "text/html; charset=utf-8" } },
  );
}

export async function POST(request: Request) {
  const ok = await unsubscribe(request);
  return NextResponse.json({ ok }, { status: ok ? 200 : 400, headers: privateHeaders });
}
