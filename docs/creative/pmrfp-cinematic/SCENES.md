# PMRFP cinematic home: scene by scene

Built Dec 20, 2026 as a prototype at `/home-v2` (404 in production unless `PMRFP_HOME_V2=on`, out of the index). Source brief: the PMRFP-Cinematic-Handoff package (kept outside the repo; the reference reel is private reference only and is not in this repo).

## What the reference reel does, and what we took

| Reel | Technique | PMRFP version |
|---|---|---|
| 0 to 7 s: blueprint becomes a finished villa | One full-screen picture that changes as you scroll | One full-screen stage; five scenes cut into each other as you scroll |
| 8 to 10 s: giant "HOME" with footage inside the letters | Image-masked type | "CONNECTED" with a Toronto streetscape inside the letters, zooming out from inside the type |
| 11 to 13 s: layered project cards | Depth cards over a blurred picture | Real trade cards (open counts), a real PM job card, a real winner card laid over the footage |
| 13 to 17 s: lower content, loop | Normal page | The live board, then the last sign-up |

## Page order

1. **Hero** (full screen). Roofers on a flat roof at sunset, slow push in. H1 "An entire industry. Connected." Buttons: Find opportunities (jumps to the board), Post a project (RFP form; signed-out goes through sign-up and returns there). Open and closing-soon counts as links on the bottom edge.
2. **Role doors**: "What brings you to PMRFP?" Six doors, each to a page that exists.
3. **The story** (one sticky stage, about six screens of scrolling, "Skip to open tenders" always visible):

| # | Line | Picture | Laid over it |
|---|---|---|---|
| 1 Need | Every property has a need. | Clip: property manager with a tablet, glass corridor at dusk | Trade tags (Roofing, HVAC, Electrical, Landscaping), decorative |
| 2 Opportunity | Every need is an opportunity. | Photo: office lobby | A real job posted by a property manager (or "Post a project free" when none) |
| 3 Connections | The right people. The right projects. | Photo: site crew on a deck | Top four trades with their real open counts, each a link to the board |
| 4 Execution | From opportunity to execution. | Clip: roofer at dusk, skyline behind | none |
| 5 Reputation | Build your reputation. | Photo: glass office tower | The top contract winner's real page (name, value, awards) |
| 6 The word | CONNECTED / An entire industry, on one board. | Toronto streetscape inside the letters | none |

4. **The board**: search, province, closing in 7 days, trade chips, eight tenders, then the free-account wall.
5. **Last sign-up**: "Your next opportunity starts here." Join free, See the plans.

## How it moves

- CSS scroll timelines on a tall section with one sticky screen. No scroll listener, no animation library, nothing locks the wheel.
- No scroll-timeline support, or reduced motion on: the same scenes are plain stacked sections, no motion.
- Clips load only near the screen, play only on screen, never on data saver or reduced motion. The poster shows first.

## Assets (generated Dec 20, 2026 on Rishon's yes)

One invented building, made with Higgsfield (stills: Nano Banana 3 and Seedream 5.5; clips: Seedance 2.6), 112 credits. No real building, person or brand is shown. Stills in `public/images/home-v2/` (property, need, lobby, crew, tech, dusk, city); 5-second clips in `public/video/home-v2/` (property, need, tech), about 0.4 to 0.6 MB each, 720p. Scene pictures now: hero = property clip over its still; Need = tablet clip; Opportunity = lobby still; Connections = crew still; Execution = technician clip; Reputation = dusk still; the word = city aerial. The three clips are 720p and loop with a visible cut; the handoff's other shots (orbit, typography plate, city pullback as video) were not made.

## Where the brief and the product disagree

| Brief | What exists | What the prototype does |
|---|---|---|
| Live opportunities directly under the role doors, story after | Rishon's ask was a story that turns into the app | Story first, board as the payoff; hero button and the skip link jump to the board |
| Homeowners door | `/quote-check` is an unlinked test | No homeowner door |
| Real estate professionals door | Sign-up has the role, no dedicated journey | No door |
| "Find qualified contractors" for condo boards | No verification of contractors | "Check a quote", to `/for/condo-boards` |
| New analytics events (hero_cta_click, role_selected) | The live events table refuses new event names until a database change | None added; existing sign-up events still fire |
| Business profiles and portfolio section | Directory and portfolio exist | Not on this page yet |
| Dark mode, French and Spanish copy | Site has EN/FR/ES | English only so far |

## Not checked yet

Real data (local runs use sample rows, labelled), a signed-in visit, Safari and Firefox, a slow phone, page speed numbers, the sign-up return path end to end.
