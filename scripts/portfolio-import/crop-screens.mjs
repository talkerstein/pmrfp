#!/usr/bin/env node
// Some job-record photos are pictures of a phone or tablet screen showing the
// real photo, with the device's black bezel and the counter around it. This
// finds the picture inside the bezel and stores it as a crop on the curated
// image (build.mjs applies it). Writes crop-check-NN.jpg sheets (before | after)
// so a person can confirm every crop. Only images in job-record projects.
//
//   node scripts/portfolio-import/crop-screens.mjs --slug waterworks-plumbing [--clear]
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { findScreenCrop } from "./lib.mjs";

const argv = process.argv.slice(2);
const at = argv.indexOf("--slug");
const slug = at >= 0 ? argv[at + 1] : null;
if (!slug) { console.error("Usage: crop-screens.mjs --slug <slug> [--clear]"); process.exit(2); }
const workDir = path.resolve(".portfolio-work", slug);
const inventory = JSON.parse(await readFile(path.join(workDir, "inventory.json"), "utf8"));
const byId = new Map(inventory.images.map((i) => [i.id, i]));
const curFile = path.join(workDir, "curation.json");
const curation = JSON.parse(await readFile(curFile, "utf8"));

const checks = [];
let cropped = 0, seen = 0;
for (const project of curation.projects.filter((p) => p.origin === "job-records")) {
  for (const image of project.images) {
    seen++;
    delete image.crop;
    // image.noCrop: a person looked at the crop and said the full photo is right.
    if (argv.includes("--clear") || image.noCrop) continue;
    const file = path.join(workDir, "raw", byId.get(image.id).file);
    const { data, info } = await sharp(file).rotate().resize({ width: 400, withoutEnlargement: true }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const box = findScreenCrop(data, info.width, info.height, { channels: info.channels });
    if (!box) continue;
    const full = await sharp(file).rotate().toBuffer({ resolveWithObject: true }).then((r) => r.info);
    const s = full.width / info.width;
    image.crop = {
      left: Math.round(box.left * s), top: Math.round(box.top * s),
      width: Math.min(full.width - Math.round(box.left * s), Math.round(box.width * s)),
      height: Math.min(full.height - Math.round(box.top * s), Math.round(box.height * s)),
    };
    cropped++;
    checks.push({ file, crop: image.crop, id: image.id.slice(0, 5) });
  }
}
await writeFile(curFile, JSON.stringify(curation, null, 1));

const tile = 200, pairsPerRow = 4, perSheet = 16;
for (let s = 0; s < checks.length; s += perSheet) {
  const batch = checks.slice(s, s + perSheet);
  const composites = [];
  for (const [i, c] of batch.entries()) {
    const before = await sharp(c.file).rotate().resize(tile, tile, { fit: "contain", background: "#222" }).jpeg().toBuffer();
    const after = await sharp(c.file).rotate().extract(c.crop).resize(tile, tile, { fit: "contain", background: "#222" }).jpeg().toBuffer();
    const left = (i % pairsPerRow) * tile * 2, top = Math.floor(i / pairsPerRow) * tile;
    composites.push({ input: before, left, top }, { input: after, left: left + tile, top });
    composites.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="70" height="24"><rect width="70" height="24" fill="#000"/><text x="4" y="18" font-family="Arial" font-size="16" fill="#ff0">${c.id}</text></svg>`), left, top });
  }
  await sharp({ create: { width: tile * 2 * pairsPerRow, height: Math.ceil(batch.length / pairsPerRow) * tile, channels: 3, background: "#222" } })
    .composite(composites).jpeg({ quality: 78 }).toFile(path.join(workDir, `crop-check-${String(s / perSheet + 1).padStart(2, "0")}.jpg`));
}
console.log(`${cropped} of ${seen} job-record photos cropped to the screen picture; ${Math.ceil(checks.length / perSheet)} crop-check sheets written.`);
