#!/usr/bin/env node
// Turns the per-job photo reviews of a ServiceTitan export into curation.json
// projects (step 2 for job-record imports). Each review file is
// { jobs: [{ n, keep, title, description, sector, propertyType, workPerformed,
// materials, tags, cover_k, images: [{ k, alt, role }], flags: [{ k, concern }] }] }
// where n and k refer to jobs.json and its contact sheets. Re-running replaces
// the job-record projects already in curation.json and keeps every other project.
//
//   node scripts/portfolio-import/servicetitan-curate.mjs --slug waterworks-plumbing review-1.json review-2.json ...
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { jobRecordLeaks, slugify } from "./lib.mjs";

const argv = process.argv.slice(2);
const at = argv.indexOf("--slug");
const slug = at >= 0 ? argv[at + 1] : null;
const files = argv.filter((a, i) => a !== "--slug" && i !== at + 1);
if (!slug || !files.length) { console.error("Usage: servicetitan-curate.mjs --slug <slug> <review.json> [...]"); process.exit(2); }

const workDir = path.resolve(".portfolio-work", slug);
const jobs = new Map(JSON.parse(await readFile(path.join(workDir, "jobs.json"), "utf8")).map((j) => [j.n, j]));
const curFile = path.join(workDir, "curation.json");
const curation = existsSync(curFile) ? JSON.parse(await readFile(curFile, "utf8")) : { slug, projects: [], rejected: [], flagged: [] };
const jobImageIds = new Set([...jobs.values()].flatMap((j) => j.images.map((i) => i.id)));
curation.projects = (curation.projects ?? []).filter((p) => p.origin !== "job-records");
curation.flagged = (curation.flagged ?? []).filter((f) => !jobImageIds.has(f.id));

const inventory = JSON.parse(await readFile(path.join(workDir, "inventory.json"), "utf8"));
const people = inventory.jobRecords?.people ?? [];
const used = new Set(curation.projects.map((p) => p.slug || slugify(p.title)));
let kept = 0, photos = 0, dropped = 0;
const reviews = [];
for (const file of files) reviews.push(...JSON.parse(await readFile(file, "utf8")).jobs);
reviews.sort((a, b) => a.n - b.n);
for (const review of reviews) {
  if (!review.keep) { dropped++; continue; }
  const job = jobs.get(review.n);
  if (!job) throw new Error(`review names job ${review.n}, which is not in jobs.json`);
  const byK = new Map(job.images.map((i) => [i.k, i.id]));
  const images = (review.images ?? []).slice(0, 6).map((i) => {
    const id = byK.get(i.k);
    if (!id) throw new Error(`job ${review.n}: no image #${i.k}`);
    return { id, alt: i.alt, role: i.role ?? null };
  });
  if (images.length < 2) { dropped++; continue; }
  // "why" is the reviewer's private note; everything else may reach a page.
  const published = { ...review, why: undefined };
  const leaks = jobRecordLeaks(JSON.stringify(published), people);
  if (leaks.length) throw new Error(`job ${review.n}: review text would publish ${leaks.join(", ")}`);
  let s = slugify(review.title);
  if (used.has(s)) s = slugify(`${review.title} ${job.completed.slice(0, 7)}`);
  for (let i = 2; used.has(s); i++) s = slugify(`${review.title} ${i}`);
  used.add(s);
  const cover = byK.get(review.cover_k);
  curation.projects.push({
    slug: s, kind: "project", origin: "job-records", completed: job.completed.slice(0, 7),
    title: review.title, description: review.description, trade: "Plumbing", tradeSlug: "plumbing",
    service: job.service, sector: review.sector ?? "unknown", propertyType: review.propertyType ?? null,
    city: `${job.city} (${job.fsa})`, workPerformed: review.workPerformed ?? [], materials: review.materials ?? [],
    tags: review.tags ?? [], cover: images.some((i) => i.id === cover) ? cover : images[0].id, images, sourcePages: [],
  });
  for (const f of review.flags ?? []) {
    const id = byK.get(f.k);
    if (id && images.some((i) => i.id === id)) curation.flagged.push({ id, concern: f.concern });
  }
  kept++; photos += images.length;
}
const today = new Date().toISOString().slice(0, 10);
const site = String(curation.reviewedBy ?? "").split("; job records:")[0];
curation.reviewedBy = `${site}${site ? "; " : ""}job records: Claude (vision review), ${today}`;
const JOB_BASIS = "Job photos from the company's own job records were provided to PMRFP by the company's marketing agency; PMRFP's owner directed their use.";
curation.permission = curation.permission ?? { basis: "", confirmedBy: "", confirmedOn: "" };
if (!curation.permission.basis.includes(JOB_BASIS)) curation.permission.basis = `${curation.permission.basis} ${JOB_BASIS}`.trim();
await writeFile(curFile, JSON.stringify(curation, null, 1));
console.log(`${kept} job-record projects with ${photos} photos added to curation.json; ${dropped} jobs left out.`);
