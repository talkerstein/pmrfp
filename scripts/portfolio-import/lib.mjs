// Pure helpers for the portfolio importer. No network, no disk: unit-tested in
// test/unit/portfolio-import.test.ts.

export const IMPORTER_UA = "PMRFP-PortfolioImporter/1.0 (+https://pmrfp.com/about)";

/** Parse robots.txt into the rule group that applies to us ("pmrfp-portfolioimporter", else "*"). */
export function parseRobots(text, agent = "pmrfp-portfolioimporter") {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  const sitemaps = [];
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, "").trim();
    const at = line.indexOf(":");
    if (at < 1) continue;
    const key = line.slice(0, at).trim().toLowerCase();
    const value = line.slice(at + 1).trim();
    if (key === "sitemap") { sitemaps.push(value); continue; }
    if (key === "user-agent") {
      if (!lastWasAgent || !current) { current = { agents: [], allow: [], disallow: [], crawlDelay: null }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "disallow" && value) current.disallow.push(value);
    else if (key === "allow" && value) current.allow.push(value);
    else if (key === "crawl-delay" && Number.isFinite(Number(value))) current.crawlDelay = Number(value);
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && agent.includes(a))) ?? groups.find((g) => g.agents.includes("*"));
  return { allow: mine?.allow ?? [], disallow: mine?.disallow ?? [], crawlDelay: mine?.crawlDelay ?? null, sitemaps };
}

function ruleMatches(rule, path) {
  const anchored = rule.endsWith("$");
  const body = anchored ? rule.slice(0, -1) : rule;
  const pattern = body.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

/** Longest matching rule wins; a tie goes to Allow (Google's documented behaviour). */
export function robotsAllows(rules, pathWithQuery) {
  let best = { length: -1, allow: true };
  for (const rule of rules.disallow) if (ruleMatches(rule, pathWithQuery) && rule.length > best.length) best = { length: rule.length, allow: false };
  for (const rule of rules.allow) if (ruleMatches(rule, pathWithQuery) && rule.length >= best.length) best = { length: rule.length, allow: true };
  return best.allow;
}

/** Largest candidate of a srcset attribute. */
export function largestFromSrcset(srcset) {
  let best = null;
  for (const part of String(srcset ?? "").split(/,\s+(?=\S)/)) {
    const [url, size] = part.trim().split(/\s+/);
    if (!url) continue;
    const weight = size?.endsWith("w") ? parseFloat(size) : size?.endsWith("x") ? parseFloat(size) * 1000 : 1;
    if (!best || weight > best.weight) best = { url, weight };
  }
  return best?.url ?? null;
}

/**
 * The likely full-size original behind a resized image URL. Returns the same
 * URL when no known pattern applies. Callers must still fetch it and fall back
 * to the URL they found.
 */
export function originalImageUrl(input) {
  let url;
  try { url = new URL(input); } catch { return input; }
  // WordPress: photo-1024x683.jpg, photo-scaled.jpg
  url.pathname = url.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp|avif)$)/i, "");
  // Webflow: photo-p-800.jpg -> photo.jpg
  if (/website-files\.com$/i.test(url.hostname)) url.pathname = url.pathname.replace(/-p-\d{3,4}(?=\.(?:jpe?g|png|webp|avif)$)/i, "");
  // Wix: /media/<id>.jpg/v1/fill/w_400,h_300,.../name.jpg -> /media/<id>.jpg
  const wix = url.pathname.match(/^(\/media\/[^/]+\.(?:jpe?g|png|webp|avif))\/v1\//i);
  if (wix && /wixstatic\.com$/i.test(url.hostname)) { url.pathname = wix[1]; url.search = ""; }
  // Squarespace: ?format=500w -> ?format=2500w
  if (/squarespace(-cdn)?\.com$/i.test(url.hostname) && url.searchParams.has("format")) url.searchParams.set("format", "2500w");
  // Shopify: _400x.jpg / _400x300.jpg
  if (/cdn\.shopify\.com$/i.test(url.hostname)) url.pathname = url.pathname.replace(/_\d+x\d*(?=\.(?:jpe?g|png|webp)$)/i, "");
  // Next.js image optimizer: /_next/image?url=<encoded>&w=..
  if (url.pathname === "/_next/image" && url.searchParams.get("url")) {
    try { return new URL(url.searchParams.get("url"), url.origin).toString(); } catch { /* keep */ }
  }
  return url.toString();
}

const SKIP_NAME = /(?:^|[\/_.-])(?:logo|icon|favicon|sprite|avatar|placeholder|spinner|loader|badge|payment|visa|mastercard|google|facebook|instagram|yelp|homestars|bbb|star|arrow|pattern|bg-pattern)(?:[\/_.@-]|\d|$)/i;

/** Cheap name-based hint that an image is site furniture, not work. Vision review makes the real call. */
export function looksLikeFurniture(url) {
  let path;
  try { path = new URL(url).pathname; } catch { path = String(url); }
  return /\.(?:svg|gif|ico)$/i.test(path) || SKIP_NAME.test(path);
}

/** Hamming distance between two 16-hex-digit perceptual hashes. */
export function hashDistance(a, b) {
  let diff = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (diff) { count += Number(diff & 1n); diff >>= 1n; }
  return count;
}

/**
 * Group near-duplicate images (resized, recompressed, lightly cropped copies).
 * Each group keeps its largest member first. Images: { id, hash, pixels }.
 */
export function clusterDuplicates(images, threshold = 6) {
  const sorted = [...images].sort((a, b) => b.pixels - a.pixels || a.id.localeCompare(b.id));
  const groups = [];
  for (const image of sorted) {
    const group = groups.find((g) => hashDistance(g[0].hash, image.hash) <= threshold);
    if (group) group.push(image); else groups.push([image]);
  }
  return groups;
}

export function slugify(text) {
  return String(text ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/g, "");
}

/** Same registrable site (www and apex are one site). */
export function sameSite(a, b) {
  const host = (u) => new URL(u).hostname.replace(/^www\./, "").toLowerCase();
  try { return host(a) === host(b); } catch { return false; }
}

const PAGE_SKIP = /\.(?:pdf|zip|docx?|xlsx?|mp4|mov|mp3|jpe?g|png|webp|avif|gif|svg|ico|css|js|json|xml|woff2?)(?:$|\?)/i;
const PATH_SKIP = /\/(?:wp-admin|wp-login|cart|checkout|my-account|account|login|feed|tag|author|cdn-cgi)(?:\/|$)|[?&](?:add-to-cart|replytocom|share)=/i;

/** Canonical crawl key for an HTML page URL on the site, or null when it is not a page we crawl. */
export function pageKey(href, base, site) {
  let url;
  try { url = new URL(href, base); } catch { return null; }
  if (!/^https?:$/.test(url.protocol) || !sameSite(url.toString(), site)) return null;
  url.hash = "";
  for (const key of [...url.searchParams.keys()]) if (/^(?:utm_|fbclid|gclid|ref$)/i.test(key)) url.searchParams.delete(key);
  if (PAGE_SKIP.test(url.pathname) || PATH_SKIP.test(url.pathname + url.search)) return null;
  return url.toString();
}

export const HELD_PREFIX = "Held back, not published. ";

/**
 * Take photos out of a curation without losing the record of why. Returns a
 * new curation: the photos leave their entries, an entry left with no photos
 * is dropped, a lost cover moves to the entry's first photo, and each held
 * photo is listed in `flagged` with the reason.
 */
export function holdBack(curation, ids, reason) {
  const want = new Set(ids);
  const held = new Set();
  const droppedEntries = [];
  const projects = [];
  for (const project of curation.projects) {
    const images = project.images.filter((image) => {
      if (!want.has(image.id)) return true;
      held.add(image.id);
      return false;
    });
    if (!images.length) { droppedEntries.push(project.title); continue; }
    projects.push({ ...project, images, cover: images.some((image) => image.id === project.cover) ? project.cover : images[0].id });
  }
  const flagged = (curation.flagged ?? []).map((flag) =>
    held.has(flag.id) && !flag.concern.startsWith(HELD_PREFIX) ? { ...flag, concern: `${HELD_PREFIX}${reason} ${flag.concern}` } : flag,
  );
  for (const id of held) if (!flagged.some((flag) => flag.id === id)) flagged.push({ id, concern: `${HELD_PREFIX}${reason}` });
  return { curation: { ...curation, projects, flagged }, held: [...held], droppedEntries, unknown: ids.filter((id) => !held.has(id)) };
}

/** Validate a curation file against an inventory. Returns a list of plain-language problems (empty = fine). */
export function curationProblems(curation, inventoryImageIds) {
  const problems = [];
  const known = new Set(inventoryImageIds);
  const slugs = new Set();
  const used = new Map();
  if (!curation || !Array.isArray(curation.projects)) return ["curation.projects must be a list"];
  for (const [index, project] of curation.projects.entries()) {
    const where = `project ${index + 1} (${project?.title ?? "untitled"})`;
    if (!project?.title || project.title.length > 90) problems.push(`${where}: needs a title of at most 90 characters`);
    if (!["project", "showcase"].includes(project?.kind)) problems.push(`${where}: kind must be "project" or "showcase"`);
    if (!project?.description || project.description.length < 60) problems.push(`${where}: needs a description of at least 60 characters`);
    if (!project?.trade) problems.push(`${where}: needs a trade`);
    if (!project?.service) problems.push(`${where}: needs a service`);
    if (!["residential", "commercial", "both", "unknown"].includes(project?.sector)) problems.push(`${where}: sector must be residential, commercial, both or unknown`);
    const slug = project?.slug || slugify(project?.title);
    if (!slug) problems.push(`${where}: cannot build a slug`);
    if (slugs.has(slug)) problems.push(`${where}: slug "${slug}" is used twice`);
    slugs.add(slug);
    const images = Array.isArray(project?.images) ? project.images : [];
    if (!images.length) problems.push(`${where}: needs at least one image`);
    if (images.length && !images.some((image) => image.id === project.cover)) problems.push(`${where}: cover must be one of its images`);
    for (const image of images) {
      if (!known.has(image.id)) problems.push(`${where}: image ${image.id} is not in the inventory`);
      if (!image.alt || image.alt.length < 8) problems.push(`${where}: image ${image.id} needs alt text`);
      if (image.role && !["before", "after", "progress", "detail"].includes(image.role)) problems.push(`${where}: image ${image.id} has an unknown role`);
      if (used.has(image.id)) problems.push(`${where}: image ${image.id} is already in "${used.get(image.id)}"`);
      used.set(image.id, project.title);
    }
  }
  return problems;
}

/**
 * Finds a photo shown on a phone or tablet screen inside a picture of that
 * device: from the centre, walk out in each direction until a run of nearly
 * all-dark rows or columns (the bezel, or letterbox bars on the screen). Takes
 * a raw buffer (1 channel greyscale or 3 channel RGB); with RGB a saturated
 * orange phone case also counts as frame. Returns { left, top, width, height }
 * in its pixels, or null when the four edges are not all found or the box is
 * implausible.
 */
export function findScreenCrop(data, width, height, { channels = 1, dark = 45, share = 0.85, run = 2 } = {}) {
  const frame = (x, y) => {
    const i = (y * width + x) * channels;
    if (channels === 1) return data[i] < dark;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (0.299 * r + 0.587 * g + 0.114 * b < dark) return true;
    return r > 110 && r - b > 70 && r - g > 35; // orange or red-orange case, lit or in shadow
  };
  const rowDark = (y, x0, x1) => { let d = 0; for (let x = x0; x < x1; x++) if (frame(x, y)) d++; return d / Math.max(1, x1 - x0); };
  const colDark = (x, y0, y1) => { let d = 0; for (let y = y0; y < y1; y++) if (frame(x, y)) d++; return d / Math.max(1, y1 - y0); };
  const walk = (from, to, step, test) => {
    let streak = 0;
    for (let i = from; step > 0 ? i < to : i > to; i += step) {
      if (test(i)) { if (++streak >= run) return i - step * (run - 1); } else streak = 0;
    }
    return null;
  };
  const cx0 = Math.floor(width * 0.3), cx1 = Math.ceil(width * 0.7);
  const midY = Math.floor(height / 2);
  // An edge that runs off the picture (the camera cut the device off) counts as the picture's border.
  const topEdge = walk(midY, -1, -1, (y) => rowDark(y, cx0, cx1) >= share);
  const bottomEdge = walk(midY, height, 1, (y) => rowDark(y, cx0, cx1) >= share);
  const top = topEdge === null ? 0 : topEdge + 1, bottom = bottomEdge === null ? height - 1 : bottomEdge - 1;
  if (bottom - top < height * 0.2) return null;
  const cy0 = top + Math.floor((bottom - top) * 0.3), cy1 = top + Math.ceil((bottom - top) * 0.7);
  const midX = Math.floor(width / 2);
  const leftEdge = walk(midX, -1, -1, (x) => colDark(x, cy0, cy1) >= share);
  const rightEdge = walk(midX, width, 1, (x) => colDark(x, cy0, cy1) >= share);
  const left = leftEdge === null ? 0 : leftEdge + 1, right = rightEdge === null ? width - 1 : rightEdge - 1;
  const found = [topEdge, bottomEdge, leftEdge, rightEdge].filter((e) => e !== null).length;
  const w = right - left + 1, h = bottom - top + 1;
  const area = (w * h) / (width * height);
  // A screen needs a frame on at least two sides, and the crop must take away something real.
  if (found < 2 || w < width * 0.25 || h < height * 0.15 || area < 0.12 || area > 0.93) return null;
  // Trim a sliver so no bezel, case edge or rounded corner shows.
  const ix = Math.round(w * 0.03), iy = Math.round(h * 0.02);
  return { left: left + ix, top: top + iy, width: w - 2 * ix, height: h - 2 * iy };
}

/** RFC 4180 CSV: quoted cells may hold commas, doubled quotes and line breaks. Blank lines are dropped. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((c) => c !== "")) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c !== "")) rows.push(row);
  return rows;
}

/**
 * Words that must never reach a public page built from job records: the
 * source system's name, a job number, or a job link. Technician names are
 * passed in, since they differ per business.
 */
export function jobRecordLeaks(text, people = []) {
  const found = [];
  const s = String(text ?? "");
  if (/servicetitan/i.test(s)) found.push("source system name");
  if (/\bjob\s*(?:#|no\.?|number)?\s*\d{6,}\b|\b\d{8}\b/i.test(s)) found.push("job number");
  for (const person of people) if (person && new RegExp(`\\b${person.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(s)) found.push(`name: ${person}`);
  return found;
}
