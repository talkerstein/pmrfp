import type { Metadata } from "next";
import { DirectoryList, PER_PAGE, listHref, paginate } from "@/components/home-v3/directory-list";
import { TorontoAttribution } from "@/components/public/toronto-attribution";
import { JsonLd, breadcrumbSchema, itemListSchema } from "@/lib/seo/jsonld";
import { getTorontoIndexSafe, torontoContractSlugsForSitemap, type TorontoSupplierSummary } from "@/lib/data/toronto-awards";
import { PROVINCES, getProvinceHub } from "@/lib/data/province-hub";
import { compactDollars } from "@/lib/data/fomo";
import { getT, setLangFrom } from "@/i18n/server";

// Live data: a `revalidate` page on the VPS keeps its empty build-time copy.
export const dynamic = "force-dynamic";

/** Suppliers browsable without a search; the rest are found by name (and stay in the sitemap). */
const LIST_LIMIT = 200;
const PATH = "/toronto-contracts";

// Worded the way people search: "city of toronto awarded contracts" was shown
// 85 times at position 8 with 0 clicks under "contract awards" (Search Console,
// Sep 6 to Dec 5 2026).
export const metadata: Metadata = {
  title: "City of Toronto awarded contracts: who wins",
  description:
    "Published City of Toronto awarded contracts, grouped by supplier: who won, when, and for how much where the City gives an amount. From Toronto Open Data. Awards to individuals are left out of the list.",
  alternates: { canonical: PATH },
};

type Sort = "value" | "contracts" | "recent";

const year = (d: string | null) => (d ? d.slice(0, 4) : null);
const span = (s: TorontoSupplierSummary) => {
  const a = year(s.first);
  const b = year(s.latest);
  return a && b && a !== b ? `${a}–${b}` : (b ?? a);
};
const monthYear = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-CA", { month: "short", year: "numeric" });

export default async function TorontoContractsPage({
  searchParams,
  params,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
  params: Promise<object>;
}) {
  const lang = await setLangFrom(params);
  const all = getT("v3Pages").list;
  const sp = await searchParams;
  const [idx, ontarioOpen] = await Promise.all([
    getTorontoIndexSafe(),
    getProvinceHub(PROVINCES.ontario).then((h) => h.open.length).catch(() => 0),
  ]);
  const browse = torontoContractSlugsForSitemap(idx, LIST_LIMIT);

  const sort: Sort = sp.sort === "contracts" || sp.sort === "recent" ? sp.sort : "value";
  const q = sp.q?.trim().toLowerCase() ?? "";
  // A search covers every supplier on record (one-award ones too), so a company can find its own page.
  const pool = q ? idx.suppliers.filter((s) => s.name.toLowerCase().includes(q)) : browse;
  const filtered = [...pool].sort((a, b) =>
    sort === "contracts"
      ? b.count - a.count || b.total - a.total
      : sort === "recent"
        ? (b.latest ?? "").localeCompare(a.latest ?? "")
        : b.total - a.total || b.count - a.count,
  );
  // Rank is by total value across all Toronto suppliers, whatever the sort.
  const rank = new Map(idx.suppliers.map((s, i) => [s.slug, i + 1]));
  const { page, pages, slice } = paginate(filtered, sp.page);
  const keep = { sort: sort === "value" ? undefined : sort };
  const n = (x: number) => x.toLocaleString("en-CA");
  const ontarioHref = "/ontario";
  const feedDown = idx.suppliers.length === 0;

  return (
    <>
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Ontario", path: ontarioHref },
          { name: "Toronto contract awards", path: PATH },
        ])}
      />
      {browse.length > 0 && (
        <JsonLd
          data={itemListSchema(
            "Top City of Toronto contract suppliers",
            browse.slice(0, 50).map((s) => ({ name: s.name, path: `${PATH}/${s.slug}` })),
          )}
        />
      )}
      <DirectoryList
        lang={lang}
        type="winners"
        action={PATH}
        t={all}
        eyebrow="City of Toronto awarded contracts"
        h1="Who wins City of Toronto contracts."
        h1Size={56}
        sub="Published City of Toronto award records, grouped by supplier: how often each company wins, for how much, and for which divisions. Spelling variants (“Ltd.” vs “Limited”, capitals) are merged so each company’s record is in one place. Awards to individuals are left out of the list."
        links={[
          { href: "/contract-winners", label: "Contract winners across Canada →" },
          { href: ontarioHref, label: "Open Ontario RFPs →" },
        ]}
        stats={
          feedDown
            ? []
            : [
                { n: n(idx.suppliers.length), l: "Suppliers" },
                { n: n(idx.rows), l: "Awards" },
                ...(idx.total ? [{ n: compactDollars(idx.total), l: "Awarded" }] : []),
              ]
        }
        search={feedDown ? null : { q: sp.q ?? "", placeholder: "Find a company by name", button: all.winners.searchBtn, keep }}
        ctas={[{ href: ontarioHref, label: "Open Ontario RFPs" }, { href: "/contract-winners", label: "All contract winners" }]}
        tabs={null}
        filters={
          feedDown
            ? []
            : [
                {
                  name: "sort",
                  label: all.sort.label,
                  value: sort,
                  options: [
                    { value: "value", label: all.sort.value },
                    { value: "contracts", label: all.sort.contracts },
                    { value: "recent", label: all.sort.recent },
                  ],
                },
              ]
        }
        verified={null}
        filterButton={all.winners.apply}
        filterKeep={{ q: sp.q }}
        chips={null}
        featured={null}
        notice={
          feedDown ? (
            <p>
              The City of Toronto award feed is temporarily unavailable. Check back shortly, or browse <a href={ontarioHref}>open Ontario RFPs</a>.
            </p>
          ) : idx.divisions.length > 0 ? (
            <p>
              <b>Biggest buyers inside the City:</b>{" "}
              {idx.divisions
                .slice(0, 6)
                .map((d) => `${d.name} (${n(d.count)})`)
                .join(" · ")}
            </p>
          ) : null
        }
        list={
          filtered.length
            ? {
                title: q ? `Suppliers matching “${sp.q?.trim()}”` : `Top ${n(browse.length)} suppliers by value`,
                cards: slice.map((s) => ({
                  href: `${PATH}/${s.slug}`,
                  name: s.name,
                  loc: s.latest ? `Most recent: ${monthYear(s.latest)}` : null,
                  tags: s.topDivision,
                  desc: `${n(s.count)} award${s.count === 1 ? "" : "s"}${span(s) ? `, ${span(s)}` : ""}`,
                  metaN: s.total ? compactDollars(s.total) : null,
                  metaL: s.total ? all.total : null,
                  badge: String(rank.get(s.slug) ?? "").padStart(2, "0"),
                })),
                cardCta: all.winners.cardCta,
                band: {
                  eyebrow: "Ontario tenders",
                  head: "Want to be on this list?",
                  text: "Open Ontario tenders and property-manager RFPs, filtered to your trade, in one feed.",
                  cta: { href: ontarioHref, label: "Open Ontario RFPs" },
                  big: ontarioOpen > 0 ? n(ontarioOpen) : null,
                },
                page,
                pages,
                total: filtered.length,
                perPage: PER_PAGE,
                pageHref: (p) => listHref(PATH, { ...keep, q: sp.q, page: p }),
                footnote:
                  "Coverage depends on the supplier information in the City’s public data. Amounts are as published by the City; an award listed with several amounts (lots or sites) is not added into one figure.",
              }
            : null
        }
        beforeClose={
          <div className="v3-tw" style={{ padding: "8px 0 40px" }}>
            <TorontoAttribution />
          </div>
        }
        noMatch={!filtered.length && q ? { clearHref: PATH } : null}
        empty={null}
        close={{
          eyebrow: "City of Toronto · Ontario",
          head: "The next contracts are on the board now.",
          text: ontarioOpen > 0 ? `${n(ontarioOpen)} Ontario RFPs and tenders are open today.` : "See what Toronto and the rest of Ontario are tendering right now.",
          cta1: { href: ontarioHref, label: "Open Ontario RFPs" },
          cta2: { href: "/rfps", label: all.winners.cta2 },
        }}
        sticky={{
          a: ontarioOpen > 0 ? `${n(ontarioOpen)} Ontario RFPs open.` : "Ontario RFPs and tenders.",
          b: "Bid on the next one.",
          cta1: { href: ontarioHref, label: "Open Ontario RFPs" },
          cta2: { href: "/contract-winners", label: "All contract winners" },
        }}
      />
    </>
  );
}
