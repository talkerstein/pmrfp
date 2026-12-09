import { afterEach, expect, it, vi } from "vitest";
import { classifyNsAward, fetchNsAwards, NS_AWARDS_URL } from "../../src/lib/tenders/nova-scotia";

const today = "2026-12-04";
const award = {
  tender_id: "NS-1", tender_description: "Roof replacement", vendor: "Roofing Company",
  awarded_date: "2026-11-30T00:00:00.000", awarded_amount: "1000",
  entity: "Nova Scotia", service: "N", construction: "Y",
};

afterEach(() => vi.unstubAllGlobals());

it("uses the official API and the same one-year window when the CSV export returns 410", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 410 }))
    .mockResolvedValueOnce(Response.json([award]));
  vi.stubGlobal("fetch", fetch);
  const rows = await fetchNsAwards(today);
  expect(fetch.mock.calls[0][0]).toBe(NS_AWARDS_URL);
  const fallback = fetch.mock.calls[1][0] as URL;
  expect(fallback.href).toContain("https://data.novascotia.ca/resource/m6ps-8j6u.json");
  expect(fallback.searchParams.get("$where")).toBe("awarded_date >= '2025-12-04T00:00:00' AND awarded_date < '2026-12-05T00:00:00'");
  expect(rows).toMatchObject([{ VENDOR: award.vendor, TENDER_ID: award.tender_id }]);
  expect(classifyNsAward(rows[0], today)).toContain("roofing");
});

it("rejects an incomplete API snapshot instead of allowing it to drive archive decisions", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response("wrong,header\nfoo,bar"))
    .mockResolvedValueOnce(Response.json([{ tender_id: "NS-1" }]));
  vi.stubGlobal("fetch", fetch);
  await expect(fetchNsAwards(today)).rejects.toThrow("incomplete snapshot");
});
