import type { Messages } from "@/i18n/dictionaries";

type FooterText = Messages["homeV3"]["footer"];

/**
 * Every link in the site footer (components/footer/global-footer), by column.
 * `label` is a key of homeV3.footer, so the wording lives in one place in all
 * three languages. Only pages that exist, answer 200 and are their own
 * canonical address (checked by test/unit/global-footer.test.ts and the launch
 * link check). Members-only previews such as Contractor Passport stay out.
 */
export interface FooterLink {
  label: keyof FooterText;
  href: string;
}

export interface FooterColumn {
  title: keyof FooterText;
  links: FooterLink[];
}

const to = (label: keyof FooterText, href: string): FooterLink => ({ label, href });

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: "marketTitle",
    links: [
      to("findRfps", "/rfps"), to("directory", "/directory"), to("supplierDir", "/suppliers"), to("majorProjects", "/major-projects"),
      to("winners", "/contract-winners"), to("jobs", "/jobs"), to("equipment", "/marketplace"), to("forum", "/forum"), to("gcHub", "/gc-hub"),
    ],
  },
  {
    title: "who",
    links: [
      to("trades", "/for-trades"), to("pms", "/for-property-managers"), to("condos", "/for/condo-boards"), to("builders", "/for/builders"),
      to("suppliers", "/for/suppliers"), to("realEstate", "/for/real-estate"), to("landlords", "/sign-up?role=landlord"), to("agencies", "/for-agencies"),
      to("publicBuyers", "/for-public-buyers"),
    ],
  },
  {
    title: "growthTitle",
    links: [
      to("tradePro", "/pricing"), to("featured", "/pricing#featured"), to("createProfile", "/sign-up?role=trade"), to("listSupply", "/become-a-supplier"),
      to("advertise", "/advertise"), to("refer", "/refer-a-trade"), to("badge", "/badge"), to("spotlight", "/spotlight"),
    ],
  },
  {
    title: "toolsTitle",
    links: [
      to("writer", "/rfp-writer"), to("bidCompare", "/bid-comparison"), to("certs", "/vendor-insurance-tracker"), to("contracts", "/contract-renewal-calendar"),
      to("roster", "/after-hours-vendor-roster"), to("templates", "/rfp-templates"), to("contractsReport", "/reports/public-building-contracts"),
      to("monthlyReports", "/reports/contract-winners"), to("directories", "/resources/contractor-directories"), to("permits", "/permit-history"), to("guides", "/resources"),
    ],
  },
  {
    title: "company",
    links: [
      to("about2", "/about"), to("contact", "/contact"), to("pricing", "/pricing"), to("terms", "/terms"), to("privacy", "/privacy"),
      to("disclaimer", "/disclaimer"), to("corrections", "/corrections"), to("forumRules", "/forum/rules"),
    ],
  },
];

/** "Explore by trade": the name is translated by i18n/terms tradeName, the address is the trade's own page. */
export const FOOTER_TRADES: { name: string; slug: string }[] = [
  { name: "Electrical", slug: "electrical" },
  { name: "Plumbing", slug: "plumbing" },
  { name: "HVAC", slug: "hvac" },
  { name: "Roofing", slug: "roofing" },
  { name: "General Contracting", slug: "general-contracting" },
  { name: "Restoration", slug: "restoration" },
];
