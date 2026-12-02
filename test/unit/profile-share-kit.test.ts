import { describe, expect, it } from "vitest";
import { encodeQr, qrCapacity, qrDataCodewords, qrErrorCorrection, qrMaskBit, qrSvg, qrSvgPath, QR_MAX_VERSION, type QrCode } from "@/lib/qr/encode";
import dashClient from "@/i18n/messages/dashClient";

const URL_EN = "https://pmrfp.com/directory/northline-electrical";

/**
 * An independent reader for the tests: finds the mask from the format bits,
 * rebuilds the fixed-pattern map from the standard's layout, walks the
 * zigzag, undoes the block interleave and reads the byte-mode text. No error
 * correction: a single wrong module fails the comparison.
 */
function readQr(qr: QrCode): { text: string; mask: number; level: number } {
  const n = qr.size;
  const version = (n - 17) / 4;
  const m = qr.modules;
  // Format bits, first copy (around the top-left finder).
  const cells: [number, number][] = [];
  for (let i = 0; i <= 5; i++) cells.push([8, i]);
  cells.push([8, 7], [8, 8], [7, 8]);
  for (let i = 9; i < 15; i++) cells.push([14 - i, 8]);
  let format = 0;
  cells.forEach(([x, y], i) => {
    if (m[y][x]) format |= 1 << i;
  });
  format ^= 0x5412;
  const mask = (format >>> 10) & 7;
  const level = (format >>> 13) & 3;

  const fixed = Array.from({ length: n }, () => new Array<boolean>(n).fill(false));
  const box = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) fixed[y][x] = true;
  };
  box(0, 0, 8, 8); // finder + separator + format, top-left
  box(n - 8, 0, n - 1, 8); // top-right
  box(0, n - 8, 8, n - 1); // bottom-left
  box(6, 0, 6, n - 1); // timing
  box(0, 6, n - 1, 6);
  const align = version === 1 ? [] : [6, ...(version >= 7 ? [(6 + n - 7) / 2] : []), n - 7];
  for (const ax of align) for (const ay of align) {
    const corner = (ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6);
    if (!corner) box(ax - 2, ay - 2, ax + 2, ay + 2);
  }
  if (version >= 7) {
    box(n - 11, 0, n - 9, 5);
    box(0, n - 11, 5, n - 9);
  }

  const bits: number[] = [];
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? n - 1 - vert : vert;
        if (!fixed[y][x]) bits.push(m[y][x] !== qrMaskBit(mask, x, y) ? 1 : 0);
      }
    }
  }
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) codewords.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  // Level M block structure (ISO 18004 table 9), versions 1 to 10.
  const eccPerBlock = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26][version];
  const blocks = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5][version];
  const total = codewords.length;
  const dataTotal = total - eccPerBlock * blocks;
  const short = Math.floor(dataTotal / blocks);
  const longBlocks = dataTotal % blocks;
  const lengths = Array.from({ length: blocks }, (_, i) => short + (i >= blocks - longBlocks ? 1 : 0));
  const data: number[][] = lengths.map(() => []);
  let at = 0;
  for (let i = 0; i <= short; i++) for (let b = 0; b < blocks; b++) if (i < lengths[b]) data[b].push(codewords[at++]);
  const stream = data.flat().flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >>> (7 - i)) & 1));
  const take = (from: number, len: number) => stream.slice(from, from + len).reduce((a, b) => (a << 1) | b, 0);
  expect(take(0, 4)).toBe(0b0100); // byte mode
  const countBits = version < 10 ? 8 : 16;
  const length = take(4, countBits);
  const bytes = Uint8Array.from({ length }, (_, i) => take(4 + countBits + i * 8, 8));
  return { text: new TextDecoder().decode(bytes), mask, level };
}

describe("QR encoder", () => {
  it("matches the standard's known answers", () => {
    // The worked "HELLO WORLD" 1-M example: 16 data codewords, 10 error-correction codewords.
    const data = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
    expect(qrErrorCorrection(data, 10)).toEqual([196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
    // Level M data capacity in codewords, versions 1 to 10.
    expect(Array.from({ length: 10 }, (_, i) => qrDataCodewords(i + 1))).toEqual([16, 28, 44, 64, 86, 108, 124, 154, 182, 216]);
    // Byte-mode capacity at level M.
    expect(Array.from({ length: 10 }, (_, i) => qrCapacity(i + 1))).toEqual([14, 26, 42, 62, 84, 106, 122, 152, 180, 213]);
  });

  it("writes format bits that say level M and the mask it chose, in both copies", () => {
    for (const text of ["A", URL_EN, "x".repeat(120)]) {
      const qr = encodeQr(text);
      const read = readQr(qr);
      expect(read.level).toBe(0); // 00 is level M
      expect(read.mask).toBe(qr.mask);
      // Second copy: bits 0-7 right to left under the top-right finder, bits 8-14 down the bottom-left.
      const n = qr.size;
      let second = 0;
      for (let i = 0; i < 8; i++) if (qr.modules[8][n - 1 - i]) second |= 1 << i;
      for (let i = 8; i < 15; i++) if (qr.modules[n - 15 + i][8]) second |= 1 << i;
      expect(((second ^ 0x5412) >>> 10) & 7).toBe(qr.mask);
      expect(qr.modules[n - 8][8]).toBe(true); // the always-dark module
    }
    // Format string for level M with mask 0 is 101010000010010.
    const zero = 0b101010000010010;
    expect(((zero ^ 0x5412) >>> 10)).toBe(0);
  });

  it("round-trips links of every size it supports", () => {
    const texts = [
      "A",
      URL_EN,
      "https://pmrfp.com/fr/directory/entreprise-de-toiture-et-ferblanterie-du-grand-montreal-inc-2",
      "https://pmrfp.com/es/directory/" + "x".repeat(150),
      "Ünïcödé ✓ https://pmrfp.com/directory/a?b=c&d=e#f",
    ];
    for (let v = 1; v <= QR_MAX_VERSION; v++) texts.push("z".repeat(qrCapacity(v)));
    const versions = new Set<number>();
    for (const text of texts) {
      const qr = encodeQr(text);
      versions.add(qr.version);
      expect(qr.size).toBe(qr.version * 4 + 17);
      expect(qr.modules).toHaveLength(qr.size);
      expect(readQr(qr).text, `v${qr.version}`).toBe(text);
    }
    expect([...versions].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("draws the three finder patterns and the timing lines", () => {
    const qr = encodeQr(URL_EN);
    const n = qr.size;
    const finder = ["1111111", "1000001", "1011101", "1011101", "1011101", "1000001", "1111111"];
    for (const [ox, oy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      const got = Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (qr.modules[oy + y][ox + x] ? "1" : "0")).join(""));
      expect(got).toEqual(finder);
    }
    for (let i = 8; i < n - 8; i++) {
      expect(qr.modules[6][i]).toBe(i % 2 === 0);
      expect(qr.modules[i][6]).toBe(i % 2 === 0);
    }
  });

  it("is deterministic and picks the smallest version that fits", () => {
    expect(encodeQr(URL_EN)).toEqual(encodeQr(URL_EN));
    expect(encodeQr("x".repeat(14)).version).toBe(1);
    expect(encodeQr("x".repeat(15)).version).toBe(2);
    expect(encodeQr("x".repeat(213)).version).toBe(10);
    expect(() => encodeQr("x".repeat(214))).toThrow(RangeError);
  });

  it("renders an SVG with a white background and a quiet zone", () => {
    const qr = encodeQr(URL_EN);
    const dark = qr.modules.flat().filter(Boolean).length;
    const path = qrSvgPath(qr, 4);
    // Each run is one rectangle; widths add up to the dark module count.
    const widths = [...path.matchAll(/h(\d+)v1/g)].map((x) => Number(x[1]));
    expect(widths.reduce((a, b) => a + b, 0)).toBe(dark);
    expect(path.startsWith("M4,4h7")).toBe(true); // top-left finder starts after the quiet zone
    const svg = qrSvg(qr, 4);
    expect(svg).toContain(`viewBox="0 0 ${qr.size + 8} ${qr.size + 8}"`);
    expect(svg).toContain('fill="#fff"');
  });
});

describe("share kit copy", () => {
  it("has every string in English, French and Spanish", () => {
    const keys = Object.keys(dashClient.en.shareKit).sort();
    expect(keys.length).toBeGreaterThan(10);
    for (const lang of ["fr", "es"] as const) {
      expect(Object.keys(dashClient[lang].shareKit).sort()).toEqual(keys);
      expect(dashClient[lang].shareKit.title).not.toBe(dashClient.en.shareKit.title);
      expect(dashClient[lang].shareKit.qrAlt).toContain("{name}");
      expect(dashClient[lang].shareKit.reviewFor).toContain("{project}");
    }
  });
});
