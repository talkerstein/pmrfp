import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HomeBoard, type BoardItem } from "@/components/home-v2/home-board";
import { LEAD_DAYS, areasIn, biddableFirst, provincesFirst } from "@/lib/home-v2/live-rows";

const row = (title: string, days: number | null, place = "Ontario"): BoardItem => ({
  slug: title.toLowerCase().replaceAll(" ", "-"), title, trade: "HVAC", tradeKey: "HVAC", place, region: "ontario", days, day: "4", month: "Jan", pm: false, demo: false,
});

describe("the board opens on work there is still time to bid on", () => {
  it("puts tenders closing today or tomorrow after the rest, and drops none", () => {
    const items = [row("Today", 0), row("Tomorrow", 1), row("Edge", LEAD_DAYS), row("Later", 14), row("Open ended", null)];
    expect(biddableFirst(items).map((i) => i.title)).toEqual(["Edge", "Later", "Open ended", "Today", "Tomorrow"]);
  });

  it("shows a tender that was published twice once, with the repeat at the end", () => {
    const items = [row("Upgrade", 9), row("Upgrade", 9), row("Upgrade", 9, "Quebec"), row("Roof", 10)];
    expect(biddableFirst(items).map((i) => `${i.title} ${i.place}`)).toEqual(["Upgrade Ontario", "Upgrade Quebec", "Roof Ontario", "Upgrade Ontario"]);
  });
});

describe("the board's numbers", () => {
  const render = (items: BoardItem[], total: number, signedIn = false) =>
    renderToStaticMarkup(
      <HomeBoard items={items} total={total} countryName="Canada" areaLabel="Province or city" regions={[{ slug: "ontario", label: "Ontario" }]} trades={[]} signedIn={signedIn} hrefs={{ tender: "/rfps/", board: "/rfps", signUp: "/sign-up", alert: "/weekly-email" }} alertLabel="Weekly email" />,
    );
  const many = [row("Tomorrow", 1), ...Array.from({ length: 11 }, (_, i) => row(`Job ${i}`, 10 + i))];

  it("say how many are open in the whole country, not how many the page was sent", () => {
    const html = render(many, 321);
    expect(html).toContain("<b>321</b> open. The ones you still have time to bid on come first.");
    expect(html).toContain("313 more behind a free account.");
    expect(html).not.toContain("closing soonest");
    expect(html).not.toContain("Closes tomorrow");
    expect(render(Array.from({ length: 25 }, (_, i) => row(`Job ${i}`, 10 + i)), 321, true)).toContain("See all 321 on the board");
  });

  it("leave the note off when nothing is about to close", () => {
    expect(render([row("Roof", 10)], 1)).toContain("<b>1</b> open</span></p>");
  });

  it("name the place list for the country", () => {
    expect(render(many, 12)).toContain("Province or city");
  });
});

describe("places", () => {
  it("lists provinces A to Z, then cities", () => {
    const names = ["Saint-Jérôme", "Laval", "Quebec", "Ontario", "Alberta", "Toronto"];
    expect(provincesFirst(names.map((name) => ({ name }))).map((r) => r.name)).toEqual(["Alberta", "Ontario", "Quebec", "Laval", "Saint-Jérôme", "Toronto"]);
    expect(provincesFirst([{ name: "Texas" }, { name: "Austin" }, { name: "Ohio" }]).map((r) => r.name)).toEqual(["Ohio", "Texas", "Austin"]);
  });

  it("shows a business's areas in the visitor's country only", () => {
    const canada = new Set(["Ontario", "Toronto"]);
    expect(areasIn(["United States", "Canada", "Ontario"], canada, "Canada")).toEqual(["Canada"]);
    expect(areasIn(["Texas", "Ontario", "Toronto"], canada, "Canada")).toEqual(["Ontario", "Toronto"]);
    expect(areasIn(["Texas"], canada, "Canada")).toEqual(["Texas"]);
    expect(areasIn([], canada, "Canada")).toEqual([]);
  });
});
