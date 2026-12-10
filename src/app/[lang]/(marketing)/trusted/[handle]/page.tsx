import type { Metadata } from "next";
import { TrustedPageView, trustedPageMetadata } from "@/components/trusted/trusted-page-view";
import { setLangFrom } from "@/i18n/server";

// Owners' edits call revalidatePath; this is the fallback refresh.
export const revalidate = 300;

type Props = { params: Promise<{ handle: string; lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle, lang } = await params;
  return trustedPageMetadata(handle, lang);
}

export default async function TrustedPage({ params }: Props) {
  await setLangFrom(params);
  const { handle } = await params;
  return <TrustedPageView handle={handle} />;
}
