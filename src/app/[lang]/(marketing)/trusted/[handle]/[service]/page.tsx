import type { Metadata } from "next";
import { TrustedPageView, trustedPageMetadata } from "@/components/trusted/trusted-page-view";
import { setLangFrom } from "@/i18n/server";

/**
 * One service from a realtor's trusted-trades page: the link an agent texts a
 * client who asked for "a painter". Same page, same rules, fewer trades.
 */
// Owners' edits call revalidatePath; this is the fallback refresh.
export const revalidate = 300;

type Props = { params: Promise<{ handle: string; service: string; lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, service, lang } = await params;
  return trustedPageMetadata(handle, lang, service);
}

export default async function TrustedServicePage({ params }: Props) {
  await setLangFrom(params);
  const { handle, service } = await params;
  return <TrustedPageView handle={handle} service={service} />;
}
