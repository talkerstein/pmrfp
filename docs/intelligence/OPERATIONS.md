# Operations: permit history

## Commands (all read-only against the City; `--write` only writes under `docs/intelligence/`)

```
node scripts/intelligence/run.mjs lookup "5 Stratheden Rd"          # summary of one report
node scripts/intelligence/run.mjs lookup "5 Stratheden Rd" --json   # the full report object
node scripts/intelligence/run.mjs check --write                     # source health -> SOURCE_PROOFS/<date>-toronto-health.json
node scripts/intelligence/run.mjs bench --n=40 --seed=11 --variant=human --label=<name> --write
node scripts/intelligence/run.mjs complexes --n=20 --seed=3 --label=<name> --write   # range address points (cycle 3)
npx vitest run test/unit/property-intel test/unit/open-data.test.ts
```

The CLI bundles `src/lib/property-intel/cli.ts` with rolldown into `node_modules/.cache/property-intel-cli.mjs` (same pattern as `scripts/run-open-data.mjs`).

Benchmark hygiene:
- **Latency is valid only on a first run.** A re-run with the same seed sends the same URLs, which the City's CDN serves from cache (about 25 ms). Use a new seed to measure latency.
- **Keep the sleeps.** The bench pauses between lookups so one process stays under the 240 calls/min ceiling. Over it, lookups return "busy" and are counted as errors.
- **Run one benchmark at a time.** Running two at once doubles the load on the City.

## What `check` tells you, and what to do

| Signal | Meaning | Action |
|---|---|---|
| `ok: false` on a source | API down, renamed or moved | Lookups already say "did not answer". Check the dataset page; update `toronto/sources.ts` if the resource id changed |
| `schema.missing` not empty | A field we read was dropped or renamed | Fix `PERMIT_READ_FIELDS` etc. before trusting reports. The CKAN `fields=` call will fail loudly if a requested field is gone |
| `unseen_statuses` not empty | The City added a status | Add it to `lifecycle.ts` MAP with a test. Until then it shows as "Other" and counts as open |
| `package_last_refreshed` older than 3 days | City pipeline stalled | Note it on the page if it lasts; reports are still the City's latest |
| rows drop by more than 20% | Truncate/reload window or a data problem | Re-check in an hour before acting |

Run `check` weekly, and before any change to the lookup.

## Failure behaviour (by design)

- **A source fails** (HTTP error, HTML body, `success:false`, timeout): the report lists it under "What this does not cover", the rest still renders, and the answer is **not cached**.
- **The address service fails:** the page says it cannot check the address right now. It never shows "no permits".
- **More than 1,500 rows from one call:** marked truncated and said on the page. Only the biggest towers come close: 100 King St W has 349 cleared.
- **The per-process City ceiling is hit** (240 calls/min): "busy, try again in a minute".

## Limits and cache

- 6 h in-memory cache, complete answers only, 500 entries.
- Per visitor: 12 lookups per 10 min signed out, 120 signed in.
- Per lookup: 16 City calls at most; typically 6 calls taking about 1 s. One more call (a capped street scan for complexes) runs only when the address is not in the City's list, in parallel with the permit calls.

## Deploy notes (when Rishon approves)

- No env vars, no DB change, no D1 change. The page is a normal server route under `src/app/[lang]/(v3)`.
- The web process on the VPS must reach `ckan0.cf.opendata.inter.prod-toronto.ca` over HTTPS at request time. Until now only the importers called it; whether the VPS firewall allows it from the web process is **unverified** (ask Dev, or run one lookup on staging first).
- It adds no Supabase traffic. `docs/EGRESS-CONTROL.md` (database bandwidth) is unaffected.
- Add `/permit-history` to `src/app/sitemap.ts` only after launch is approved.
