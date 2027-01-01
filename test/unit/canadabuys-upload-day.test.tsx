import { isValidElement, type ReactElement } from "react";
import { gunzipSync, gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** An admin's evening upload of CanadaBuys: what closes today is still open, in the browser that prepares the file and on the server that reads it. */
const h = vi.hoisted(() => ({ today: [] as string[], kept: [] as string[], states: [] as unknown[] }));
vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (first: unknown) => [h.states.length ? h.states.shift() : first, () => {}] }));
vi.mock("@/lib/access/access", () => ({ getSession: async () => ({ userId: "u1", profile: { primary_role: "admin", status: "active" } }), isAdminRole: (r: string) => r === "admin" }));
vi.mock("@/lib/d1/staging-config", async (original) => ({ ...(await original<object>()), isVpsLiveCustomerAuth: () => true }));
vi.mock("@/lib/d1/http-binding", async (original) => ({ ...(await original<object>()), vpsAppDatabase: () => ({}) }));
vi.mock("@/lib/audit", () => ({ logAudit: async () => {} }));
vi.mock("@/lib/tenders/sync", () => ({
  syncPublicSources: async (_db: unknown, sources: { collect: (today: string) => Promise<{ insert: { slug: string } }[]> }[], o: { today: string }) => {
    h.today.push(o.today);
    h.kept = (await Promise.all(sources.map((s) => s.collect(o.today)))).flat().map((r) => r.insert.slug);
    return { status: 200, body: {} };
  },
}));

import { POST } from "@/app/api/admin/canadabuys/upload/route";
import { CanadabuysUpload } from "@/components/admin/canadabuys-upload";
import { CANADABUYS_OPEN_URL } from "@/lib/tenders/canadabuys";

const row = (ref: string, closes: string) => ({
  "title-titre-eng": "Furnace Replacements", "referenceNumber-numeroReference": ref, "tenderClosingDate-appelOffresDateCloture": `${closes}T14:00:00`,
  "procurementCategory-categorieApprovisionnement": "*SRV", "noticeType-avisType-eng": "Request for Proposal", "regionsOfDelivery-regionsLivraison-eng": "*Ontario (except NCR)",
  "noticeURL-URLavis-eng": `https://canadabuys.canada.ca/en/tender-opportunities/tender-notice/${ref}`,
});
const ROWS = [row("cb-yesterday", "2026-12-30"), row("cb-today", "2026-12-31"), row("cb-later", "2027-01-20")];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-01T01:00:00Z")); // 8 pm on December 31 in Toronto, already January 1 in UTC
  Object.assign(h, { today: [], kept: [], states: [] });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("an evening CanadaBuys upload", () => {
  it("the server keeps what closes today", async () => {
    const body = new Uint8Array(gzipSync(JSON.stringify({ kind: "open", files: [CANADABUYS_OPEN_URL], rows: ROWS })));
    const res = await POST(new Request("https://pmrfp.com/api/admin/canadabuys/upload", { method: "POST", body, headers: { origin: "https://pmrfp.com", "content-type": "application/octet-stream" } }));
    expect(res.status).toBe(200);
    expect(h.today).toEqual(["2026-12-31"]);
    expect(h.kept.map((slug) => slug.split("-").at(-1))).toEqual(["today", "later"]);
  });

  it("the browser sends what closes today", async () => {
    const columns = Object.keys(ROWS[0]) as (keyof (typeof ROWS)[0])[];
    const csv = [columns.join(","), ...ROWS.map((r) => columns.map((c) => r[c]).join(","))].join("\n");
    let sent: Uint8Array | null = null;
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => { sent = new Uint8Array(init.body as ArrayBuffer); return Response.json({}); });
    h.states = [[new File([csv], CANADABUYS_OPEN_URL.split("/").pop()!)]]; // the picked files are the first state the form keeps
    const buttons: ReactElement<{ onClick: () => void; children: unknown }>[] = [];
    const walk = (n: unknown): void => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!isValidElement<{ onClick: () => void; children: unknown }>(n)) return;
      if (n.type === "button") buttons.push(n);
      walk(n.props.children);
    };
    walk(CanadabuysUpload({ kind: "open", files: [CANADABUYS_OPEN_URL], label: "Open tenders" }));
    buttons.find((b) => b.props.children === "Preview")!.props.onClick();
    await vi.waitFor(() => expect(sent).not.toBeNull());
    const payload = JSON.parse(gunzipSync(sent!).toString()) as { rows: Record<string, string>[] };
    expect(payload.rows.map((r) => r["referenceNumber-numeroReference"])).toEqual(["cb-today", "cb-later"]);
  });
});
