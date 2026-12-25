# Curating a crawled website into portfolio entries

Step 2 of the portfolio importer. Step 1 (`crawl.mjs`) wrote
`.portfolio-work/<slug>/inventory.json`, the originals in `raw/`, and contact
sheets `sheet-NN.jpg` (each tile is labelled `#n`, which is the image's `n` in
the inventory). Your job is to look at every photo and write
`.portfolio-work/<slug>/curation.json`. A person or an agent can do this.

## Rules that are not negotiable

1. **Only the crawler touches the business's website.** It reads robots.txt first and obeys it. Do not fetch the site any other way. If the crawl found few photos because the site is built with JavaScript, run it again with `--render`.
2. **Never invent.** No city, date, client name, price, size, brand, challenge or result unless the source page says it about that job, or it is plainly visible in the photo. When unsure, leave it out (`city: null`).
3. **A "project" is a specific job the site presents as one job** (a gallery page, a named case study, a before and after pair). Photos with no such evidence become a **"showcase"**: an example of a service, described as that and nothing more.
4. **Do not merge unrelated jobs** because they look alike. Do not split one job into several entries.
5. **Look at the actual pixels** (Read the contact sheets, then open `raw/<file>` for anything you will use or are unsure about).

## Reject (list each in `rejected` with a short reason)

- Stock photography, and anything that looks AI-generated or like an editorial render rather than a photograph of real work.
- Manufacturer or catalogue product shots shown as if they were completed work.
- Logos, icons, badges, award or review graphics, maps, decorative textures, text banners.
- Duplicates the crawler missed, and thumbnails when a larger copy exists.
- Team headshots and posed staff portraits (unless they show the crew working on site).
- Photos showing a customer's face, a readable licence plate, a house number with a street name, a readable document, or anything else that identifies a private customer. If only a crop would fix it, reject it.
- Blurry, dark or tiny images that would make the company look worse.

## Keep, in this order of preference

Finished installations and renovations, before and after pairs, work in
progress, close-ups of workmanship, commercial and multi-unit jobs, equipment
installs, branded vehicles and crews on site.

## Writing

- Title: what it is, in plain words, at most 70 characters ("Front yard interlock walkway", "200 A panel upgrade").
- Description: 2 to 4 short sentences. Say what was done and what can be seen. No sales adjectives (stunning, premium, seamless, transform), no "we", no claims the source does not make.
- `workPerformed`, `materials`: only items the source states or the photo shows beyond doubt. Empty lists are fine.
- `alt`: one factual sentence per image describing the picture.
- `role`: `before`, `after`, `progress`, `detail` or null. Use before/after only when the site pairs them.
- `tags`: 3 to 8 lower-case search words.
- `sector`: residential, commercial, both, or unknown. `propertyType`: for example "detached house", "condo tower", "retail unit", or null.
- `cover`: the id of the entry's strongest image.
- `sourcePages`: the page URLs the evidence came from.

## Limits

At most 40 images per business and 1 to 8 per entry. Aim for 8 to 20 entries
when the material supports it. Fewer good entries beat many thin ones.

## Also fill in

- `permission.basis`: why PMRFP may republish (who said so, when). Leave `confirmedBy` empty unless the business confirmed in writing.
- `flagged`: a list of `{ id, concern }` for photos you used but a person should double-check.
- `profileSuggestions`: facts found on the site that the PMRFP listing lacks, each as `{ value, sourcePage }`: phone, email, hours, serviceAreas, services, social, certifications, yearFounded. These are suggestions for review, never applied automatically.

Then run `node scripts/portfolio-import/validate.mjs --slug <slug>` until it reports 0 problems.
