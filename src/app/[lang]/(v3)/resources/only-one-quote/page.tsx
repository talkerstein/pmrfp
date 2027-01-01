import type { Metadata } from "next";
import { OneQuoteRecordTool } from "@/components/condo-board/one-quote-record";
import { SH2, SimplePage } from "@/components/v3/simple";
import { localizePath } from "@/i18n/config";
import { getLang, setLangFrom } from "@/i18n/server";
import { JsonLd, breadcrumbSchema } from "@/lib/seo/jsonld";
import { SITE } from "@/lib/site";

/**
 * "Only got one quote?" for condo boards: when one quote is reasonable, how to
 * get a second, what to check, and a sheet that records who was asked.
 * English only (not in i18n/translated.ts), so /fr and /es copies canonicalize
 * here. Rules are cited only where a source is linked below; other provinces
 * are told to check their own.
 */
const PATH = "/resources/only-one-quote";
const TITLE = "Only got one quote?";
const DESCRIPTION =
  "When a condo board can reasonably go ahead with one contractor quote, how to get a second, what to check first, and a free printable record of who you asked.";
const PUBLISHED = "2026-12-31";

export const metadata: Metadata = {
  title: { absolute: "Only Got One Quote? A Guide for Condo Boards | PMRFP" },
  description: DESCRIPTION,
  alternates: { canonical: PATH },
};

const OK_WHEN: [string, string][] = [
  ["Waiting is the bigger risk", "A door that will not close, a leak or a failed fire or life-safety system. Deal with the danger first."],
  ["The contractor already knows the fault", "They diagnosed it or look after the equipment, and a new company would charge to start again."],
  ["Few companies do the work", "Elevators and some controls are often serviced by a short list of companies."],
  ["You asked, and nobody else quoted", "Write down who you asked and when. That is what the sheet below is for."],
  ["The job is small", "More quotes can cost more time than they save. Check whether your purchasing policy sets a dollar limit for this."],
];

const SECOND_QUOTE: [string, string][] = [
  ["Send everyone the same page", "What is broken, where, photos, sizes or model numbers, access hours and the date you need an answer."],
  ["Ask the ones who went quiet", "A short call often tells you why: too small, too far, too busy, or not enough detail to price."],
  ["Make the job easier to price", "Offer one set time for site visits. Group small repairs so the trip is worth it."],
  ["Look past your usual list", "Ask your manager, nearby buildings and the equipment maker who else does this work."],
];

const LOOK_FOR: [string, string][] = [
  ["The work", "What will be repaired or replaced, which parts, and when it starts and ends."],
  ["The price", "What is included, what would be extra, and whether tax is in the total."],
  ["The warranty", "How long, on parts and on labour, and who to call."],
  ["Permits", "Whether one is needed, who gets it, and whether the fee is in the price."],
  ["Insurance", "A current certificate. Ask your broker what limits fit the job."],
  ["Workers' compensation", "Look up the clearance yourself, using your province's board. Links for Ontario, Alberta and British Columbia are at the bottom of this page."],
];

const SOURCES: [string, string][] = [
  ["Ontario: Condominium Act, 1998, section 37 (directors' standard of care)", "https://www.ontario.ca/laws/statute/98c19"],
  ["Ontario: CMRAO, Procurement and Contractor Oversight practice guide (PDF)", "https://www.cmrao.ca/wp-content/uploads/2025/08/Procurement-and-Contractor-Oversight-Practice-Guide.pdf"],
  ["Ontario: WSIB clearances", "https://www.wsib.ca/en/clearances"],
  ["Alberta: WCB clearance letters", "https://www.wcb.ab.ca/insurance-and-premiums/clearance-letters/"],
  ["British Columbia: WorkSafeBC clearance letters", "https://www.worksafebc.com/en/insurance/clearance-letters"],
];

// `!`: the site shell strips link styles outside any CSS layer.
const link = "font-bold! underline! underline-offset-4";

function Points({ items }: { items: [string, string][] }) {
  return (
    <ul className="s-table">
      {items.map(([name, text], i) => (
        <li key={name}>
          <span className="code" aria-hidden>{String(i + 1).padStart(2, "0")}</span>
          <span>
            <span className="nm">{name}</span>
            <span className="wt">{text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export default async function OnlyOneQuotePage({ params }: { params: Promise<object> }) {
  await setLangFrom(params);
  const lang = getLang();
  const L = (p: string) => localizePath(p, lang);
  const base = SITE.url.replace(/\/$/, "");
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: "Only got one quote? A guide for condo boards",
          description: DESCRIPTION,
          inLanguage: "en",
          datePublished: PUBLISHED,
          dateModified: PUBLISHED,
          mainEntityOfPage: `${base}${PATH}`,
          author: { "@type": "Organization", name: SITE.name, url: base },
          publisher: { "@type": "Organization", name: SITE.name, url: base },
        }}
      />
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Resources", path: "/resources" }, { name: TITLE, path: PATH }])} />
      <SimplePage
        lang={lang}
        current={null}
        group="company"
        aside={false}
        tabs={false}
        crumbs={[{ label: "Resources", href: "/resources" }]}
        title={TITLE}
        titleLang="en"
        lead={<span lang="en">A short guide for condo boards, with a free sheet that records who you asked.</span>}
      >
        <div lang="en">
        <p className="intro">One quote can be enough, if your own rules allow it and the board can show who it asked, why it went ahead with one, and what it checked.</p>
        <p><a className={link} href="#record">Go straight to the record sheet</a></p>

        <SH2 no={1}>Check your own rules first</SH2>
        <p>Look in your bylaws, your purchasing policy and your management agreement. Some set a minimum number of quotes, or a dollar limit above which you need more. If yours does, follow it.</p>
        <p>In Ontario, the regulator that licenses condo managers (CMRAO) recommends at least three quotes. Its guide also says that if the corporation decides to skip multiple quotes, the decision should be recorded in the board minutes.</p>
        <p>Rules differ by province. If you are not sure what applies to your building, ask your manager or your condo lawyer.</p>

        <SH2 no={2}>When one quote can be reasonable</SH2>
        <Points items={OK_WHEN} />
        <div className="s-callout">
          <p><strong>Split the emergency from the full repair.</strong> One quote to make it safe today does not have to decide the permanent fix. Make it safe, then ask for quotes on the rest.</p>
        </div>

        <SH2 no={3}>How to get a second quote</SH2>
        <Points items={SECOND_QUOTE} />
        <div className="s-callout">
          <p><strong>PMRFP can help with this part.</strong> Write the job up once, post it free, and send every company the same page.</p>
          <p><a className={link} href={L("/rfp-writer")}>Write up the job</a> or <a className={link} href={L("/directory")}>find companies by trade and area</a></p>
        </div>

        <SH2 no={4}>What to check in the quote you have</SH2>
        <Points items={LOOK_FOR} />

        <SH2 no={5} id="record">Record who you asked</SH2>
        <p>Fill this in, then print it or copy it into your minutes. You can also print it blank and use a pen.</p>
        <OneQuoteRecordTool compareHref={L("/bid-comparison")} />

        <SH2 no={6}>Sources</SH2>
        <ul className="s-table">
          {SOURCES.map(([name, url]) => (
            <li key={url} style={{ display: "block" }}>
              <a className="underline! underline-offset-4" href={url} target="_blank" rel="noopener noreferrer">{name}</a>
            </li>
          ))}
        </ul>
        <p className="small muted">General information, not legal advice. Rules change, so confirm with the source before you rely on it.</p>

        <div className="s-links">
          <a href={L("/for/condo-boards")}>PMRFP for condo boards →</a>
          <a href={L("/resources")}>Resources →</a>
        </div>
        </div>
      </SimplePage>
    </>
  );
}
