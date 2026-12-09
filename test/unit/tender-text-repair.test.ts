import { describe, expect, it } from "vitest";
import type { D1Binding, D1Statement } from "@/lib/d1/contracts";
import { htmlText } from "@/lib/tenders/local-html";
import { clean } from "@/lib/tenders/shared";
import { syncPublicSources, type Candidate, type Source } from "@/lib/tenders/sync";
import { titleFromDescription, torontoTitle, torontoToRfpInsert, type TorontoRow } from "@/lib/tenders/toronto";
import { cleanTenderText, cleanTitleText, codePointToText, repairText } from "@/lib/tenders/text-repair";
import { betterTenderTitle, buyerTitle, displayText, displayTitle, repairTenderInsert, salvageTitle } from "@/lib/tenders/title";
import { isBadTenderTitle } from "@/lib/tenders/bad-title";
import { loadFixture } from "../project-intel/helpers";

const PUA = /[-]/;
const C1 = /[\u0080-\u009F]/;

describe("text read in the wrong character set (audit, Dec 8)", () => {
  it("puts back accents, quotes and dashes that arrived as two or three wrong letters", () => {
    expect(repairText("RÃ©fection de la toiture â€“ Ã‰cole Saint-FranÃ§ois")).toBe("Réfection de la toiture – École Saint-François");
    expect(repairText("Ownerâ€™s representative â€œphase 2â€\u009d")).toBe("Owner’s representative “phase 2”");
    expect(repairText("Roof repair Â– 20 mÂ² Â· Building A")).toBe("Roof repair – 20 m² · Building A");
    expect(repairText("ï»¿Boiler replacement")).toBe("Boiler replacement");
    expect(cleanTitleText("MontrÃ©al â€” RÃ©novation des fenÃªtres")).toBe("Montréal — Rénovation des fenêtres");
  });

  it("leaves real words that only look like it alone", () => {
    for (const s of ["CHÂTEAU FRONTENAC", "SÃO PAULO OFFICE", "«RÉNOVÉ» en 2024", "Âge d'or, pâte à modeler", "Åland ferry terminal roof"]) {
      expect(repairText(s), s).toBe(s);
    }
  });

  it("drops a stray glyph left at the start of a title", () => {
    expect(cleanTitleText("§ Refrigeration equipment upgrades")).toBe("Refrigeration equipment upgrades");
    expect(cleanTitleText("• – Roof repair at Fire Station 12")).toBe("Roof repair at Fire Station 12");
    expect(cleanTitleText("» Lighting retrofit")).toBe("Lighting retrofit");
  });

  it("keeps a title that starts with a number, a quote, a bracket or a dollar sign", () => {
    for (const s of ["2026 Roof Program", "“Green Roof” pilot", "(Re-issue) Boiler replacement", "#12 Fire Station roof", "$2M HVAC upgrade", "«Réfection» du toit", "¿Reparación de techo?"]) {
      expect(cleanTitleText(s), s).toBe(s);
    }
  });
});

describe("a junk title with no better one in the description", () => {
  const ARIBA = "Please see Ariba event for full details: https://portal.us.bn.cloud.ariba.com/d";
  const summary = "Public tender from City of Toronto, posted on the city's portal.";

  it("is shown as “Tender from <buyer>”", () => {
    expect(displayTitle(ARIBA, "public_source", { summary }).title).toBe("Tender from City of Toronto");
    expect(buyerTitle({ summary })).toBe("Tender from City of Toronto");
  });

  it("has French and Spanish wording for when a page passes its language", () => {
    expect(buyerTitle({ summary, lang: "fr" })).toBe("Appel d'offres : City of Toronto");
    expect(buyerTitle({ summary, lang: "es" })).toBe("Licitación de City of Toronto");
    expect(buyerTitle({ summary, lang: "de" })).toBe("Tender from City of Toronto");
  });

  it("never takes our own “Public tender from …” sentence as the name of the work", () => {
    expect(betterTenderTitle({ summary, scope: summary })).toBeNull();
  });

  it("still prefers the description, then the notice number, over the buyer", () => {
    expect(
      displayTitle(ARIBA, "public_source", { summary, scope: "The project generally consists of the replacement of the rooftop HVAC units at York Civic Centre. More." }).title,
    ).toMatch(/rooftop HVAC units at York Civic Centre/i);
    expect(
      displayTitle(ARIBA, "public_source", { summary, sourceNotes: "City of Toronto RFT #5935859773 · Toronto Water. Open Government Licence – Toronto." }).title,
    ).toMatch(/5935859773|Toronto Water/);
  });

  it("is stored that way at the next import", () => {
    const ins = repairTenderInsert({ title: ARIBA, summary, scope: "", requirements: null, submission_instructions: "", source_notes: "" });
    expect(ins.title).toBe("Tender from City of Toronto");
  });

  it("keeps the stored title when nothing names the buyer either, and never touches a good title", () => {
    expect(displayTitle(ARIBA, "public_source", {}).title).toBe(cleanTitleText(ARIBA));
    expect(displayTitle("Roof replacement at Fire Station 12", "public_source", { summary }).title).toBe("Roof replacement at Fire Station 12");
    expect(displayTitle(ARIBA, "pm_posted", { summary }).title).toBe(cleanTitleText(ARIBA));
  });
});

describe("a past contract's title", () => {
  it("does not stop at “No.” or “St.”", () => {
    expect(titleFromDescription("Watermain replacement and sewer rehabilitation under Contract No. 26ECS-LU-03SM. The work includes more.")).toBe(
      "Watermain replacement and sewer rehabilitation under Contract No. 26ECS-LU-03SM",
    );
    expect(titleFromDescription("Roof replacement at 55 John St. West, Metro Hall. Bids are due soon.")).toBe("Roof replacement at 55 John St. West, Metro Hall");
  });

  it("still stops at a real sentence end", () => {
    expect(titleFromDescription("Replacement of the rooftop HVAC units at York Civic Centre. More text follows here.")).toBe("Replacement of the rooftop HVAC units at York Civic Centre");
  });
});

describe("repairText", () => {
  it("turns Word's private-use bullets into a bullet, or a separator inside a title", () => {
    const raw = "Items: Refrigeration upgrades Lighting repairs";
    expect(repairText(raw)).toBe("Items: • Refrigeration upgrades • Lighting repairs");
    expect(cleanTitleText(" Roof repair Door repair")).toBe("Roof repair; Door repair");
    expect(PUA.test(repairText("abc\u{F0001}d"))).toBe(false);
  });

  it("maps Windows-1252 control codes to their characters", () => {
    expect(repairText("don\u0092t \u0093quoted\u0094 \u0096 \u0097 \u0085 \u0095 \u0080")).toBe("don’t “quoted” – — … • €");
    expect(repairText("a\u0081b\u008Dc")).toBe("abc");
  });

  it("decodes numeric entities as Windows-1252, not as control codes", () => {
    expect(codePointToText(146)).toBe("’");
    expect(htmlText("<p>Owner&#146;s representative &#150; phase 2 &#8217; &#x2019;</p>")).toBe("Owner’s representative – phase 2 ’ ’");
    expect(C1.test(htmlText("a&#133;b&#147;c&#148;"))).toBe(false);
  });

  it("still repairs U+FFFD the way it always did", () => {
    expect(repairText("Roof � repair")).toBe("Roof – repair");
    expect(clean("Roof�ing")).toBe("Roofing");
  });

  it("leaves real text alone: accents, apostrophes, ampersands, French titles", () => {
    for (const s of [
      "Réfection de l’école Saint-Jérôme & fils d'Or, phase 2 — édifice 3",
      "Tender 5799155325 (Parks, Forestry & Recreation)",
      "HVAC upgrades at O'Connor & Danforth: 25% “complete”",
      "Œuvres d’entretien général – Ça va très bien · façade nord",
    ]) {
      expect(repairText(s)).toBe(s);
      expect(cleanTenderText(s)).toBe(s);
      expect(cleanTitleText(s)).toBe(s);
    }
  });

  it("is idempotent and NFC-normalises", () => {
    const once = cleanTenderText("école    Café\n\n\n\nend");
    expect(once).toBe("école • Café\n\nend");
    expect(cleanTenderText(once)).toBe(once);
  });
});

describe("Toronto titles from the real fixture", () => {
  const rows = loadFixture("toronto-solicitations").records as TorontoRow[];

  it("the row with Word bullets (U+F0A7) imports with clean title and text", () => {
    const row = rows.find((r) => r["Document Number"] === "5799155325")!;
    expect(PUA.test(row["Solicitation Document Description"])).toBe(true);
    const ins = torontoToRfpInsert(row, "2026-12-01")!;
    expect(ins.title).toBe("Refrigeration equipment upgrades");
    for (const s of [ins.title, ins.summary, ins.scope]) expect(PUA.test(s) || C1.test(s)).toBe(false);
    expect(ins.scope).toContain("• Refrigeration equipment upgrades");
  });

  it("no imported Toronto title is a fragment, a pointer or contains a broken character", () => {
    for (const row of rows) {
      const ins = torontoToRfpInsert(row, "2026-12-01");
      if (!ins) continue;
      expect(isBadTenderTitle(ins.title), ins.title).toBe(false);
      expect(PUA.test(ins.title) || C1.test(ins.title) || ins.title.includes("�"), ins.title).toBe(false);
    }
  });
});

describe("fragment and pointer titles", () => {
  const SEEKING = "The City of Toronto is seeking bids for Contract No. 26ECS-LU-03SM for roof replacement at Fire Station 12. Bids close in January.";

  it("a full stop after 'No' no longer cuts the sentence", () => {
    expect(torontoTitle(SEEKING)).toBe("Roof replacement at Fire Station 12");
  });

  it("skips a 'Please see Ariba event' sentence and uses the one that names the work", () => {
    expect(torontoTitle("Please see Ariba event Doc5799155325 for details. Replacement of the rooftop HVAC units at Metro Hall.")).toBe(
      "Replacement of the rooftop HVAC units at Metro Hall",
    );
  });

  it("a stored fragment title is replaced from the description when shown", () => {
    const shown = displayTitle("The City of Toronto is seeking bids for Contract No", "public_source", { scope: SEEKING });
    expect(shown.title).toBe("Roof replacement at Fire Station 12");
    expect(displayTitle("Please see Ariba event", "public_source", { summary: SEEKING }).title).toBe("Roof replacement at Fire Station 12");
  });

  it("falls back to notice type, number and division when nothing names the work", () => {
    const notes = "City of Toronto RFT #5799155325 · Facilities Management. Contains information licensed under the Open Government Licence – Toronto.";
    expect(betterTenderTitle({ summary: "Please see Ariba event.", sourceNotes: notes })).toBe("Tender 5799155325 (Facilities Management)");
    expect(displayTitle("Please see Ariba event", "public_source", { sourceNotes: notes }).title).toBe("Tender 5799155325 (Facilities Management)");
  });

  it("keeps the stored title when no field helps", () => {
    expect(displayTitle("Please see Ariba event", "public_source").title).toBe("Please see Ariba event");
  });

  it("a clean title is never touched, and a manager's own title keeps its wording", () => {
    const t = "Réfection de la toiture – école Saint-Jérôme & fils";
    expect(displayTitle(t, "public_source", { summary: SEEKING }).title).toBe(t);
    expect(displayTitle("Please see my other post", "pm_post", { summary: SEEKING }).title).toBe("Please see my other post");
    expect(displayTitle("Repair Roof", "pm_post").title).toBe("Repair; Roof");
  });

  it("repairs rows already in the database when they are shown", () => {
    expect(displayTitle("Roof  repair\u0092s at Fire Hall \u0096 phase 2", "public_source").title).toBe("Roof; repair’s at Fire Hall – phase 2");
    expect(displayText("Scope: doors windows", "public_source")).toBe("Scope: • doors • windows");
    expect(displayText(null, "public_source")).toBeNull();
  });
});

describe("an award's status line is never a title (Dec 6, after PR 278)", () => {
  // tora-5679094606 on pmrfp.com: shown as "Awarded October 6, 2026 to JOE PACE & SONS…" once 278 went live.
  const STORED = "BOILER AND DOMESTIC HOT WATER SYSTEM UPGRADES AT TWO LONG TERM CARE HOMES This tender is only open to firms pre-qualified under RFSQ No";
  const HEADING = "BOILER AND DOMESTIC HOT WATER SYSTEM UPGRADES AT TWO LONG TERM CARE HOMES";
  const SUMMARY = "Awarded October 6, 2026 to JOE PACE & SONS CONTRACTING INC — value not disclosed. Past public contract issued by City of Toronto.";

  it("the status lines count as junk titles; a title that only mentions awards does not", () => {
    expect(isBadTenderTitle("Awarded October 6, 2026 to JOE PACE & SONS CONTRACTING INC — value not disclosed")).toBe(true);
    expect(isBadTenderTitle("Awarded May 12, 2026 to Acme Roofing (Ottawa) — $97,625 CAD")).toBe(true);
    expect(isBadTenderTitle("Past public contract issued by City of Toronto")).toBe(true);
    expect(isBadTenderTitle("Past public contract from the City of Toronto (Transportation Services)")).toBe(true);
    expect(isBadTenderTitle("Supply of awards and plaques for recreation programs")).toBe(false);
  });

  it("the live case shows the stored heading, never the award line", () => {
    const detail = displayTitle(STORED, "public_source", { summary: SUMMARY, scope: SUMMARY }).title;
    expect(detail).not.toMatch(/awarded/i);
    expect(detail.toLowerCase()).toBe(HEADING.toLowerCase());
    // list cards pass only the summary
    expect(displayTitle(STORED, "public_source", { summary: SUMMARY }).title).toBe(detail);
  });

  it("the import stores the heading, not the award line", () => {
    const ins = { title: STORED, summary: SUMMARY, scope: SUMMARY, requirements: null, submission_instructions: "", source_notes: "" };
    repairTenderInsert(ins);
    expect(ins.title).toBe(HEADING);
  });

  it("an award's text is never mined for a title: its supplier list is no title (tora-5213373859)", () => {
    const head = "Awarded September 10, 2025 to 373044 ONT LTD — $620,004 CAD.";
    const scope = `${head}\n\nSuppliers under Roster RFSQ No. Doc3512316731, Category 2: 1. 2049780 Ontario Ltd. o/a Ferdom Construction 2. 373044 Ontario Limited O/A Trans Canada Construction`;
    const summary = `${head} Past public contract from the City of Toronto (Engineering & Construction Services).`;
    expect(betterTenderTitle({ scope, summary })).toBeNull();
    const shown = displayTitle("Suppliers under Roster RFSQ No", "public_source", { scope, summary }).title;
    expect(shown).not.toMatch(/awarded|ferdom|trans canada/i);
    expect(shown.startsWith("Suppliers under Roster")).toBe(true);
    // with the award's notes, the notice type, number and division stand in (as for open Toronto tenders)
    const notes = "City of Toronto award · RFSQ #5213373859 · Engineering & Construction Services. Contains information licensed under the Open Government Licence – Toronto.";
    expect(displayTitle("Suppliers under Roster RFSQ No", "public_source", { scope, summary, sourceNotes: notes }).title)
      .toBe("Supplier prequalification 5213373859 (Engineering & Construction Services)");
    // a CanadaBuys award reads the same way
    expect(betterTenderTitle({ summary: "Awarded May 12, 2026 to Acme Roofing (Ottawa) — value not disclosed. Past public contract issued by Public Works Canada." })).toBeNull();
  });

  it("only a real heading is salvaged", () => {
    expect(salvageTitle(STORED)).toBe(HEADING);
    expect(salvageTitle("Amos Waited Outdoor Pool Replacement and Changeroom Renovations Ariba Discovery Posting Link: https://discovery.ariba.com/rfx/23339113"))
      .toBe("Amos Waited Outdoor Pool Replacement and Changeroom Renovations");
    expect(salvageTitle("Please see Ariba event for full details: https://portal.us.bn.cloud.ariba.com/d")).toBeNull();
    expect(salvageTitle("The City of Toronto is seeking bids for Contract No")).toBeNull();
    expect(salvageTitle("Snow clearing for The City of Toronto Contract No")).toBeNull();
    expect(salvageTitle("Please see Ariba event The work is listed there")).toBeNull();
    expect(salvageTitle("Roof replacement at Fire Station 12")).toBeNull();
    // 278's "Contract No" fix on pmrfp.com is unchanged: still read from the description
    const seeking = "The City of Toronto is seeking bids for Contract No. 26ECS-LU-03SM for roof replacement at Fire Station 12. Bids close in January.";
    expect(displayTitle("The City of Toronto is seeking bids for Contract No", "public_source", { scope: seeking }).title).toBe("Roof replacement at Fire Station 12");
  });
});

describe("a repaired title never moves a listing", () => {
  const row: TorontoRow = {
    "Document Number": "5937984996",
    "RFx (Solicitation) Type": "RFT",
    "Issue Date": "2026-12-01",
    "Submission Deadline": "2026-12-20",
    "High Level Category": "Construction Services",
    "Division": "Facilities Management",
    "Solicitation Document Description": "The City of Toronto is seeking bids for Contract No. 26ECS-LU-03SM for roof replacement at Fire Station 12. Bids close in January.",
  };
  const OLD_SLUG = "the-city-of-toronto-is-seeking-bids-for-contract-no-tor-5937984996";
  const OLD_TITLE = "The City of Toronto is seeking bids for Contract No";
  const URL = `https://www.toronto.ca/business-economy/doing-business-with-the-city/searching-bidding-on-city-contracts/toronto-bids-portal/?doc=5937984996`;

  it("repairTenderInsert changes text, never slug or source_url", () => {
    const ins = torontoToRfpInsert(row, "2026-12-01")!;
    const before = { slug: ins.slug, source_url: ins.source_url };
    ins.title = "Please see Ariba event";
    repairTenderInsert(ins);
    expect(ins.title).toBe("Roof replacement at Fire Station 12");
    expect({ slug: ins.slug, source_url: ins.source_url }).toEqual(before);
  });

  const source: Source = {
    key: "toronto", minMatchesToArchive: 1,
    collect: async (today) => {
      const insert = torontoToRfpInsert(row, today)!;
      return [{ insert, categories: ["roofing"], regionSlug: "toronto" } satisfies Candidate];
    },
  };

  function fakeD1(title = OLD_TITLE) {
    const sql: { sql: string; args: unknown[] }[] = [];
    const existing = { id: "row-1", slug: OLD_SLUG, source_url: URL, status: "published", deadline: "2026-12-20", title, summary: "s", region_id: "r1", updated_at: "2026-12-01T00:00:00Z" };
    const stmt = (text: string, args: unknown[] = []): D1Statement => ({
      bind: (...values) => stmt(text, values),
      first: async () => null,
      all: async <T,>() => ({ success: true, results: (/FROM rfp_posts WHERE source_type/.test(text) ? [existing] : []) as T[], meta: {} }),
      run: async () => ({ success: true, results: [], meta: { changes: 1 } }),
      // recorded when sent in a batch
      ...({ text, args } as object),
    });
    const db: D1Binding = {
      prepare: (text) => stmt(text),
      batch: async <T,>(statements: D1Statement[]) => statements.map((s) => {
        const { text, args } = s as unknown as { text: string; args: unknown[] };
        sql.push({ sql: text, args });
        const results = /FROM trade_categories/.test(text) ? [{ id: "c1", slug: "roofing" }]
          : /FROM regions/.test(text) ? [{ id: "r1", slug: "toronto" }, { id: "r0", slug: "canada" }] : [];
        return { success: true, results: results as T[], meta: { changes: 1 } };
      }),
    };
    return { db, sql };
  }

  it("a re-import matches the stored row by source_url, updates its title, and leaves slug alone", async () => {
    const { db, sql } = fakeD1();
    const dry = await syncPublicSources(db, [source], { today: "2026-12-06", dry: true });
    expect(dry.body).toMatchObject({ dry: true, wouldInsert: 0, wouldRefresh: 1, wouldArchive: 0 });

    const live = await syncPublicSources(db, [source], { today: "2026-12-06", dry: false });
    expect(live.status).toBe(200);
    const update = sql.find((s) => /UPDATE rfp_posts/.test(s.sql) && /SET title=/.test(s.sql));
    expect(update, "title refresh was written").toBeTruthy();
    expect(update!.sql).not.toMatch(/slug\s*=/i);
    expect(update!.args[0]).toBe("Roof replacement at Fire Station 12");
    expect(sql.some((s) => /INSERT INTO rfp_posts/.test(s.sql))).toBe(false);
  });

  it("replacing a junk title is our clean-up: the row is refreshed, no change is logged", async () => {
    const { db, sql } = fakeD1();
    await syncPublicSources(db, [source], { today: "2026-12-06", dry: false });
    expect(sql.some((s) => /UPDATE rfp_posts/.test(s.sql) && /SET title=/.test(s.sql)), "title refresh was written").toBe(true);
    expect(sql.some((s) => /INSERT INTO rfp_changes/.test(s.sql))).toBe(false);
  });

  it("an award line saved as a title by mistake is put right at the next import, unlogged", async () => {
    const { db, sql } = fakeD1("Awarded October 6, 2026 to JOE PACE & SONS CONTRACTING INC — value not disclosed");
    await syncPublicSources(db, [source], { today: "2026-12-06", dry: false });
    const update = sql.find((s) => /UPDATE rfp_posts/.test(s.sql) && /SET title=/.test(s.sql));
    expect(update!.args[0]).toBe("Roof replacement at Fire Station 12");
    expect(sql.some((s) => /INSERT INTO rfp_changes/.test(s.sql))).toBe(false);
  });

  it("a title the buyer changed is still logged", async () => {
    const { db, sql } = fakeD1("Roof replacement at Fire Station 14");
    await syncPublicSources(db, [source], { today: "2026-12-06", dry: false });
    const logged = sql.find((s) => /INSERT INTO rfp_changes/.test(s.sql));
    expect(logged, "title change logged").toBeTruthy();
    expect(logged!.args).toEqual(expect.arrayContaining(["title", "Roof replacement at Fire Station 14", "Roof replacement at Fire Station 12"]));
  });
});
