import { expect, it } from "vitest";
import { intelTitle, parseDocNumber } from "@/lib/project-intel/normalize/toronto";
import { extractFacts, segment } from "@/lib/project-intel/normalize/text";
import { loadFixture } from "./helpers";

const BOILERPLATE = /invitation by the city|https?:|please see|^refer to|contract no$|^the works? includes|^work of this contract|^to prospective|^\.\d/i;

it("never titles an open City solicitation with boilerplate, a URL or a fragment", () => {
  const sol = loadFixture("toronto-solicitations");
  const open = sol.records.filter((r) => String(r["Submission Deadline"]) >= "2026-12-02");
  const titles = open.map((r) =>
    intelTitle(String(r["Solicitation Document Description"] ?? ""), String(r["RFx (Solicitation) Type"]), String(r["Document Number"]), String(r.Division)),
  );
  for (const t of titles) {
    expect(t).not.toMatch(BOILERPLATE);
    expect(t.length).toBeGreaterThanOrEqual(12);
    expect(t[0]).toMatch(/[A-Z0-9]/);
  }
  const rennie = titles[open.findIndex((r) => r["Document Number"] === "5799155325")];
  expect(rennie).toMatch(/^Refrigeration equipment upgrades/);
  expect(rennie).toContain("Rennie Park AIR");
});

it("does not split a sentence at a street or number abbreviation", () => {
  expect(segment("Renovation of the building located at 674 Dundas St. W in Toronto. Work starts in May.").map((s) => s.text)).toEqual([
    "Renovation of the building located at 674 Dundas St. W in Toronto",
    "Work starts in May.",
  ]);
});

it("recovers the City's document number from the shapes it is really published in", () => {
  expect(parseDocNumber(" 5799155325")).toEqual({ doc: "5799155325", alternates: [] });
  expect(parseDocNumber("�3674586673")).toEqual({ doc: "3674586673", alternates: [] });
  expect(parseDocNumber("Notice9134187160")?.doc).toBe("9134187160");
  expect(parseDocNumber("4147794028 (4147794029)")).toEqual({ doc: "4147794028", alternates: ["4147794029"] });
  for (const bad of [null, "None", "xxxxxxxx", "390513test", "3710106+0111"]) expect(parseDocNumber(bad)).toBeNull();
});

it("does not read a trade out of a firm's name", () => {
  const raw = "Refrigeration equipment upgrades at 1 Rennie Terrace.  This Request for Tender is open only to the following firms pre-qualified under RFSQ No. Doc4906085019: 1. Frank Pellegrino General Contracting Limited  2. Acme Mechanical Inc.";
  const trades = extractFacts(raw).trades.map((t) => t.value);
  expect(trades).not.toContain("general-contracting");
});
