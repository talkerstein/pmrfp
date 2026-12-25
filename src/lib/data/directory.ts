import { usesD1CustomerAuth, isVpsLiveCustomerAuth } from "@/lib/d1/staging-config";
import { readD1Directory } from "@/lib/d1/directory-server";
import { publicAssetId } from "@/lib/d1/public-asset-preview";
import { listCompanyPortfolio } from "@/lib/d1/vps-company-media";
import { publishListingSeedAsSystem } from "@/lib/d1/vps-listing-seeds";
import { listingSeed } from "@/data/listing-seeds";
import { UUID } from "@/lib/d1/contracts";
import { createReadClient } from "@/lib/supabase/read";
import { getPortfolioPhotos } from "@/lib/data/portfolio-photos";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import {
  DEMO_SUPPLIERS,
  DEMO_VENDORS,
  categoryName,
  regionName,
  type DemoVendor,
} from "@/lib/demo-data";
import type { VendorDetail, VendorFilters, VendorListItem } from "@/lib/data/types";
import { publicLevels } from "@/lib/karma/data";
import { LINK_COLUMNS, linkOrgFromRow, type LinkRow } from "@/lib/links/data";
import type { LinkOrg } from "@/lib/links/policy";
import { directorySortKey } from "@/lib/karma/perks";
import { accountGeo, regionCountry, type CountryCode } from "@/lib/visitor-geo";

/** Countries a company works in: its own province/state plus its service regions' countries (Canada when nothing says). */
export function vendorCountries(org: { province: string | null }, regions: readonly { country?: string | null }[]): CountryCode[] {
  const out = new Set<CountryCode>(regions.map(regionCountry));
  const own = accountGeo({ province: org.province })?.country;
  if (own === "CA" || own === "US") out.add(own);
  if (!out.size) out.add("CA");
  return [...out].sort();
}

function demoToListItem(v: DemoVendor): VendorListItem {
  return {
    slug: v.slug,
    name: v.name,
    city: v.city,
    province: v.province,
    shortDescription: v.shortDescription,
    logoUrl: null,
    verified: v.verified,
    featured: v.featured,
    yearsInBusiness: v.yearsInBusiness,
    insuranceStatus: v.insuranceStatus,
    wsibStatus: v.wsibStatus,
    categories: v.categories.map(categoryName),
    regions: v.regions.map(regionName),
    countries: vendorCountries(v, []),
  };
}

function applyDemoFilters(list: DemoVendor[], f: VendorFilters): DemoVendor[] {
  let out = [...list];
  if (f.category) out = out.filter((v) => v.categories.includes(f.category!));
  if (f.region) out = out.filter((v) => v.regions.includes(f.region!));
  if (f.propertyType) out = out.filter((v) => v.propertyTypes.includes(f.propertyType!));
  if (f.verified) out = out.filter((v) => v.verified);
  if (f.country) out = out.filter((v) => vendorCountries(v, []).includes(f.country!));
  if (f.q) {
    const q = f.q.toLowerCase();
    out = out.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.shortDescription.toLowerCase().includes(q) ||
        v.city.toLowerCase().includes(q),
    );
  }
  if (f.sort === "alpha") out.sort((a, b) => a.name.localeCompare(b.name));
  else out.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(b.verified) - Number(a.verified));
  return out;
}

interface OrgRow {
  id: string;
  slug: string;
  name: string;
  organization_type: string;
  city: string | null;
  province: string | null;
  short_description: string | null;
  full_description: string | null;
  logo_url: string | null;
  verified: boolean;
  featured: boolean;
  years_in_business: number | null;
  employee_count_range: string | null;
  insurance_status: string | null;
  wsib_status: string | null;
  emergency_service: boolean;
  public_contact_visibility: VendorDetail["contactVisibility"];
  website: string | null;
  email: string | null;
  phone: string | null;
  platinum?: boolean;
  google_rating?: number | null;
  google_review_count?: number | null;
  email_domain_verified?: boolean;
  organization_categories: { trade_categories: { name: string; slug: string } | null }[];
  organization_regions: { regions: { name: string; slug: string; country?: string | null } | null }[];
  organization_property_types: { property_types: { name: string; slug: string } | null }[];
}

const ORG_SELECT =
  "id,slug,name,organization_type,city,province,short_description,full_description,logo_url,verified,featured,years_in_business,employee_count_range,insurance_status,wsib_status,emergency_service,public_contact_visibility,website,email,phone," +
  "organization_categories(trade_categories(name,slug))," +
  "organization_regions(regions(name,slug))," +
  "organization_property_types(property_types(name,slug))";

// Directory cards don't need long descriptions or contact/detail fields.
const ORG_LIST_SELECT =
  "id,slug,name,city,province,short_description,logo_url,verified,featured,years_in_business,insurance_status,wsib_status," +
  "organization_categories(trade_categories(name,slug))," +
  "organization_regions(regions(name,slug,country))," +
  "organization_property_types(property_types(name,slug))";

/**
 * Slugs on the Platinum tier. Queried separately from ORG_SELECT (same
 * pattern as the Google-rating columns) so a database without the
 * `platinum` column degrades to "nobody is Platinum" instead of breaking
 * every directory query on the site.
 */
async function platinumSlugs(supabase: ReturnType<typeof createReadClient>): Promise<Set<string>> {
  const { data, error } = await supabase.from("organizations").select("slug").eq("platinum", true);
  if (error || !data) return new Set();
  return new Set((data as { slug: string }[]).map((r) => r.slug));
}

/** Platinum, then featured, then verified. */
function tierRank(v: { platinum?: boolean; featured: boolean; verified: boolean }): number {
  return (v.platinum ? 4 : 0) + (v.featured ? 2 : 0) + (v.verified ? 1 : 0);
}


// Logos shipped with the site (public/logos/<name>.png), set by listing seeds
// and the Dec 8 member-logo update. Same-origin static files: kept as-is.
const REPO_LOGO = /^\/logos\/[a-z0-9-]+\.(?:png|jpe?g|webp|svg)$/;
export function cloudflareLogo(source: string | null) {
  if (source && REPO_LOGO.test(source)) return source;
  if (source?.startsWith("/api/company-media/") && UUID.test(source.slice("/api/company-media/".length))) return source;
  const id = source ? publicAssetId(source) : null;
  return id ? `/api/migration/public-asset/${id}` : null;
}
async function cloudflareVendors(filters: VendorFilters = {}, ids?: string[]): Promise<VendorListItem[]> {
  const rows = await readD1Directory({type:filters.orgType ?? 'trade_company'}) as unknown as OrgRow[];
  const platinum = new Set(rows.filter(r=>r.platinum).map(r=>r.slug));
  const out = rows.filter(r => (!ids || ids.includes(r.id)) &&
    (!filters.verified || r.verified) && (!filters.q || r.name.toLowerCase().includes(filters.q.toLowerCase())) &&
    (!filters.category || r.organization_categories.some(c=>c.trade_categories?.slug===filters.category)) &&
    (!filters.region || r.organization_regions.some(c=>c.regions?.slug===filters.region)) &&
    (!filters.propertyType || r.organization_property_types.some(c=>c.property_types?.slug===filters.propertyType)) &&
    (!filters.country || vendorCountries(r,r.organization_regions.flatMap(c=>c.regions?[c.regions]:[])).includes(filters.country)))
    .map(r=>toListItem({...r,logo_url:cloudflareLogo(r.logo_url)},platinum));
  return filters.sort==='alpha' ? out.sort((a,b)=>a.name.localeCompare(b.name)) : out.sort((a,b)=>tierRank(b)-tierRank(a));
}

export async function listVendors(filters: VendorFilters = {}): Promise<VendorListItem[]> {
  if (usesD1CustomerAuth()) return cloudflareVendors(filters);
  const orgType = filters.orgType ?? "trade_company";
  if (!isSupabaseConfigured()) {
    const source = orgType === "supplier" ? DEMO_SUPPLIERS : DEMO_VENDORS;
    return applyDemoFilters(source, filters).map(demoToListItem);
  }
  const supabase = createReadClient();
  let query = supabase
    .from("organizations")
    .select(ORG_LIST_SELECT)
    .eq("organization_type", orgType)
    .eq("profile_status", "approved")
    .eq("status", "active")
    // Seeded sample companies never appear on the live site — the directory
    // must only list real businesses.
    .eq("is_demo", false);
  if (filters.verified) query = query.eq("verified", true);
  if (filters.q) query = query.ilike("name", `%${filters.q}%`);
  const [{ data }, platinum, levels] = await Promise.all([query.limit(200), platinumSlugs(supabase), publicLevels()]);
  const rows = ((data as unknown as OrgRow[]) ?? []).filter((r) => {
    const cats = r.organization_categories.map((c) => c.trade_categories?.slug).filter(Boolean);
    const regs = r.organization_regions.map((c) => c.regions?.slug).filter(Boolean);
    const props = r.organization_property_types.map((c) => c.property_types?.slug).filter(Boolean);
    if (filters.category && !cats.includes(filters.category)) return false;
    if (filters.region && !regs.includes(filters.region)) return false;
    if (filters.propertyType && !props.includes(filters.propertyType)) return false;
    if (filters.country && !vendorCountries(r, r.organization_regions.flatMap((c) => (c.regions ? [c.regions] : []))).includes(filters.country)) return false;
    return true;
  });
  const out: VendorListItem[] = rows.map((r) => toListItem(r, platinum, levels));
  if (filters.sort === "alpha") return out.sort((a, b) => a.name.localeCompare(b.name));
  // Paid tier first; the company's reputation level only breaks ties inside a tier.
  return out.sort((a, b) => directorySortKey(tierRank(b), b.level) - directorySortKey(tierRank(a), a.level));
}

function toListItem(r: OrgRow, platinum: Set<string>, levels?: Map<string, number>): VendorListItem {
  return {
    slug: r.slug,
    name: r.name,
    city: r.city,
    province: r.province,
    shortDescription: r.short_description,
    logoUrl: r.logo_url,
    verified: r.verified,
    featured: r.featured || platinum.has(r.slug),
    platinum: platinum.has(r.slug),
    yearsInBusiness: r.years_in_business,
    insuranceStatus: r.insurance_status,
    wsibStatus: r.wsib_status,
    categories: r.organization_categories.map((c) => c.trade_categories?.name).filter(Boolean) as string[],
    regions: r.organization_regions.map((c) => c.regions?.name).filter(Boolean) as string[],
    level: levels?.get(r.id) ?? null,
    countries: vendorCountries(r, r.organization_regions.flatMap((c) => (c.regions ? [c.regions] : []))),
  };
}

/** Live, approved trades by organization id, keyed by id (trusted-trades pages). */
export async function listVendorsByIds(ids: string[]): Promise<Map<string, VendorListItem>> {
  const out = new Map<string, VendorListItem>();
  if (usesD1CustomerAuth()) {
    const rows=await readD1Directory() as unknown as OrgRow[];
    for(const row of rows.filter(r=>ids.includes(r.id))) out.set(row.id,toListItem({...row,logo_url:cloudflareLogo(row.logo_url)},new Set(rows.filter(r=>r.platinum).map(r=>r.slug))));
    return out;
  }
  if (!ids.length || !isSupabaseConfigured()) return out;
  const supabase = createReadClient();
  const [{ data }, platinum] = await Promise.all([
    supabase
      .from("organizations")
      .select(ORG_LIST_SELECT)
      .in("id", ids)
      .eq("profile_status", "approved")
      .eq("status", "active")
      .eq("is_demo", false),
    platinumSlugs(supabase),
  ]);
  for (const r of (data as unknown as OrgRow[]) ?? []) out.set(r.id, toListItem(r, platinum));
  return out;
}

/**
 * Where a retired listing's URL should permanently redirect, or null if the
 * slug never existed (→ plain 404). Retired = a seeded demo company or a
 * suspended/deleted one. Sends the URL's search equity to the closest real
 * page: its trade's page, else the directory.
 */
export async function retiredVendorRedirect(slug: string): Promise<string | null> {
  if (usesD1CustomerAuth()) return null;
  if (!isSupabaseConfigured()) return null;
  const supabase = createReadClient();
  const { data } = await supabase
    .from("organizations")
    .select("organization_type,organization_categories(trade_categories(slug))")
    .eq("slug", slug)
    .maybeSingle();
  const r = data as unknown as {
    organization_type: string;
    organization_categories: { trade_categories: { slug: string } | null }[];
  } | null;
  if (!r) return null;
  const cat = r.organization_categories.map((c) => c.trade_categories?.slug).find(Boolean);
  if (r.organization_type === "supplier") return "/suppliers";
  return cat ? `/trades/${cat}` : "/directory";
}

/** What the website widget's company card shows. */
export type VendorCard = Omit<VendorListItem, "featured" | "platinum" | "level"> & { id: string };

/**
 * A company's card for its own website (/embed/company). Widget pages are ISR,
 * where one uncached fetch fails the whole response with a 500, even when the
 * caller catches the error. So this is a single cached REST read and nothing
 * else, under the same visibility rules as getVendor.
 */
export async function getVendorCard(slug: string): Promise<VendorCard | null> {
  if (usesD1CustomerAuth()) { const r=(await readD1Directory({slug}))[0] as unknown as OrgRow | undefined; return r ? {...toListItem({...r,logo_url:cloudflareLogo(r.logo_url)},new Set()),id:r.id} : null; }
  if (!isSupabaseConfigured()) {
    const v = [...DEMO_VENDORS, ...DEMO_SUPPLIERS].find((x) => x.slug === slug);
    return v ? { ...demoToListItem(v), id: v.slug } : null;
  }
  const { data } = await createReadClient()
    .from("organizations")
    .select(ORG_LIST_SELECT)
    .eq("slug", slug)
    .eq("profile_status", "approved")
    .eq("is_demo", false)
    .maybeSingle();
  const r = data as unknown as OrgRow | null;
  return r ? { ...toListItem(r, new Set()), id: r.id } : null;
}

export async function getVendor(slug: string): Promise<VendorDetail | null> {
  if (usesD1CustomerAuth()) {
    let r=(await readD1Directory({slug}))[0] as unknown as OrgRow | undefined;
    // A listing kept in the repo (src/data/listing-seeds) with no row yet is
    // published on its first visit: insert-only, never overwrites a listing.
    if(!r && isVpsLiveCustomerAuth()){
      const seed = listingSeed(slug);
      if(seed){
        try { const res = await publishListingSeedAsSystem(seed); if(res.state==="created"||res.state==="already") r=(await readD1Directory({slug}))[0] as unknown as OrgRow | undefined; }
        catch(e){ console.error("listing seed publish failed", slug, e); }
      }
    }
    if(!r) return null;
    const native = isVpsLiveCustomerAuth();
    const portfolioPhotos = native ? (await listCompanyPortfolio(r.id, null)).map(({ url }) => url) : [];
    const link = native ? linkOrgFromRow(r as unknown as LinkRow) : { slug: r.slug, website: r.website };
    return {...toListItem({...r,logo_url:cloudflareLogo(r.logo_url)},new Set(r.platinum?[r.slug]:[])),id:r.id,
      isSupplier:r.organization_type==='supplier',fullDescription:r.full_description,yearsInBusiness:r.years_in_business,
      employeeCountRange:r.employee_count_range,insuranceStatus:r.insurance_status,wsibStatus:r.wsib_status,
      emergencyService:r.emergency_service,propertyTypes:r.organization_property_types.flatMap(c=>c.property_types?[c.property_types.name]:[]),
      googleRating:r.google_rating ?? null,googleReviewCount:r.google_review_count ?? null,contactVisibility:r.public_contact_visibility,
      website:r.website,email:r.email,phone:r.phone,portfolioPhotos,link,emailDomainVerified:!!r.email_domain_verified};
  }
  if (!isSupabaseConfigured()) {
    const v = [...DEMO_VENDORS, ...DEMO_SUPPLIERS].find((x) => x.slug === slug);
    if (!v) return null;
    const showContact = v.contactVisibility === "show_contact";
    return {
      ...demoToListItem(v),
      id: v.slug,
      isSupplier: DEMO_SUPPLIERS.includes(v),
      fullDescription: v.fullDescription,
      yearsInBusiness: v.yearsInBusiness,
      employeeCountRange: v.employeeCountRange,
      insuranceStatus: v.insuranceStatus,
      wsibStatus: v.wsibStatus,
      emergencyService: v.emergencyService,
      propertyTypes: v.propertyTypes.map((p) => p),
      contactVisibility: v.contactVisibility,
      website: showContact ? v.website : null,
      email: showContact ? v.email : null,
      phone: showContact ? v.phone : null,
      portfolioPhotos: [],
      googleRating: null,
      googleReviewCount: null,
      link: { slug: v.slug, website: v.website },
      emailDomainVerified: false,
    };
  }
  const supabase = createReadClient();
  const { data } = await supabase
    .from("organizations")
    .select(ORG_SELECT)
    .eq("slug", slug)
    .eq("profile_status", "approved")
    .eq("is_demo", false)
    .maybeSingle();
  const r = data as unknown as OrgRow | null;
  if (!r) return null;
  const showContact = r.public_contact_visibility === "show_contact";
  const portfolioPhotos = await getPortfolioPhotos(r.id);
  // Google rating columns arrive with the 20260819 migration. Queried
  // separately from ORG_SELECT so a not-yet-migrated database degrades to
  // "no rating shown" instead of breaking every vendor query on the site.
  let googleRating: number | null = null;
  let googleReviewCount: number | null = null;
  {
    const { data: g } = await supabase
      .from("organizations")
      .select("google_rating,google_review_count")
      .eq("id", r.id)
      .maybeSingle();
    const gr = g as { google_rating: number | null; google_review_count: number | null } | null;
    googleRating = gr?.google_rating ?? null;
    googleReviewCount = gr?.google_review_count ?? null;
  }
  const [isPlatinum, levels] = await Promise.all([platinumSlugs(supabase).then((s) => s.has(r.slug)), publicLevels()]);
  // "Earn the link" signals (migration 20261024000100), queried on their own
  // like the Google columns: a database without them, or a failed read, means
  // "not earned" (nofollow), never a broken profile.
  let link: LinkOrg = { slug: r.slug, website: r.website };
  let emailDomainVerified = false;
  {
    const { data: l, error: le } = await supabase
      .from("organizations")
      .select(`${LINK_COLUMNS},email_domain_verified`)
      .eq("id", r.id)
      .maybeSingle();
    if (!le && l) {
      link = { ...linkOrgFromRow(l as unknown as LinkRow), website: r.website };
      emailDomainVerified = Boolean((l as { email_domain_verified?: boolean }).email_domain_verified);
    }
  }
  return {
    id: r.id,
    isSupplier: r.organization_type === "supplier",
    level: levels.get(r.id) ?? null,
    slug: r.slug,
    name: r.name,
    city: r.city,
    province: r.province,
    shortDescription: r.short_description,
    logoUrl: r.logo_url,
    verified: r.verified,
    featured: r.featured || isPlatinum,
    platinum: isPlatinum,
    categories: r.organization_categories.map((c) => c.trade_categories?.name).filter(Boolean) as string[],
    regions: r.organization_regions.map((c) => c.regions?.name).filter(Boolean) as string[],
    fullDescription: r.full_description,
    yearsInBusiness: r.years_in_business,
    employeeCountRange: r.employee_count_range,
    insuranceStatus: r.insurance_status,
    wsibStatus: r.wsib_status,
    emergencyService: r.emergency_service,
    propertyTypes: r.organization_property_types.map((c) => c.property_types?.name).filter(Boolean) as string[],
    googleRating,
    googleReviewCount,
    contactVisibility: r.public_contact_visibility,
    website: showContact ? r.website : null,
    email: showContact ? r.email : null,
    phone: showContact ? r.phone : null,
    portfolioPhotos,
    link,
    emailDomainVerified,
  };
}
