import { describe, expect, it, vi } from "vitest";
import { CANADABUYS_OPEN_URL } from "@/lib/tenders/canadabuys";
import {
  allowedSources,
  canadabuysFetch,
  canadabuysFetchAllowed,
  canadabuysFetchMode,
  CanadabuysFetchDisabledError,
} from "@/lib/tenders/canadabuys-access";

// Rishon, Dec 7 2026: "go with it anyway". CANADABUYS_DIRECT_FETCH=open
// downloads the CanadaBuys open-tender file daily, and nothing else.

describe("CANADABUYS_DIRECT_FETCH=open: the open-tender file only", () => {
  const sources = [{ key: "toronto" }, { key: "canadabuys" }, { key: "awards" }, { key: "canadabuys-closed" }];

  it("reads the switch", () => {
    expect(canadabuysFetchMode({})).toBe("off");
    expect(canadabuysFetchMode({ CANADABUYS_DIRECT_FETCH: "open" })).toBe("open");
    expect(canadabuysFetchMode({ CANADABUYS_DIRECT_FETCH: "1" })).toBe("all");
    expect(canadabuysFetchMode({ CANADABUYS_DIRECT_FETCH: "yes" })).toBe("off");
    expect(canadabuysFetchAllowed({ CANADABUYS_DIRECT_FETCH: "open" })).toBe(true);
  });

  it("the crons fetch the open feed but leave past contracts and the closed archive to uploads", () => {
    expect(allowedSources(sources, "open").map((s) => s.key)).toEqual(["toronto", "canadabuys"]);
    expect(allowedSources(sources, "all")).toHaveLength(4);
    expect(allowedSources(sources, "off").map((s) => s.key)).toEqual(["toronto"]);
  });

  it("downloads the open-tender file, the one the importer asks for", async () => {
    const prev = process.env.CANADABUYS_DIRECT_FETCH;
    process.env.CANADABUYS_DIRECT_FETCH = "open";
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => {
      calls.push(String(u));
      return new Response("ok");
    });
    try {
      await canadabuysFetch(CANADABUYS_OPEN_URL);
      expect(calls).toEqual([CANADABUYS_OPEN_URL]);
    } finally {
      vi.unstubAllGlobals();
      if (prev === undefined) delete process.env.CANADABUYS_DIRECT_FETCH;
      else process.env.CANADABUYS_DIRECT_FETCH = prev;
    }
  });

  it("refuses any other CanadaBuys file without making a request", async () => {
    const prev = process.env.CANADABUYS_DIRECT_FETCH;
    process.env.CANADABUYS_DIRECT_FETCH = "open";
    try {
      await expect(
        canadabuysFetch("https://canadabuys.canada.ca/opendata/pub/awardNotice-avisAttribution-2025-2026.csv"),
      ).rejects.toBeInstanceOf(CanadabuysFetchDisabledError);
    } finally {
      if (prev === undefined) delete process.env.CANADABUYS_DIRECT_FETCH;
      else process.env.CANADABUYS_DIRECT_FETCH = prev;
    }
  });
});
