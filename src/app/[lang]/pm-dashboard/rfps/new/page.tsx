import { requireRole } from "@/lib/access/access";
import { getCategories, getRegions, getPropertyTypes } from "@/lib/data/taxonomy";
import { getVisitorGeo } from "@/lib/visitor-geo.server";
import { visitorRegionSlug } from "@/lib/visitor-geo";
import { PageHeader } from "@/components/dashboard/stat-card";
import { RfpPostForm, type RfpPostDefaults } from "@/components/forms/rfp-post-form";
import { GcPackageForm, type GcPackageDefaults } from "@/components/forms/gc-package-form";
import { getRfpTemplate } from "@/lib/seo/rfp-templates";
import { localizeRfpTemplate } from "@/lib/seo/rfp-templates.fr";
import { getLang } from "@/i18n/server";
import { getLinkableAward, regionSlugById } from "@/lib/gc/data";
import { parseAwardRef } from "@/lib/gc/packages";
import { pmJobAlertsEnabled } from "@/lib/pm-jobs/alerts";
import { retenderDefaults } from "@/lib/contracts/server";
import { postAgainDefaults } from "@/lib/pm-jobs/post-again-server";
import { SITE } from "@/lib/site";
import { similarWorkDefaults } from "@/lib/portfolio-imports/rfp";
import type { Metadata } from "next";
import { getT, setLangFrom } from "@/i18n/server";
import { getDictionary } from "@/i18n/dictionaries";
import { hasLocale } from "@/i18n/config";
import { fmt } from "@/i18n/format";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  return { title: getDictionary(hasLocale(lang) ? lang : "en").pm.newRfp.metaTitle };
}

export default async function NewRfpPage({
  searchParams, params }: {
  searchParams: Promise<{ template?: string; draft?: string; kind?: string; award?: string; contract?: string; again?: string; similar?: string; category?: string; region?: string }>;
} & { params: Promise<object> }) {
  await setLangFrom(params);
  const t = getT("pm").newRfp;
  const session = await requireRole(["property_manager", "real_estate_agent"]);
  const [{ template: templateSlug, draft, kind, award: awardParam, contract, again, similar, category, region }, categories, regions, propertyTypes, geo] = await Promise.all([
    searchParams,
    getCategories(),
    getRegions(),
    getPropertyTypes(),
    getVisitorGeo(),
  ]);
  // Where the manager is browsing from: a starting point for province/region.
  const home = visitorRegionSlug(geo);
  // ?region= (the place they searched on the home) wins over where they are browsing from.
  const picked = region ? regions.find((r) => r.slug === region) : undefined;
  const geoDefaults: RfpPostDefaults = picked
    ? { regionSlug: picked.slug, ...(picked.province ? { province: picked.province } : {}) }
    : {
        ...(geo.province ? { province: geo.province } : {}),
        ...(home && regions.some((r) => r.slug === home) ? { regionSlug: home } : {}),
      };
  // ?category=: the trade they searched for, already ticked on a blank form.
  const tradeDefaults: RfpPostDefaults = category && categories.some((c) => c.slug === category) ? { categories: [category] } : {};

  // General contractors post sub-trade packages. ?kind=gc asks for that form;
  // a builder organization gets it by default (?kind=rfp for a plain RFP).
  const isGc = !contract && !again && (kind === "gc" || (kind !== "rfp" && session.organization?.organization_type === "builder"));
  if (isGc) {
    const award = await getLinkableAward(parseAwardRef(awardParam));
    const awardRegion = await regionSlugById(award?.regionId ?? null);
    const gcDefaults: GcPackageDefaults = {
      ...geoDefaults,
      ...(award
        ? {
            projectName: award.title,
            relatedContract: `${SITE.url}/rfps/${award.slug}`,
            relatedContractLabel: `${award.title}${award.winner ? fmt(t.gcWonBy, { winner: award.winner }) : ""}${award.value ? ` (${award.value})` : ""}`,
            ...(award.province ? { province: award.province } : {}),
            ...(awardRegion && regions.some((r) => r.slug === awardRegion) ? { regionSlug: awardRegion } : {}),
          }
        : {}),
    };
    return (
      <div>
        <PageHeader
          title={t.gcTitle}
          description={pmJobAlertsEnabled() ? t.gcDescription : t.gcDescriptionBoard}
        />
        <GcPackageForm
          categories={categories}
          regions={regions}
          defaults={gcDefaults}
          organizationId={session.organization?.id ?? null}
        />
      </div>
    );
  }

  // The draft opens in the page's language (the stored trade slug stays English).
  const rawTemplate = templateSlug ? getRfpTemplate(templateSlug) : undefined;
  const template = rawTemplate ? localizeRfpTemplate(rawTemplate, getLang()) : undefined;
  // ?contract=<id>: re-tendering a service contract from the renewal calendar.
  const renewal = contract ? await retenderDefaults(session, contract, getLang(), categories) : null;
  // ?again=<id>: "Post again" on one of the manager's own RFPs. Dates stay blank.
  const copy = !renewal && again ? await postAgainDefaults(session, again, { categories, regions, propertyTypes }, t.againNotice) : null;
  // ?similar=<company>/<entry>: "I need something like this" on an imported work
  // example. Starts the RFP from that example; the manager edits everything.
  const like = !renewal && !copy && !template ? await similarWorkDefaults(similar, categories.map((c) => c.slug), getT("work").rfp) : null;
  const defaults: RfpPostDefaults | undefined = renewal
    ? { ...geoDefaults, ...renewal }
    : copy
    ? { ...geoDefaults, ...copy }
    : template
    ? {
        title: template.titleSample,
        summary: template.summarySample,
        scope: template.scope,
        requirements: template.requirements,
        categories: [template.tradeSlug],
        templateSlug: template.slug,
        templateName: template.shortName,
        ...geoDefaults,
      }
    : like
    ? { ...geoDefaults, ...like }
    : { ...geoDefaults, ...tradeDefaults };

  return (
    <div>
      <PageHeader
        title={t.title}
        description={copy ? t.againDescription : template ? fmt(t.descriptionTemplate, { name: defaults?.templateName ?? "" }) : t.description}
      />
      <RfpPostForm
        categories={categories}
        regions={regions}
        propertyTypes={propertyTypes}
        defaults={defaults}
        organizationId={session.organization?.id ?? null}
        loadWriterDraft={draft === "1" && !copy}
      />
    </div>
  );
}
