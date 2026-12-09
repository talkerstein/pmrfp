import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OMWBE_ATTRIBUTION,
  OMWBE_LIST_URL,
  WEBS_ATTRIBUTION,
  WEBS_CALENDAR_URL,
  classifyWaBid,
  dropDuplicates,
  fetchOmwbeList,
  fetchWebsCalendar,
  omwbeToRfpInsert,
  parseOmwbeList,
  parseWebsCalendar,
  websToRfpInsert,
  type WaBid,
} from "@/lib/tenders/wa-boards";
import { publicTenderSource } from "@/lib/tenders/sources";
import { creditFor } from "@/lib/data-credits";

const TODAY = "2026-12-07";

// WEBS public bid calendar (pr-webs-vendor.des.wa.gov/BidCalendar.aspx) as served on Dec 7, 2026:
// one grid row per open solicitation, the contact person in the last column (never read).
const websRow = (id: number, close: string, title: string, ref: string, desc: string, alt = false) => `
	</tr><tr class="grid_item${alt ? "_alt" : ""}">
		<td>
                                    <div class="grid_item_td" width="10%">
                                        ${close}
                                        <br />
                                        <span id="DataGrid1__ctl19_lblAmendmentDate" class="lgtext-red"></span>
                                    </div>
                                </td><td>
                                    <a id="DataGrid1__ctl19_DetailsHyperlink" href="Search_BidDetails.aspx?ID=${id}">${title}</a>
                                    <br />
                                    Ref#:${ref}
                                    <br />
                                    ${desc}

                                    <div id="DataGrid1__ctl19_SolicitationsUpdatePanel">
                                            <table class="width_90 margin_left_0"><tr><td>
                                                <span id="DataGrid1__ctl19_QAPeriodCaptionLabel">Deadline for Submitting Questions: </span>
                                                <span id="DataGrid1__ctl19_QAPeriodLabel">11/30/26</span>
                                            </td></tr></table>
		</div>
                                </td><td>
                                    <span class="grid_item_td">Pat Example
                                    </span>
                                </td>`;

const WEBS_PAGE = `<html><head><meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"></head><body>
<table><tr class="GridHeader"><td>Solicitation Close Date/ Amendment Date</td><td>Title/Description</td><td>Contact</td>
${websRow(57738, "12/10/26", "SVC - Fire Technology Building Addition", "2026-097 G 1-1", "SVC - Fire Technology Building Addition")}
${websRow(57771, "12/08/26", "CBC - New Performing Arts Building - Pasco", "2025-771", "Design-build of a new performing arts building. Questions to someone@example.gov or 360-555-0100.", true)}
${websRow(57740, "12/07/26", "Poly Mailer Shipping Bags", "RFQ296", "The Washington State Lottery is soliciting quotations for poly mailer bags.")}
${websRow(57753, "12/11/26", "HQ Mechanical Maintenance Services", "IFB 2705 ADM", "Mechanical maintenance at DES headquarters.", true)}
${websRow(57786, "12/10/26", "FIBER DISTRIBUTION MATERIALS – PE ELL", "26-064-IFB", "Fiber for the Pe Ell broadband project.")}
${websRow(57001, "11/30/26", "Old Roof Replacement", "2026-001 G 1-1", "Closed already.")}
</tr></table></body></html>`;

// OMWBE "Bids & Contracting Opportunities" (omwbe.wa.gov), a Drupal view: title link + closing date.
const omwbeRow = (path: string, title: string, iso: string) => `
      <tr class="odd">
              <td class="views-field views-field-title" >
          <a href="/bid-opportunities/${path}">${title}</a>        </td>
              <td class="views-field views-field-field-closing-date active" >
          <span  property="dc:date" datatype="xsd:dateTime" content="${iso}T00:00:00-08:00" class="date-display-single">x</span>        </td>
          </tr>`;

const OMWBE_PAGE = `<table class="views-table cols-2 footable" id="footable"><thead><tr><th>Project</th><th>Closing Date</th></tr></thead><tbody>
${omwbeRow("stanwood-police-station-council-chambers", "Stanwood Police Station &amp; Council Chambers", "2026-12-07")}
${omwbeRow("2026-097-g-1-1-svc-fire-technology-building-addition", "2026-097 G (1-1) SVC - Fire Technology Building Addition ", "2026-12-10")}
${omwbeRow("svc-fire-technology-building-addition", "SVC - Fire Technology Building Addition", "2026-12-10")}
${omwbeRow("ifb-2705-adm-hq-mechanical-maintenance-services", "IFB 2705 ADM: HQ Mechanical Maintenance Services", "2026-12-11")}
${omwbeRow("des-2025-771-columbia-basin-college-pasco-design-build", "DES 2025-771 - Columbia Basin College - Pasco - Design Build", "2026-12-08")}
${omwbeRow("electrical-unit-price-portwide-2027", "Electrical Unit Price Portwide 2027", "2026-12-22")}
${omwbeRow("idaho-st-maries-river-id-3-span-bridge-replacement", "Idaho -   St. Maries River, ID  3-span Bridge Replacement", "2026-12-08")}
${omwbeRow("small-works-roster-othello", "Small Works Roster for Othello School District", "2026-12-31")}
${omwbeRow("roof-recondition", "2026-220 G (1-1) CPTC - Roof Recondition - Clover Park Technical College ", "2026-12-16")}
${omwbeRow("roof-recondition-2", "2026-220 G (1-1) CPTC - Roof Recondition - Clover Park Technical College", "2026-12-16")}
</tbody></table>`;

const bid = (title: string, due = "2026-12-20", over: Partial<WaBid> = {}): WaBid => ({
  id: "x", title, due, ref: "", description: "", url: "https://example.gov/x", ...over,
});

describe("WEBS bid calendar", () => {
  it("reads every row: id, close date, title, ref and description, never the contact", () => {
    const rows = parseWebsCalendar(WEBS_PAGE);
    expect(rows.map((r) => r.id)).toEqual(["57738", "57771", "57740", "57753", "57786", "57001"]);
    expect(rows[0]).toMatchObject({
      title: "SVC - Fire Technology Building Addition",
      due: "2026-12-10",
      ref: "2026-097 G 1-1",
      url: `${WEBS_CALENDAR_URL}#57738`,
    });
    expect(JSON.stringify(rows)).not.toContain("Pat Example");
  });

  it("strips emails and phone numbers from descriptions", () => {
    const cbc = parseWebsCalendar(WEBS_PAGE)[1];
    expect(cbc.description).toContain("Design-build of a new performing arts building.");
    expect(cbc.description).not.toMatch(/@|555-0100/);
  });

  it("keeps building work and drops supplies and closed bids", () => {
    const rows = parseWebsCalendar(WEBS_PAGE);
    const kept = rows.filter((r) => classifyWaBid(r, TODAY).length).map((r) => r.id);
    expect(kept).toEqual(["57738", "57771", "57753"]);
    expect(classifyWaBid(rows[3], TODAY)).toContain("hvac");
  });

  it("links the public calendar (detail pages need a WEBS login) and labels the source", () => {
    const ins = websToRfpInsert(parseWebsCalendar(WEBS_PAGE)[0], TODAY)!;
    expect(ins.slug).toMatch(/-webs-57738$/);
    expect(ins.source_url).toBe(`${WEBS_CALENDAR_URL}#57738`);
    expect(ins.province).toBe("Washington");
    expect(ins.deadline).toBe("2026-12-10");
    expect(ins.contact_name).toBeNull();
    expect(ins.scope).toContain("2026-097 G 1-1");
    expect(ins.submission_instructions).toMatch(/WEBS/);
    expect(publicTenderSource(ins.slug).key).toBe("wa-webs");
    expect(ins.source_notes).toContain(WEBS_ATTRIBUTION);
  });

  it("reads the page as UTF-8, as WEBS actually sends it", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(new TextEncoder().encode(WEBS_PAGE), { status: 200 })));
    expect((await fetchWebsCalendar()).find((r) => r.id === "57786")?.title).toBe("FIBER DISTRIBUTION MATERIALS – PE ELL");
  });

  it("falls back to Windows-1252 for bytes that are not UTF-8, and fails loudly on an empty page", async () => {
    const latin1 = new TextEncoder().encode(WEBS_PAGE.replace("Poly Mailer Shipping Bags", "Caf_ Bags").replace("–", "-"));
    latin1[new TextDecoder().decode(latin1).indexOf("Caf_") + 3] = 0xe9;
    const fetchMock = vi.fn().mockResolvedValue(new Response(latin1, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const rows = await fetchWebsCalendar();
    expect(rows.find((r) => r.id === "57740")?.title).toBe("Café Bags");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(WEBS_CALENDAR_URL);

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html></html>", { status: 200 })));
    await expect(fetchWebsCalendar()).rejects.toThrow(/no solicitations/);
  });
});

describe("OMWBE bid board", () => {
  it("reads title, closing date and the public detail page", () => {
    const rows = parseOmwbeList(OMWBE_PAGE);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatchObject({
      title: "Stanwood Police Station & Council Chambers",
      due: "2026-12-07",
      url: "https://omwbe.wa.gov/bid-opportunities/stanwood-police-station-council-chambers",
    });
    expect(rows[1].ref).toBe("2026-097");
  });

  it("drops rosters, other states, and listings WEBS already carries or that repeat", () => {
    const rows = dropDuplicates(parseOmwbeList(OMWBE_PAGE), parseWebsCalendar(WEBS_PAGE));
    const kept = rows.filter((r) => classifyWaBid(r, TODAY).length).map((r) => r.title);
    expect(kept).toEqual([
      "Stanwood Police Station & Council Chambers",
      "Electrical Unit Price Portwide 2027",
      "2026-220 G (1-1) CPTC - Roof Recondition - Clover Park Technical College",
    ]);
  });

  it("says OMWBE does not verify listings and links the public notice", () => {
    const row = parseOmwbeList(OMWBE_PAGE)[0];
    const ins = omwbeToRfpInsert(row, TODAY)!;
    expect(ins.slug).toMatch(/-omwbe-[a-f0-9]{12}$/);
    expect(ins.source_url).toBe(row.url);
    expect(ins.province).toBe("Washington");
    expect(ins.submission_instructions).toMatch(/does not verify/);
    expect(publicTenderSource(ins.slug).key).toBe("wa-omwbe");
    expect(ins.source_notes).toContain(OMWBE_ATTRIBUTION);
    // Same notice, same slug, every day.
    expect(omwbeToRfpInsert(row, "2026-12-09")!.slug).toBe(ins.slug);
  });

  it("makes one request to the list page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(OMWBE_PAGE, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchOmwbeList()).toHaveLength(10);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe(OMWBE_LIST_URL);
  });
});

describe("Washington trade reading", () => {
  it.each([
    ["Madison Elementary School Replacement", "general-contracting"],
    ["KC001787 GC/CM Services for Broadway Behavioral Health Facility", "general-contracting"],
    ["DPW PROJECT NO. 22602, VETERANS HOME EXPANSION AND REMODEL", "general-contracting"],
    ["Jefferson HS Modernization BP#9 - CMU, Facades, and Elevators", "elevator-services"],
    ["Solicitation # 6266 - New Holly III Gas to Electric Phase-2", "electrical"],
    ["UPS Maintenance and Repair", "electrical"],
    ["Bainbridge Island City Hall Roof Replacement", "roofing"],
    ["NOTICE TO BIDDERS City of Olympia Police Evidence Facility Project Number PRJ-25-000262", "general-contracting"],
  ])("%s → %s", (title, trade) => {
    expect(classifyWaBid(bid(title), TODAY)).toContain(trade);
  });

  it.each([
    "Artwork - South Concourse Evolution South Restrooms Concourse Level Ph1 - Public Art Open Call (RFQ)",
    "Request for Qualifications No. RFQ261001 - AE for Lowell ES Modernization and Addition",
    "Saybr Contractors, Inc. Job Order Contract",
    "STATEWIDE Subcontracting Opportunities - Burton Construction, Inc.",
    "26_1210 - Suamico-WI",
    "Invitation to Join MRSC Rosters",
    "Glenwood Bridge Replacement - Franklin County",
  ])("skips %s", (title) => {
    expect(classifyWaBid(bid(title), TODAY)).toEqual([]);
  });
});

describe("credits", () => {
  it("has English, French and Spanish credits for both boards", () => {
    for (const text of [WEBS_ATTRIBUTION, OMWBE_ATTRIBUTION]) {
      const credit = creditFor(text);
      expect(credit?.en).toBeTruthy();
      expect(credit?.fr).toBeTruthy();
      expect(credit?.es).toBeTruthy();
    }
  });
});

afterEach(() => vi.unstubAllGlobals());
