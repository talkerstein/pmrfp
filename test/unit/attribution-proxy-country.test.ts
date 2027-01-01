import { describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@/lib/attribution/landings", () => ({ countLanding: vi.fn(), flushLandings: vi.fn() }));

import { withAttribution } from "@/lib/attribution/proxy";
import { FT_COOKIE, parseFirstTouch } from "@/lib/attribution/cookie";

const firstTouch = (headers: Record<string, string>) => {
  const request = new NextRequest("https://pmrfp.com/trades/hvac", { headers });
  return parseFirstTouch(withAttribution(request, NextResponse.next(), "en").cookies.get(FT_COOKIE)?.value);
};

describe("first-touch country", () => {
  it("reads the header our server sends", () => {
    expect(firstTouch({ "cf-ipcountry": "CA" })?.country).toBe("CA");
    expect(firstTouch({ "x-vercel-ip-country": "", "cf-ipcountry": "US" })?.country).toBe("US");
  });

  it("stays empty when the country is unknown", () => {
    expect(firstTouch({})?.country).toBe("");
    expect(firstTouch({ "cf-ipcountry": "T1" })?.country).toBe("");
  });
});
