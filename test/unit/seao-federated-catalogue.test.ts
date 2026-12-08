import { afterEach, describe, expect, it, vi } from "vitest";
import { politeFetch } from "@/lib/contract-history/fetch";
import {
  resolveSeaoFileList,
  SEAO_DATASET_ID,
  SEAO_FEDERATED_CATALOGUE,
  seaoDownloadUrl,
} from "@/lib/contract-history/sources/seao-files";

vi.mock("@/lib/contract-history/fetch", () => ({ politeFetch: vi.fn() }));

const published = (file: string) => seaoDownloadUrl(file, "8e8c42d0-8849-4933-89e5-72e3d2aba86f");
const catalogue = (urls: string[], id = SEAO_DATASET_ID) =>
  Response.json({ success: true, result: { id, resources: urls.map((url) => ({ name: "English label", url })) } });

afterEach(() => vi.resetAllMocks());

describe("SEAO federated catalogue", () => {
  it("discovers the next official file automatically while the Quebec index is unavailable", async () => {
    const first = published("hebdo_20261207_20261213.json");
    const next = published("hebdo_20261214_20261220.json");
    vi.mocked(politeFetch)
      .mockResolvedValueOnce(catalogue([first]))
      .mockResolvedValueOnce(catalogue([first, next]));
    const challengedIndex = async () => "";

    const initial = await resolveSeaoFileList(challengedIndex);
    expect(initial.from).toBe("federated");
    expect(initial.files[0].url).toBe(first);
    const updated = await resolveSeaoFileList(challengedIndex);
    expect(updated.from).toBe("federated");
    expect(updated.files.slice(0, 2).map((file) => file.url)).toEqual([next, first]);
    expect(politeFetch).toHaveBeenCalledWith(SEAO_FEDERATED_CATALOGUE, expect.anything());
  });

  it("keeps the bundled list when the catalogue returns unrelated or noncanonical URLs", async () => {
    const next = published("hebdo_20261207_20261213.json");
    vi.mocked(politeFetch)
      .mockResolvedValueOnce(catalogue([next], "unrelated"))
      .mockResolvedValueOnce(catalogue([
        next.replace(SEAO_DATASET_ID, "00000000-0000-0000-0000-000000000000"),
        next.replace("www.donneesquebec.ca", "unrelated.example"),
        `${next}?unrecognized=1`,
      ]));
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await resolveSeaoFileList(async () => "");
      expect(result.from).toBe("saved");
      expect(result.files.some((file) => file.url === next)).toBe(false);
    }
  });

  it("keeps using the primary catalogue when it has current weekly links", async () => {
    const next = published("hebdo_20261207_20261213.json");
    const result = await resolveSeaoFileList(async () => `<a href="${next}">Download</a>`);
    expect(result.from).toBe("page");
    expect(result.files[0].url).toBe(next);
    expect(politeFetch).not.toHaveBeenCalled();
  });
});
