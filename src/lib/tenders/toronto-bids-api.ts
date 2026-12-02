const TOBIDS_URL =
  "https://secure.toronto.ca/c3api_data/v2/DataAccess.svc/pmmd_solicitations/feis_solicitation_published";

export interface PublicSolicitation {
  id: string;
  Status?: string;
  Solicitation_Document_Number?: string;
  Solicitation_Document_Type?: string;
  High_Level_Category?: string;
  Client_Division?: string[];
  Posting_Title?: string;
  Solicitation_Document_Description?: string;
  Date_Awarded?: string;
  Wards?: string[];
  Awarded_Suppliers?: {
    Successful_Bidder?: string;
    Award_Amount?: string | number;
    Date_Awarded?: string;
    AwardedDate?: string;
  }[];
}

export async function fetchTorontoBidSolicitations(): Promise<PublicSolicitation[]> {
  const pageSize = 1_000;
  const fields = [
    "id", "Status", "Awarded_Suppliers", "Date_Awarded", "Client_Division", "High_Level_Category",
    "Posting_Title", "Solicitation_Document_Description", "Solicitation_Document_Number", "Solicitation_Document_Type", "Wards",
  ].join(",");
  const signal = AbortSignal.timeout(22_000);
  async function readPage(skip: number, count = false) {
    const url = new URL(TOBIDS_URL);
    url.search = new URLSearchParams({
      $format: "application/json;odata.metadata=none", $select: fields, $orderby: "id",
      $top: String(pageSize), $skip: String(skip), ...(count && { $count: "true" }),
    }).toString();
    const res = await fetch(url, { cache: "no-store", signal });
    if (!res.ok) throw new Error(`Toronto Bids API: HTTP ${res.status}`);
    const page = await res.json() as { value: PublicSolicitation[]; "@odata.count"?: number };
    if (!Array.isArray(page.value)) throw new Error("Toronto Bids API: unexpected response");
    return page;
  }

  const first = await readPage(0, true);
  const count = first["@odata.count"];
  if (!Number.isSafeInteger(count) || !count || count < 1 || count > 20_000) {
    throw new Error("Toronto Bids API: invalid record count");
  }
  const records = [...first.value];
  // Read in small groups to keep concurrent requests to the City's API bounded.
  for (let skip = pageSize; skip < count; skip += 4 * pageSize) {
    const offsets = [skip, skip + pageSize, skip + 2 * pageSize, skip + 3 * pageSize]
      .filter(offset => offset < count);
    const pages = await Promise.all(offsets.map(offset => readPage(offset)));
    for (const page of pages) records.push(...page.value);
  }
  if (records.length !== count || records.some(record => !record.id) ||
      new Set(records.map(record => record.id)).size !== count) {
    throw new Error("Toronto Bids API: incomplete snapshot");
  }
  return records;
}
