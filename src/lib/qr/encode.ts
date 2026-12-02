/**
 * A small QR code generator: byte mode, error correction level M, versions
 * 1 to 10 (up to 213 bytes, plenty for a profile link). Pure, no
 * dependency, safe to run in the browser or on the server.
 *
 *   const qr = encodeQr("https://pmrfp.com/directory/northline");
 *   qr.modules[y][x] === true  // dark module
 */

export interface QrCode {
  version: number;
  /** Modules per side, without the quiet zone. */
  size: number;
  mask: number;
  /** modules[y][x]: true is dark. */
  modules: boolean[][];
}

export const QR_MAX_VERSION = 10;

// Level M, indexed by version (index 0 unused).
const ECC_PER_BLOCK = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ALIGNMENT: number[][] = [[], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

/** Data + error-correction bits a version holds, after the fixed patterns. */
function rawModules(version: number): number {
  let n = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const align = Math.floor(version / 7) + 2;
    n -= (25 * align - 10) * align - 55;
    if (version >= 7) n -= 36;
  }
  return n;
}

/** Data codewords (bytes) a version holds at level M. */
export function qrDataCodewords(version: number): number {
  return Math.floor(rawModules(version) / 8) - ECC_PER_BLOCK[version] * BLOCKS[version];
}

const countBits = (version: number) => (version < 10 ? 8 : 16);

/** Bytes of text a version can carry (mode and length header taken off). */
export function qrCapacity(version: number): number {
  return Math.floor((qrDataCodewords(version) * 8 - 4 - countBits(version)) / 8);
}

// ── Reed-Solomon over GF(256), polynomial 0x11D ──────────────────────

function gfMul(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result = new Array<number>(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      result[j] = gfMul(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMul(root, 2);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] ^= gfMul(coef, factor);
    });
  }
  return result;
}

/** Error-correction codewords for one block of data codewords. Exported for the tests. */
export function qrErrorCorrection(data: number[], length: number): number[] {
  return rsRemainder(data, rsDivisor(length));
}

// ── Encoding ─────────────────────────────────────────────────────────

function dataCodewords(bytes: Uint8Array, version: number): number[] {
  const capacityBits = qrDataCodewords(version) * 8;
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4); // byte mode
  push(bytes.length, countBits(version));
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, capacityBits - bits.length)); // terminator
  push(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) push(pad, 8);
  const out: number[] = [];
  for (let i = 0; i < bits.length; i += 8) out.push(bits.slice(i, i + 8).reduce((acc, bit) => (acc << 1) | bit, 0));
  return out;
}

/** Split into blocks, add error correction to each, and interleave. */
function withErrorCorrection(data: number[], version: number): number[] {
  const blocks = BLOCKS[version];
  const eccLen = ECC_PER_BLOCK[version];
  const total = Math.floor(rawModules(version) / 8);
  const shortBlocks = blocks - (total % blocks);
  const shortLen = Math.floor(total / blocks);
  const divisor = rsDivisor(eccLen);
  const parts: { data: number[]; ecc: number[] }[] = [];
  for (let i = 0, k = 0; i < blocks; i++) {
    const length = shortLen - eccLen + (i < shortBlocks ? 0 : 1);
    const chunk = data.slice(k, k + length);
    k += length;
    parts.push({ data: chunk, ecc: rsRemainder(chunk, divisor) });
  }
  const out: number[] = [];
  for (let i = 0; i <= shortLen - eccLen; i++) for (const p of parts) if (i < p.data.length) out.push(p.data[i]);
  for (let i = 0; i < eccLen; i++) for (const p of parts) out.push(p.ecc[i]);
  return out;
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** Whether mask `mask` flips the data module at (x, y). Exported for the tests' decoder. */
export function qrMaskBit(mask: number, x: number, y: number): boolean {
  return MASKS[mask](x, y);
}

interface Grid {
  size: number;
  modules: boolean[][];
  /** Fixed-pattern modules: never carry data and are never masked. */
  fixed: boolean[][];
}

function emptyGrid(version: number): Grid {
  const size = version * 4 + 17;
  const row = () => new Array<boolean>(size).fill(false);
  return { size, modules: Array.from({ length: size }, row), fixed: Array.from({ length: size }, row) };
}

function setFixed(g: Grid, x: number, y: number, dark: boolean) {
  g.modules[y][x] = dark;
  g.fixed[y][x] = true;
}

function drawFormat(g: Grid, mask: number) {
  const data = mask; // level M is 00, so the five format bits are just the mask
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const bit = (i: number) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) setFixed(g, 8, i, bit(i));
  setFixed(g, 8, 7, bit(6));
  setFixed(g, 8, 8, bit(7));
  setFixed(g, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) setFixed(g, 14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) setFixed(g, g.size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) setFixed(g, 8, g.size - 15 + i, bit(i));
  setFixed(g, 8, g.size - 8, true); // always dark
}

function drawFixedPatterns(g: Grid, version: number) {
  const { size } = g;
  for (let i = 0; i < size; i++) {
    setFixed(g, 6, i, i % 2 === 0);
    setFixed(g, i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFixed(g, x, y, dist !== 2 && dist !== 4);
      }
    }
  }
  const align = ALIGNMENT[version];
  const last = align.length - 1;
  for (let i = 0; i <= last; i++) {
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue; // finder corners
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) setFixed(g, align[i] + dx, align[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }
  drawFormat(g, 0); // reserves the format area; the real mask is written later
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFixed(g, a, b, dark);
      setFixed(g, b, a, dark);
    }
  }
}

/** Lay the codewords out in the zigzag, right to left, skipping fixed modules. */
function drawCodewords(g: Grid, codewords: number[]) {
  let i = 0;
  for (let right = g.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < g.size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? g.size - 1 - vert : vert;
        if (g.fixed[y][x] || i >= codewords.length * 8) continue;
        g.modules[y][x] = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
        i++;
      }
    }
  }
}

function applyMask(g: Grid, mask: number) {
  for (let y = 0; y < g.size; y++) {
    for (let x = 0; x < g.size; x++) {
      if (!g.fixed[y][x] && MASKS[mask](x, y)) g.modules[y][x] = !g.modules[y][x];
    }
  }
}

/** The standard's four penalty rules; the lowest score reads best. */
function penalty(g: Grid): number {
  const { size, modules } = g;
  let score = 0;
  const line = (cells: boolean[]) => {
    let run = 1;
    for (let i = 1; i <= cells.length; i++) {
      if (i < cells.length && cells[i] === cells[i - 1]) run++;
      else {
        if (run >= 5) score += run - 2;
        run = 1;
      }
    }
    // Finder-like 1:1:3:1:1 with four light modules on either side.
    const s = cells.map((c) => (c ? "1" : "0")).join("");
    for (const pattern of ["10111010000", "00001011101"]) {
      for (let at = s.indexOf(pattern); at !== -1; at = s.indexOf(pattern, at + 1)) score += 40;
    }
  };
  for (let y = 0; y < size; y++) line(modules[y]);
  for (let x = 0; x < size; x++) line(modules.map((row) => row[x]));
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) dark++;
      if (x + 1 < size && y + 1 < size && modules[y][x] === modules[y][x + 1] && modules[y][x] === modules[y + 1][x] && modules[y][x] === modules[y + 1][x + 1]) score += 3;
    }
  }
  score += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  return score;
}

/** Encode text as a QR code. Throws when it doesn't fit in version 10 (213 bytes). */
export function encodeQr(text: string): QrCode {
  const bytes = new TextEncoder().encode(text);
  let version = 1;
  while (version <= QR_MAX_VERSION && bytes.length > qrCapacity(version)) version++;
  if (version > QR_MAX_VERSION) throw new RangeError("Text is too long for a QR code here.");

  const codewords = withErrorCorrection(dataCodewords(bytes, version), version);
  const g = emptyGrid(version);
  drawFixedPatterns(g, version);
  drawCodewords(g, codewords);

  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    applyMask(g, mask);
    drawFormat(g, mask);
    const score = penalty(g);
    if (score < bestScore) {
      bestScore = score;
      best = mask;
    }
    applyMask(g, mask); // undo
  }
  applyMask(g, best);
  drawFormat(g, best);
  return { version, size: g.size, mask: best, modules: g.modules };
}

/** SVG path data for the dark modules, one unit per module, offset by the quiet zone. */
export function qrSvgPath(qr: QrCode, quiet = 4): string {
  const parts: string[] = [];
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (!qr.modules[y][x]) continue;
      let run = 1;
      while (x + run < qr.size && qr.modules[y][x + run]) run++;
      parts.push(`M${x + quiet},${y + quiet}h${run}v1h-${run}z`);
      x += run - 1;
    }
  }
  return parts.join("");
}

/** A complete, standalone SVG document (for download and print). */
export function qrSvg(qr: QrCode, quiet = 4): string {
  const side = qr.size + quiet * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${side} ${side}" width="${side * 8}" height="${side * 8}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="#fff"/><path d="${qrSvgPath(qr, quiet)}" fill="#000"/></svg>`;
}
