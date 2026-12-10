#!/usr/bin/env node
// Step 1 of the portfolio importer: crawl one business website and write an
// inventory of its facts and photographs. Read-only towards PMRFP: it writes
// only to the work folder (default .portfolio-work/<slug>/, git-ignored).
//
//   node scripts/portfolio-import/crawl.mjs --site https://example.ca --slug example-co
//     [--max-pages 120] [--delay 1200] [--render] [--out .portfolio-work]
//
// robots.txt is read first and obeyed for every page and image on the site's
// own host. If it cannot be read, or disallows us, the crawl stops.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { JSDOM, VirtualConsole } from "jsdom";
import sharp from "sharp";
import {
  IMPORTER_UA, parseRobots, robotsAllows, largestFromSrcset, originalImageUrl, looksLikeFurniture,
  clusterDuplicates, pageKey, sameSite,
} from "./lib.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((out, item, index, all) => {
  if (item.startsWith("--")) out.push([item.slice(2), all[index + 1]?.startsWith("--") || all[index + 1] === undefined ? true : all[index + 1]]);
  return out;
}, []));
if (!args.site || !args.slug) { console.error("Usage: crawl.mjs --site <url> --slug <directory-slug>"); process.exit(2); }
const site = new URL(args.site).origin + "/";
const maxPages = Number(args["max-pages"] ?? 120);
const workDir = path.resolve(String(args.out ?? ".portfolio-work"), String(args.slug));
const rawDir = path.join(workDir, "raw");
await mkdir(rawDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastRequest = 0;
let delay = Number(args.delay ?? 1200);
async function politeFetch(url, init = {}) {
  const wait = lastRequest + delay - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequest = Date.now();
  return fetch(url, { ...init, headers: { "user-agent": IMPORTER_UA, accept: init.accept ?? "*/*" }, redirect: "follow", signal: AbortSignal.timeout(30000) });
}

// ---- robots.txt first, on its own -------------------------------------------------
const robotsCache = new Map();
async function robotsFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = null;
  try {
    const response = await politeFetch(new URL("/robots.txt", origin));
    if (response.ok) rules = parseRobots(await response.text());
    // RFC 9309 2.3.1.3: a 4xx answer means the host publishes no rules (file
    // storage CDNs answer 403 for a missing robots.txt). 5xx and network
    // errors mean "unreachable", which we treat as closed.
    else if (response.status >= 400 && response.status < 500) rules = parseRobots("");
  } catch { /* unreachable: treated as closed */ }
  robotsCache.set(origin, rules);
  return rules;
}
const robots = await robotsFor(new URL(site).origin);
if (!robots) { console.error(`STOP: could not read ${site}robots.txt, so nothing was crawled.`); process.exit(3); }
if (!robotsAllows(robots, "/")) { console.error(`STOP: ${site}robots.txt disallows crawling.`); process.exit(3); }
if (robots.crawlDelay) delay = Math.max(delay, robots.crawlDelay * 1000);
async function allowed(url) {
  const target = new URL(url);
  const rules = await robotsFor(target.origin);
  return Boolean(rules) && robotsAllows(rules, target.pathname + target.search);
}

// ---- optional browser rendering for JavaScript-built sites ------------------------
let browser = null;
async function renderedHtml(url) {
  if (!browser) browser = await (await import("@playwright/test")).chromium.launch();
  const page = await browser.newPage({ userAgent: IMPORTER_UA, viewport: { width: 1440, height: 900 } });
  try {
    await page.goto(url, { waitUntil: "networkidle", timeout: 45000 }).catch(() => {});
    for (let y = 0; y < 12; y++) { await page.mouse.wheel(0, 1200); await page.waitForTimeout(250); }
    return await page.content();
  } finally { await page.close(); }
}

// ---- crawl ------------------------------------------------------------------------
const queue = [];
const seen = new Set();
const enqueue = (href, base = site) => { const key = pageKey(href, base, site); if (key && !seen.has(key)) { seen.add(key); queue.push(key); } };
enqueue(site);
const sitemapQueue = [...robots.sitemaps, new URL("/sitemap.xml", site).toString(), new URL("/sitemap_index.xml", site).toString()];
const sitemapSeen = new Set();
while (sitemapQueue.length && sitemapSeen.size < 25) {
  const url = sitemapQueue.shift();
  if (sitemapSeen.has(url) || !sameSite(url, site) || !(await allowed(url))) continue;
  sitemapSeen.add(url);
  try {
    const response = await politeFetch(url);
    if (!response.ok) continue;
    const xml = await response.text();
    for (const [, loc] of xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/g)) {
      if (/\.xml(?:\.gz)?(?:$|\?)/i.test(loc)) sitemapQueue.push(loc.trim()); else enqueue(loc.trim());
    }
  } catch { /* a missing sitemap is normal */ }
}

const pages = [];
const found = new Map(); // image URL -> record
const facts = { phones: new Set(), emails: new Set(), social: new Set(), jsonLd: [], addresses: new Set(), hours: new Set() };
const text = (node) => (node?.textContent ?? "").replace(/\s+/g, " ").trim();
const virtualConsole = new VirtualConsole();

function nearestHeading(element) {
  // A card usually holds its own heading after the picture: look inside the card first.
  const card = element.closest?.('figure,li,article,[class*="card"],[class*="item"]');
  const inside = card && card.querySelectorAll("img").length <= 2 ? card.querySelector("h1,h2,h3,h4,h5") : null;
  if (inside && text(inside)) return text(inside).slice(0, 160);
  for (let node = element; node; node = node.parentElement) {
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      const heading = /^H[1-4]$/.test(sibling.tagName) ? sibling : sibling.querySelector?.("h1,h2,h3,h4");
      if (heading && text(heading)) return text(heading).slice(0, 160);
    }
  }
  return null;
}
function surrounding(element) {
  const block = element.closest("figure,li,article,section,div");
  return text(block).slice(0, 400) || null;
}
function addImage(rawUrl, page, element, how) {
  if (!rawUrl || rawUrl.startsWith("data:")) return;
  let url;
  try { url = new URL(rawUrl, page.url).toString(); } catch { return; }
  if (!/^https?:/.test(url)) return;
  const original = originalImageUrl(url);
  const record = found.get(original) ?? { url: original, foundAs: new Set(), pages: [] };
  record.foundAs.add(url);
  record.pages.push({
    page: page.url, pageTitle: page.title, how,
    alt: element?.getAttribute?.("alt")?.trim() || null,
    caption: text(element?.closest?.("figure")?.querySelector("figcaption")) || element?.getAttribute?.("title")?.trim() || null,
    heading: element ? nearestHeading(element) : null,
    surrounding: element ? surrounding(element) : null,
    inHeaderOrFooter: Boolean(element?.closest?.("header,footer,nav")),
  });
  found.set(original, record);
}

while (queue.length && pages.length < maxPages) {
  const url = queue.shift();
  if (!(await allowed(url))) { console.log(`robots: skip ${url}`); continue; }
  let html;
  try {
    if (args.render) html = await renderedHtml(url);
    else {
      const response = await politeFetch(url, { accept: "text/html" });
      if (!response.ok || !/html/i.test(response.headers.get("content-type") ?? "")) continue;
      html = await response.text();
    }
  } catch (error) { console.log(`fetch failed ${url}: ${error.message}`); continue; }
  const dom = new JSDOM(html, { url, virtualConsole });
  const doc = dom.window.document;
  const page = {
    url, title: text(doc.querySelector("title")), h1: text(doc.querySelector("h1")),
    description: doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ?? null,
    headings: [...doc.querySelectorAll("h2,h3")].map(text).filter(Boolean).slice(0, 40),
    text: text(doc.querySelector("main") ?? doc.body).slice(0, 6000),
  };
  pages.push(page);
  console.log(`[${pages.length}/${maxPages}] ${url}`);

  for (const anchor of doc.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href");
    if (/^tel:/i.test(href)) facts.phones.add(href.replace(/^tel:/i, "").trim());
    else if (/^mailto:/i.test(href)) facts.emails.add(href.replace(/^mailto:/i, "").split("?")[0].trim().toLowerCase());
    else if (/(?:facebook|instagram|linkedin|youtube|tiktok|houzz|homestars)\.com|twitter\.com|x\.com\//i.test(href)) facts.social.add(href.split("?")[0]);
    else if (/\.(?:jpe?g|png|webp|avif)(?:$|\?)/i.test(href)) addImage(href, page, anchor.querySelector("img") ?? anchor, "lightbox-link");
    else enqueue(href, url);
  }
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { facts.jsonLd.push({ page: url, data: JSON.parse(script.textContent) }); } catch { /* malformed markup */ }
  }
  for (const img of doc.querySelectorAll("img")) {
    const candidates = [
      largestFromSrcset(img.getAttribute("data-srcset")), largestFromSrcset(img.getAttribute("srcset")),
      img.getAttribute("data-full"), img.getAttribute("data-large_image"), img.getAttribute("data-orig-file"),
      img.getAttribute("data-lazy-src"), img.getAttribute("data-src"), img.getAttribute("data-original"), img.getAttribute("src"),
    ].filter(Boolean);
    if (candidates[0]) addImage(candidates[0], page, img, "img");
  }
  for (const source of doc.querySelectorAll("picture source[srcset]")) addImage(largestFromSrcset(source.getAttribute("srcset")), page, source.parentElement?.querySelector("img") ?? source, "picture");
  for (const element of doc.querySelectorAll('[style*="background"],[data-bg],[data-background],[data-background-image],[data-image-src]')) {
    const style = element.getAttribute("style") ?? "";
    for (const [, bg] of style.matchAll(/url\((?:&quot;|["'])?([^"')]+?)(?:&quot;|["'])?\)/g)) addImage(bg, page, element, "background");
    for (const attribute of ["data-bg", "data-background", "data-background-image", "data-image-src"]) {
      const value = element.getAttribute(attribute);
      if (value) addImage(value.replace(/^url\(["']?|["']?\)$/g, ""), page, element, "background");
    }
  }
  const og = doc.querySelector('meta[property="og:image"]')?.getAttribute("content");
  if (og) addImage(og, page, null, "og-image");
  dom.window.close();
}
if (browser) await browser.close();

// ---- download, measure, hash ------------------------------------------------------
async function dHash(buffer) {
  const pixels = await sharp(buffer).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = 0n;
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) bits = (bits << 1n) | (pixels[row * 9 + col] > pixels[row * 9 + col + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}
const minSide = Number(args["min-side"] ?? 500);
const images = [];
const skipped = [];
for (const record of found.values()) {
  const base = { url: record.url, foundAs: [...record.foundAs], pages: record.pages };
  if (looksLikeFurniture(record.url)) { skipped.push({ ...base, reason: "icon, logo or vector by name" }); continue; }
  if (record.pages.every((p) => p.inHeaderOrFooter)) { skipped.push({ ...base, reason: "only in header, footer or navigation" }); continue; }
  let buffer = null;
  let usedUrl = null;
  let blockedByRobots = 0;
  for (const candidate of [record.url, ...record.foundAs]) {
    if (!(await allowed(candidate))) { blockedByRobots++; continue; }
    try {
      const response = await politeFetch(candidate, { accept: "image/*" });
      if (response.ok && /^image\//.test(response.headers.get("content-type") ?? "")) { buffer = Buffer.from(await response.arrayBuffer()); usedUrl = candidate; break; }
    } catch { /* try the next candidate */ }
  }
  if (!buffer) { skipped.push({ ...base, reason: blockedByRobots ? "the host's robots.txt disallows it or could not be reached" : "download failed" }); continue; }
  let meta;
  try { meta = await sharp(buffer).metadata(); } catch { skipped.push({ ...base, reason: "not a readable image" }); continue; }
  if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < minSide * 0.6 || Math.max(meta.width, meta.height) < minSide) {
    skipped.push({ ...base, reason: `too small (${meta.width}x${meta.height})` }); continue;
  }
  const sha = createHash("sha256").update(buffer).digest("hex");
  const id = sha.slice(0, 12);
  const file = `${id}.${meta.format === "jpeg" ? "jpg" : meta.format}`;
  await writeFile(path.join(rawDir, file), buffer);
  images.push({
    id, file, sha256: sha, originalUrl: usedUrl, foundAs: base.foundAs, width: meta.width, height: meta.height,
    bytes: buffer.length, format: meta.format, hash: await dHash(buffer), hasExif: Boolean(meta.exif),
    sourcePages: record.pages, permission: "unreviewed",
  });
  console.log(`image ${images.length}: ${meta.width}x${meta.height} ${usedUrl}`);
}

// exact copies collapse by content; near copies by perceptual hash
const byId = new Map();
for (const image of images) {
  const first = byId.get(image.id);
  if (first) { first.sourcePages.push(...image.sourcePages); first.foundAs.push(...image.foundAs); } else byId.set(image.id, image);
}
const unique = [...byId.values()];
const groups = clusterDuplicates(unique.map((image) => ({ id: image.id, hash: image.hash, pixels: image.width * image.height })));
const kept = [];
for (const group of groups) {
  const keeper = byId.get(group[0].id);
  keeper.duplicates = group.slice(1).map((member) => member.id);
  for (const member of group.slice(1)) keeper.sourcePages.push(...byId.get(member.id).sourcePages);
  kept.push(keeper);
}
kept.sort((a, b) => (a.sourcePages[0]?.page ?? "").localeCompare(b.sourcePages[0]?.page ?? "") || a.id.localeCompare(b.id));
kept.forEach((image, index) => { image.n = index + 1; });

// ---- contact sheets for the vision review -----------------------------------------
const tile = 400, cols = 4, rowsPerSheet = 3, perSheet = cols * rowsPerSheet;
const sheets = [];
for (let start = 0; start < kept.length; start += perSheet) {
  const batch = kept.slice(start, start + perSheet);
  const composites = [];
  for (const [index, image] of batch.entries()) {
    const thumb = await sharp(path.join(rawDir, image.file)).rotate().resize(tile, tile, { fit: "contain", background: "#1b1b1b" }).jpeg({ quality: 80 }).toBuffer();
    const left = (index % cols) * tile, top = Math.floor(index / cols) * tile;
    composites.push({ input: thumb, left, top });
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="34"><rect width="150" height="34" fill="#000" fill-opacity="0.8"/><text x="8" y="24" font-family="Arial" font-size="20" font-weight="700" fill="#fff">#${image.n} ${image.width}w</text></svg>`);
    composites.push({ input: label, left, top });
  }
  const name = `sheet-${String(sheets.length + 1).padStart(2, "0")}.jpg`;
  await sharp({ create: { width: cols * tile, height: Math.ceil(batch.length / cols) * tile, channels: 3, background: "#1b1b1b" } })
    .composite(composites).jpeg({ quality: 82 }).toFile(path.join(workDir, name));
  sheets.push({ file: name, images: batch.map((image) => image.n) });
}

const inventory = {
  slug: String(args.slug), site, crawledAt: new Date().toISOString(), userAgent: IMPORTER_UA,
  robots: { crawlDelaySeconds: robots.crawlDelay, disallow: robots.disallow, sitemaps: [...sitemapSeen] },
  rendered: Boolean(args.render),
  counts: { pages: pages.length, imagesFound: found.size, imagesDownloaded: images.length, imagesUnique: kept.length, skipped: skipped.length },
  facts: { phones: [...facts.phones], emails: [...facts.emails], social: [...facts.social].sort(), jsonLd: facts.jsonLd.slice(0, 20) },
  pages, images: kept, skipped, sheets,
};
await writeFile(path.join(workDir, "inventory.json"), JSON.stringify(inventory, null, 1));
if (!existsSync(path.join(workDir, "curation.json"))) {
  await writeFile(path.join(workDir, "curation.template.json"), JSON.stringify({
    slug: String(args.slug), site, reviewedBy: "", permission: { basis: "", confirmedBy: "", confirmedOn: "" },
    profileSuggestions: {}, rejected: [{ id: "", reason: "" }],
    projects: [{ title: "", slug: "", kind: "project | showcase", trade: "", service: "", sector: "residential | commercial | both | unknown",
      propertyType: null, city: null, description: "", workPerformed: [], materials: [], tags: [], cover: "",
      images: [{ id: "", alt: "", role: null }], sourcePages: [] }],
  }, null, 1));
}
console.log(`\nDone: ${pages.length} pages, ${found.size} image URLs, ${kept.length} unique photos kept, ${skipped.length} skipped.\nInventory: ${path.join(workDir, "inventory.json")}\nContact sheets: ${sheets.length} in ${workDir}`);
