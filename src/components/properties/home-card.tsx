import Link from "@/i18n/link";
import { ArrowRight, Building2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { isoDay } from "@/lib/vendor-certs/rules";
import { activeProperties, buildAttention } from "@/lib/properties/rules";
import { loadCommandCentre } from "@/lib/properties/store";
import { getT } from "@/i18n/server";
import { fmt, plural } from "@/i18n/format";

/**
 * The PM home's way into the Property Command Centre, with the company's
 * real counts. The caller shows it only once the tables exist. If the read
 * fails, the card still links in, with no numbers rather than wrong ones.
 */
export async function CommandCentreCard({ userId, orgId }: { userId: string; orgId: string }) {
  const t = getT("properties");
  let summary: string | null = null;
  let hasProperties = false;
  try {
    const data = await loadCommandCentre({ userId, orgId });
    const count = activeProperties(data.properties).length;
    hasProperties = count > 0;
    if (hasProperties) {
      const items = buildAttention({ ...data, today: isoDay(new Date()) });
      summary = fmt(t.home.summary, {
        properties: plural(count, t.attention.properties),
        items: items.length ? plural(items.length, t.home.items) : t.home.clear,
      });
    }
  } catch (error) {
    console.error("[properties] home card read failed", error);
  }
  return (
    <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-teal-300 bg-teal-50/60 p-6">
      <div className="flex items-start gap-3">
        <span className="flex size-10 items-center justify-center rounded-md bg-teal-500 text-indigo">
          <Building2 className="size-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold">{t.home.title}</h2>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">{t.home.body}</p>
          {summary && <p className="mt-1 text-sm font-medium">{summary}</p>}
        </div>
      </div>
      <Link href={hasProperties ? "/pm-dashboard/properties" : "/pm-dashboard/properties/new"} className={buttonVariants({ size: "lg" })}>
        {hasProperties ? t.home.cta : t.home.setup} <ArrowRight className="size-4" />
      </Link>
    </section>
  );
}
