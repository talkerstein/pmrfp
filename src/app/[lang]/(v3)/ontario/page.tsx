import type { Metadata } from "next";
import { ProvinceHub, provinceMetadata } from "@/components/public/province-hub";
import { PROVINCES } from "@/lib/data/province-hub";
import { setLangFrom } from "@/i18n/server";

// Counts come from the live board. A `revalidate` page on the VPS keeps its
// empty build-time copy (see test/unit/vps-live-data-pages.test.ts).
export const dynamic = "force-dynamic";

const def = PROVINCES.ontario;

export async function generateMetadata(): Promise<Metadata> {
  return provinceMetadata(def);
}

export default async function Page({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  return <ProvinceHub def={def} />;
}
