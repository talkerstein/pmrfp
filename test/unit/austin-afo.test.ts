import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AFO_LIST_URL,
  AUSTIN_AFO_ATTRIBUTION,
  afoToRfpInsert,
  classifyAfo,
  fetchAfoSolicitations,
  parseAfoList,
} from "@/lib/tenders/austin-afo";
import { publicTenderSource } from "@/lib/tenders/sources";
import { creditFor } from "@/lib/data-credits";

const TODAY = "2026-12-07";
const CONSTRUCTION = "This category includes all construction projects and related services.";

// The City of Austin's own solicitation list (Austin Finance Online), as served on Dec 7, 2026:
// one "well parent" block per open solicitation, the category in the icon's title.
const block = (sid: number, num: string, due: string, title: string, summary: string, category = CONSTRUCTION) => `
  <div class="well parent">
    <div class="td-space-left clearfix child">
      <i style="margin-bottom:0;" class="fas fa-hard-hat thumbnail" title="${category}"></i>
      <strong><a href="solicitation_details.cfm?sid=${sid}">${num}</a></strong>&nbsp;
      <a class="btn btn-xs btn-info pull-right" href="solicitation_details.cfm?sid=${sid}">View Details</a>
      <div style="border-top:1px solid #ccc;border-bottom:1px solid #ccc;margin:10px 0;text-align:right;">
        Due Date: <strong>${due}</strong>
      </div>
      <strong>${title}</strong>
      <br />${summary}<br />
    </div>
  </div>`;

const HTML = `<html><body><div class="portlet-body">
  ${block(143005, "IFB 6100 CLMC1141", "12/10/2026 at  2PM", "John Trevino Jr. Metro Park - Phase I Development", "Park improvements including a restroom building, picnic shelters and parking.")}
  ${block(143541, "IFB 6100 CLMC1159", "12/17/2026 at  2PM", "West 17th Street Water &amp; Wastewater Pipeline Renewal", "Replace water and wastewater lines.")}
  ${block(144782, "IFB 8200 BYS1063", "12/08/2026 at  2PM", "Roof Replacement at Fire Station 12", "Remove and replace the roof.", "Industrial and MRO contracts include general maintenance and repair, building supplies.")}
  ${block(144336, "RFP 1100 TLG3015", "12/17/2026 at  2PM", "Customer Relationship Management (CRM) Software Solution", "Software.", "Contracts in the Electric Utility category.")}
  ${block(144000, "IFB 6100 OLD0001", "12/01/2026 at  2PM", "Roof Replacement at Library", "Closed already.")}
</div></body></html>`;

describe("City of Austin open solicitations (Austin Finance Online)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads every listing: id, number, due date, title, summary, category", () => {
    const rows = parseAfoList(HTML);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toEqual({
      sid: "143005",
      number: "IFB 6100 CLMC1141",
      due: "2026-12-10",
      title: "John Trevino Jr. Metro Park - Phase I Development",
      summary: "Park improvements including a restroom building, picnic shelters and parking.",
      category: "construction",
    });
    expect(rows[1].title).toBe("West 17th Street Water & Wastewater Pipeline Renewal");
    expect(rows[2].category).toBe("industrial-mro");
    expect(rows[3].category).toBe("other");
  });

  it("keeps open building and trade work; drops pipelines, software, other categories and closed bids", () => {
    const rows = parseAfoList(HTML);
    expect(classifyAfo(rows[0], TODAY)).toEqual(["general-contracting"]); // restroom building, from the summary
    expect(classifyAfo(rows[1], TODAY)).toEqual([]); // civil pipeline
    expect(classifyAfo(rows[2], TODAY).length).toBeGreaterThan(0); // roofing
    expect(classifyAfo(rows[3], TODAY)).toEqual([]); // software, Electric Utility
    expect(classifyAfo(rows[4], TODAY)).toEqual([]); // closed Dec 1
  });

  it("reads trades from the title; the summary only marks Construction listings as general contracting", () => {
    // Dec 7, 2026 live run: an equipment purchase matched "electrical" from its summary.
    const equipment = parseAfoList(block(143604, "IFB 7500 MAS1016", "12/10/2026 at  2PM", "Electrolyzed Water Disinfection Systems",
      "Supply systems with electrical connections and a restroom unit.", "Facilities and Grounds contracts deal with ..."))[0];
    expect(classifyAfo(equipment, TODAY)).toEqual([]);
  });

  it("becomes a public tender in Texas that links to the City's own notice", () => {
    const r = afoToRfpInsert(parseAfoList(HTML)[0], TODAY)!;
    expect(r).toMatchObject({
      title: "John Trevino Jr. Metro Park - Phase I Development",
      province: "Texas",
      deadline: "2026-12-10",
      source_type: "public_source",
      source_url: "https://financeonline.austintexas.gov/afo/account_services/solicitation/solicitation_details.cfm?sid=143005",
      contact_name: null,
      contact_email: null,
      contact_phone: null,
      published_at: "2026-12-07T00:00:00Z",
    });
    expect(r.slug).toMatch(/-afo-143005$/);
    expect(r.summary).toMatch(/^Austin, Texas\. /);
    expect(r.source_notes).toContain(AUSTIN_AFO_ATTRIBUTION);
    expect(publicTenderSource(r.slug).key).toBe("austin-afo");
    expect(creditFor(AUSTIN_AFO_ATTRIBUTION)?.fr).toMatch(/Austin/);
  });

  it("is one plain request a day to the City's own list, with the PMRFP user agent", async () => {
    const calls: { url: string; ua: string | null }[] = [];
    vi.stubGlobal("fetch", async (u: string, init?: RequestInit) => {
      calls.push({ url: u, ua: new Headers(init?.headers).get("User-Agent") });
      return new Response(HTML, { status: 200, headers: { "Content-Type": "text/html" } });
    });
    const rows = await fetchAfoSolicitations();
    expect(rows).toHaveLength(5);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(AFO_LIST_URL);
    expect(calls[0].ua).toMatch(/PMRFP/);
  });

  it("fails loudly when the page shape changes (no listings found)", async () => {
    vi.stubGlobal("fetch", async () => new Response("<html><body>Maintenance</body></html>", { status: 200 }));
    await expect(fetchAfoSolicitations()).rejects.toThrow(/no solicitations/i);
  });
});
