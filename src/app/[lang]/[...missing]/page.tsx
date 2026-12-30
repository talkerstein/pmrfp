import { notFound } from "next/navigation";
import { setLangFrom } from "@/i18n/server";

/** Every address no other page answers: our own not-found page. Never kept, so made-up addresses can't fill the server's page store. */
export const dynamic = "force-dynamic";

export default async function Missing({ params }: { params: Promise<{ lang: string }> }) {
  await setLangFrom(params);
  notFound();
}
