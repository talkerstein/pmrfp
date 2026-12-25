#!/usr/bin/env node
// Alternative step 1 of the portfolio importer: read a ServiceTitan job-photo
// export (a folder of photos plus photo-index.csv) instead of crawling a website.
//
//   node scripts/portfolio-import/servicetitan.mjs --slug waterworks-plumbing --dir "<export folder>" [--min-photos 3]
//
// Adds the photos to .portfolio-work/<slug>/inventory.json (creating it if the
// business was never crawled), copies originals into raw/, and writes one
// contact sheet per job (st-NNN.jpg) plus jobs.json for the curator. Job numbers,
// ServiceTitan links and technician names stay in the work folder (never
// committed) and never reach a public page: images get a neutral originalUrl.
// Videos are skipped. Safe to run again: images are keyed by content.
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { parseCsv } from "./lib.mjs";

const argv = process.argv.slice(2);
const value = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : fallback; };
const slug = value("slug");
const dir = value("dir");
const minPhotos = Number(value("min-photos", "3"));
if (!slug || !dir) { console.error('Usage: servicetitan.mjs --slug <directory-slug> --dir "<export folder>" [--min-photos 3]'); process.exit(2); }

const text = (await readFile(path.join(dir, "photo-index.csv"), "utf8")).replace(/^﻿/, "");
const [header, ...body] = parseCsv(text);
const col = (name) => { const at = header.indexOf(name); if (at < 0) throw new Error(`photo-index.csv has no "${name}" column`); return at; };
const C = { file: col("File"), job: col("Job #"), service: col("SEO Service Category"), city: col("Area / City"), fsa: col("Postal FSA"), done: col("Completed Date"), by: header.indexOf("Taken By") };

const jobs = new Map();
// Technician names, kept only in the work folder so the curate step can refuse any text that names them.
const people = new Set();
for (const r of body) {
  if (C.by >= 0 && r[C.by]) for (const part of r[C.by].split(/\s+/)) if (part.length > 2) people.add(part);
  const file = r[C.file];
  if (!/\.(jpe?g|png|webp|heic)$/i.test(file)) continue; // videos skipped
  const key = r[C.job];
  const job = jobs.get(key) ?? { job: key, service: r[C.service], city: r[C.city], fsa: r[C.fsa].toUpperCase(), completed: r[C.done], files: [] };
  job.files.push(file);
  jobs.set(key, job);
}
const picked = [...jobs.values()].filter((j) => j.files.length >= minPhotos).sort((a, b) => a.completed.localeCompare(b.completed) || a.job.localeCompare(b.job));

const workDir = path.resolve(value("out", ".portfolio-work"), slug);
const rawDir = path.join(workDir, "raw");
await mkdir(rawDir, { recursive: true });
const invFile = path.join(workDir, "inventory.json");
const inventory = existsSync(invFile)
  ? JSON.parse(await readFile(invFile, "utf8"))
  : { slug, site: null, crawledAt: new Date().toISOString(), counts: { pages: 0, imagesFound: 0, imagesDownloaded: 0, imagesUnique: 0, skipped: 0 }, facts: {}, pages: [], images: [], skipped: [], sheets: [] };
const known = new Map(inventory.images.map((image) => [image.id, image]));
let nextN = Math.max(0, ...inventory.images.map((image) => image.n ?? 0)) + 1;
let added = 0;

const tile = 360, cols = 4;
const out = [];
for (const [index, job] of picked.entries()) {
  const n = index + 1;
  const images = [];
  for (const [k, rel] of job.files.entries()) {
    const buffer = await readFile(path.join(dir, rel));
    const sha = createHash("sha256").update(buffer).digest("hex");
    const id = sha.slice(0, 12);
    let meta;
    try { meta = await sharp(buffer).rotate().toBuffer({ resolveWithObject: true }).then((x) => x.info); } catch { console.warn(`unreadable: ${rel}`); continue; }
    const file = `${id}.jpg`;
    if (!known.has(id)) {
      await copyFile(path.join(dir, rel), path.join(rawDir, file));
      const record = {
        id, file, sha256: sha, originalUrl: "job-records", foundAs: [], width: meta.width, height: meta.height,
        bytes: buffer.length, format: "jpeg", sourcePages: [], permission: "unreviewed", origin: "job-records", n: nextN++,
      };
      inventory.images.push(record);
      known.set(id, record);
      added++;
    }
    images.push({ k: k + 1, id, file });
  }
  const composites = [];
  for (const [i, image] of images.entries()) {
    const thumb = await sharp(path.join(rawDir, image.file)).rotate().resize(tile, tile, { fit: "contain", background: "#1b1b1b" }).jpeg({ quality: 78 }).toBuffer();
    const left = (i % cols) * tile, top = Math.floor(i / cols) * tile;
    composites.push({ input: thumb, left, top });
    composites.push({ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="34"><rect width="64" height="34" fill="#000" fill-opacity="0.8"/><text x="8" y="25" font-family="Arial" font-size="22" font-weight="700" fill="#fff">#${image.k}</text></svg>`), left, top });
  }
  const sheet = `st-${String(n).padStart(3, "0")}.jpg`;
  await sharp({ create: { width: cols * tile, height: Math.ceil(images.length / cols) * tile, channels: 3, background: "#1b1b1b" } })
    .composite(composites).jpeg({ quality: 80 }).toFile(path.join(workDir, sheet));
  out.push({ n, sheet, service: job.service, city: job.city, fsa: job.fsa, completed: job.completed, job: job.job, images });
}

inventory.counts.imagesUnique = inventory.images.length;
inventory.counts.imagesFound = (inventory.counts.imagesFound ?? 0) + added;
inventory.jobRecords = { importedFrom: path.basename(dir), readAt: new Date().toISOString(), jobs: out.length, people: [...people].sort() };
await writeFile(invFile, JSON.stringify(inventory, null, 1));
await writeFile(path.join(workDir, "jobs.json"), JSON.stringify(out, null, 1));
console.log(`${out.length} jobs with ${minPhotos}+ photos, ${added} new images. Sheets st-001..st-${String(out.length).padStart(3, "0")}.jpg and jobs.json in ${workDir}`);
