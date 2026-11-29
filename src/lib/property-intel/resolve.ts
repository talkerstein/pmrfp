/**
 * PROPERTY INTEL: match a parsed address to the City of Toronto's official
 * address points, and say honestly when it cannot pick one. Pure
 * (test/unit/property-intel/resolve.test.ts).
 *
 * The CKAN search is loose on purpose (a case-insensitive word search on the
 * street name, plus the exact civic number), so this step does the strict
 * part:
 *   - the street name must be equal, not merely contain the words;
 *   - a typed street type or direction must agree;
 *   - an UNtyped type or direction that leaves two different streets
 *     ("100 King St" -> King St E and King St W) is ambiguous, never a guess;
 *   - several points on ONE street address (land + structure + entrance)
 *     are merged: permits may be filed against any of them
 *     ("2 St Clair Ave W" has two points; its permits use the second).
 *
 * Address-point quirks seen live on 2026-11-29: empty values come back as the
 * string "None"; ADDRESS_POINT_ID is an integer while permits carry GEO_ID as
 * text; LINEAR_NAME is title case ("Stratheden"), permits are upper case.
 */
import { pointNumbers, streetKey, typeLabel, type ParsedAddress } from "./address";

type Row = Record<string, unknown>;

export interface AddressPoint {
  evidenceId: string;
  geoId: string;
  /** "5 Stratheden Rd" as the City writes it. */
  addressFull: string;
  /** "Stratheden Rd" (the street, no number). */
  streetFull: string;
  streetName: string;
  /** Title case as the City spells it ("Rd"), or null. */
  streetType: string | null;
  direction: string | null;
  number: string;
  addressClass: string | null;
  municipality: string | null;
  ward: string | null;
  lat: number | null;
  lng: number | null;
}

export type Resolution =
  | { status: "resolved"; street: string; points: AddressPoint[] }
  | { status: "ambiguous"; candidates: { street: string; addressFull: string; points: AddressPoint[] }[] }
  /**
   * `within`: address points on the same street whose number RANGE contains
   * the typed civic ("51 Bredonhill Crt" -> "1-87 Bredonhill Crt"). Offered
   * as a link, never resolved silently: the City does not say which numbers
   * a range covers, so this is a suggestion.
   */
  | { status: "not_found"; within?: { addressFull: string; street: string }[] };

const s = (v: unknown): string | null => {
  if (v == null) return null;
  const t = String(v).replace(/\s+/g, " ").trim();
  return t && t !== "None" && t !== "null" ? t : null;
};

function coords(v: unknown): { lat: number | null; lng: number | null } {
  try {
    const g = typeof v === "string" ? JSON.parse(v) : v;
    const c = (g as { coordinates?: unknown })?.coordinates;
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number" && c[1] > 43 && c[1] < 44.5 && c[0] < -78.5 && c[0] > -80) {
      return { lng: c[0], lat: c[1] };
    }
  } catch {
    /* geometry is optional */
  }
  return { lat: null, lng: null };
}

export function toPoint(r: Row): AddressPoint | null {
  const geoId = s(r.ADDRESS_POINT_ID);
  const name = s(r.LINEAR_NAME);
  const number = s(r.ADDRESS_NUMBER);
  if (!geoId || !name || !number) return null;
  const type = s(r.LINEAR_NAME_TYPE);
  const dir = s(r.LINEAR_NAME_DIR);
  const streetFull = s(r.LINEAR_NAME_FULL) ?? [name, type, dir].filter(Boolean).join(" ");
  return {
    evidenceId: `toronto-address-points:${s(r._id) ?? geoId}`,
    geoId,
    addressFull: s(r.ADDRESS_FULL) ?? `${number} ${streetFull}`,
    streetFull,
    streetName: streetKey(name),
    streetType: type,
    direction: dir ? dir.slice(0, 1).toUpperCase() : null,
    number: number.toUpperCase().replace(/\s+/g, ""),
    addressClass: s(r.ADDRESS_CLASS_DESC),
    municipality: s(r.MUNICIPALITY_NAME),
    ward: s(r.WARD_NAME),
    ...coords(r.geometry),
  };
}

/** Same street type? The City spells a few types two ways (Crcl/Crct); compare loosely on the label. */
function sameType(parsedCode: string, pointType: string | null): boolean {
  if (!pointType) return false;
  const a = (typeLabel(parsedCode) ?? parsedCode).toLowerCase();
  const b = pointType.toLowerCase();
  return a === b || parsedCode.toLowerCase() === b;
}

const sameStreet = (p: AddressPoint, a: ParsedAddress): boolean =>
  p.streetName === a.streetName && (a.streetType ? sameType(a.streetType, p.streetType) : true) && (a.direction ? p.direction === a.direction : true);

export function resolvePoints(rows: Row[], a: ParsedAddress): Resolution {
  const wantNums = new Set(pointNumbers(a).map((n) => n.toUpperCase().replace(/\s+/g, "")));
  const points = rows
    .map(toPoint)
    .filter((p): p is AddressPoint => p != null)
    .filter((p) => wantNums.has(p.number) && sameStreet(p, a));
  if (!points.length) return { status: "not_found" };
  const byStreet = new Map<string, AddressPoint[]>();
  for (const p of points) {
    const k = p.streetFull.toUpperCase();
    byStreet.set(k, [...(byStreet.get(k) ?? []), p]);
  }
  // Stable order: the class the City lists first (Land) leads, then by id.
  const order = (p: AddressPoint) => ({ Land: 0, Structure: 1, "Structure Entrance": 2, "Land Entrance": 3 })[p.addressClass ?? ""] ?? 4;
  const sorted = (ps: AddressPoint[]) => [...ps].sort((x, y) => order(x) - order(y) || Number(x.geoId) - Number(y.geoId));
  if (byStreet.size === 1) {
    const [street, ps] = [...byStreet.entries()][0];
    return { status: "resolved", street, points: sorted(ps) };
  }
  return {
    status: "ambiguous",
    candidates: [...byStreet.values()]
      .map((ps) => sorted(ps))
      .map((ps) => ({ street: ps[0].streetFull, addressFull: ps[0].addressFull, points: ps }))
      .sort((x, y) => x.street.localeCompare(y.street)),
  };
}

const int = (v: unknown): number | null => {
  const n = Number(s(v));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Range address points on this street that contain the typed civic. Same
 * side of the street only: when both ends of a range are odd (or both even),
 * a number of the other parity is across the road ("105 Queen St E" is not in
 * "104-110 Queen St E"). Rows come from a street scan in lookup.ts.
 */
export function rangesContaining(rows: Row[], a: ParsedAddress): { addressFull: string; street: string }[] {
  if (a.civicSuffix || a.rangeTo) return [];
  const out = new Map<string, { addressFull: string; street: string }>();
  for (const r of rows) {
    const p = toPoint(r);
    const lo = int(r.LO_NUM);
    const hi = int(r.HI_NUM);
    if (!p || lo == null || hi == null || hi <= lo || !sameStreet(p, a)) continue;
    if (a.civic < lo || a.civic > hi) continue;
    if (lo % 2 === hi % 2 && a.civic % 2 !== lo % 2) continue;
    out.set(p.addressFull.toUpperCase(), { addressFull: p.addressFull, street: p.streetFull });
  }
  return [...out.values()].sort((x, y) => x.addressFull.localeCompare(y.addressFull)).slice(0, 5);
}

/** The permit street filter for a resolved street: the City's upper-case permit fields. */
export function permitStreetFilter(a: ParsedAddress, p: AddressPoint | null): { STREET_NAME: string; STREET_TYPE?: string; STREET_DIRECTION?: string } {
  const f: { STREET_NAME: string; STREET_TYPE?: string; STREET_DIRECTION?: string } = { STREET_NAME: a.streetName };
  const typeCode = a.streetType ?? (p?.streetType ? p.streetType.toUpperCase() : null);
  if (typeCode) f.STREET_TYPE = typeCode;
  const dir = a.direction ?? p?.direction ?? null;
  if (dir) f.STREET_DIRECTION = dir;
  return f;
}
