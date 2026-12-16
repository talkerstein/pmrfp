// Builds the holiday campaign's section icons as PNGs (email apps don't show
// SVG): a mint circle with the indigo Lucide icon, 2x for sharp screens.
// Run from the repo root: node scripts/email-icons/build-holiday-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const OUT = "public/email/holiday-2026";
const SIZE = 112; // shown at 56px
const MINT = "#91F2CF";
const INDIGO = "#282B59";

const ICONS = {
  profile: "user-round-check",
  photos: "camera",
  badge: "award",
  refer: "user-plus",
  collaborators: "handshake",
  post: "file-plus-corner",
};

function attrs(o) {
  return Object.entries(o).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ");
}

mkdirSync(OUT, { recursive: true });
for (const [name, lucide] of Object.entries(ICONS)) {
  const { __iconNode } = await import(`lucide-react/dist/esm/icons/${lucide}.mjs`);
  const inner = __iconNode.map(([tag, a]) => `<${tag} ${attrs(a)}/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 56 56">
  <circle cx="28" cy="28" r="28" fill="${MINT}"/>
  <g transform="translate(14 14) scale(1.1667)" fill="none" stroke="${INDIGO}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</g>
</svg>`;
  const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(`${OUT}/${name}.png`, png);
  console.log(`${OUT}/${name}.png ${png.length} bytes`);
}
