# PMRFP cinematic home: scene by scene

Built Dec 20, 2026 as a prototype at `/home-v2` (404 in production unless `PMRFP_HOME_V2=on`, out of the index). Source brief: the PMRFP-Cinematic-Handoff package (kept outside the repo; the reference reel is private reference only and is not in this repo).

## Tenth pass: the commercial additions (Dec 21, 2026, from Rishon: "stop redesigning and finish the website commercially"). Hero, story and marketplace unchanged.

**Order under the story:** board, businesses, finished work, major projects, suppliers, advertise, trades, Trade Pro, last sign-up, footer.

- **Trade Pro** (`components/home-v2/trade-pro.tsx`). Four benefits, the price, the morning email, Free or Trade Pro, and a card that says posting is free. Price from `lib/billing/prices` through `lib/home-v2/pro.ts`; every tick from `lib/pricing/plan-matrix.ts`. Nothing is typed on the page.
- **Who sees it.** Signed out: full offer, the button starts sign-up with the plan kept. Trade without Pro: straight to checkout. On a trial: "Keep Trade Pro". Already on Trade Pro: no offer, only "Open your matches" and "Manage your plan". Property managers and public buyers: only "Posting work is free". Suppliers, agents, job seekers: nothing, because checkout refuses them.
- **The email** is the real alert email's words and colours with up to three real open tenders (same picker as /pricing, `lib/tenders/email-preview.ts`). Titles are text, not links. No real tender, no email.
- **Early projects** is a Canada promise. In the U.S. that benefit is "Know who just won".
- **Advertise** (`Advertise` in `market.tsx`). The offer beside the sponsor card that is running, at the price /advertise charges.
- **Footer** (`components/footer/global-footer.tsx`). One footer for this page and every page that used the v3 one, in three languages. All old links kept. Links live in `lib/site-footer-links.ts`; a test fails if one has no page.
- **Bar link** "Trade Pro" to /pricing. Hidden for members who have it, and hidden where it would push the bar onto a second line. Shows only while `PMRFP_HOME_V2` is on.
- **Weekly email** wording follows `WEEKLY_DIGEST_ENABLED`: a list to join until it is being sent.

Left out on purpose: Contractor Passport (a members-only preview, not a finished feature).

## Ninth pass: pre-launch refinement (Dec 21, 2026, from Rishon's pasted brief, "#3 dont take it too literally"). Overrides anything below that disagrees.

Same look, same cityscape, same order. Launch status and test results are in LAUNCH-READINESS.md.

**First screen**
- "Somewhere, a building needs what you do." Copy sits at the left edge of the picture, not in a centred column. The search is 892 px wide at 1440 (was 680, so 31% wider), with 17 px mode buttons and 18 px fields.
- "Get your business found" and "Post a project free", one label for each across the page.
- A bar along the bottom goes straight to open tenders, businesses, suppliers and major projects. It shows a count only from 25 up.
- The header's own search stays hidden until the hero's has scrolled away (CSS only).
- The dark wash is lighter in the middle, and text over pictures passes AA at four sizes.

**Story: one leak from start to finish**
1. Need: the stain, then a second, smaller note in the same room ("Draft around the windows").
2. RFP: the same words land in an example RFP that fills in line by line and ends "Ready to post". Labelled "Example RFP".
3. Bids: "Your RFP is open". Contractors and trades (three real photos from the directory), then suppliers when the yard comes into view.
4. Work: two roofers lay the membrane, then we are back in the first room and the repaired ceiling wipes across the stain.
5. Reputation: real finished jobs from businesses in the directory, and "Get your business found".
6. CONNECTED is unchanged.

The leak and its repair are illustration. Nothing says PMRFP ran that job.

**Marketplace, now on the same dark ground as the story**
- Businesses: up to three with a photo of their own work, then six compact rows. "Verified" only when the record says so.
- Finished work: one large, four small, real jobs only.
- Major projects: a full-width band with the value in large type (Canada only, like the page it opens).
- Suppliers: the yard, the trades they sell to, then up to four listings.
- Browse by trade: eight photo tiles.
- A section with nothing real to show is left out, or offers categories to browse.

**Role picker.** A photo per role and benefits taken from what the sign-up page already promises.

**New pictures.** repaired.webp is an edit of leak.webp (Higgsfield, about 1 credit), lined up so the wipe is exact. membrane.webp is a crop of the existing hero-roofing picture. tech.mp4, types.mp4 and types.webp were removed because nothing uses them.

## Eighth pass: slides 2 and 3 refocused (Dec 20-21, 2026, from Rishon: "slide #2 and 3 kinda become weak not as focused as slide 1")

- One thread: a leak in one unit (slide 2), then that leak as one RFP, pinned to the roof above it (slide 3).
- Slide 2: the leak still, mirrored and cropped from the original so the stain sits on the clear side. One pin, one card, one button (Find work like this, to roofing tenders). The room clip was removed: its moving camera would drift off the pin.
- Slide 3: the roofline draws itself, one pin, one card that fills in line by line with what the real RFP form asks for (description, site visit, insurance, closing date). One button (Post an RFP free). The six glowing labels, the full-building wireframe and the three white cards are gone.
- Each picture settles before its card arrives and holds still while it is read. Slide 3 no longer dissolves into the roof crew halfway through.
- Every story headline now ends in mint, like the hero. The dark wash stops at 56% of the width; on phones the copy sits on solid ground with the picture above.
- Seams checked: scroll zero failures on desktop and phone, 75 links, hero search, reduced motion.

## Seventh pass: hero V4, from picture to marketplace (Dec 20, 2026, 11:55 PM, from Rishon's pasted brief). Overrides the sixth pass where they differ.

**First screen answers four questions without scrolling**
1. What is PMRFP: "Where property managers, contractors and suppliers find each other."
2. What can I find: the search with four modes (Find work, Find businesses, Find suppliers, Find projects).
3. How it helps my business: one line under the search that changes with the mode (contractors, property managers and boards, suppliers, builders). Each claim is something the site does today, taken from the role entries below the story.
4. What next: search, or the join button beside that line.

**Search.** A plain GET to pages that already exist, with the filters they already read: /rfps, /directory and /suppliers take q, category and region; /major-projects takes q. Empty fields are left out of the address. No account needed. Works without script on the first mode.

**Sign-up keeps intent.** The join button follows the mode: trade + /rfps, property manager + the new-RFP form, supplier, general contractor + /gc-hub. Signed in, it goes straight to the place.

**Picture.** Same cityscape, cropped to cut most of the sky and bring the buildings closer. The six tiles are gone; a small "Jump to" row (open tenders, businesses, finished work, suppliers) skips the story.

**Cards.** Three compact cards with a picture, a label, a line and an action, pinned beside their property and clamped so they never leave the screen or cover the search. They name the trade with the most open tenders right now, so the three read as one story: tenders in that trade, the businesses that do it, the suppliers behind them. They link to the filtered tenders page, the filtered directory and the supplier directory. This keeps Rishon's Dec 20 call (categories and general pages, never one bid or one business) while using real data; the brief's "genuine recent opportunities" are in the board below, not in the hero.

**Checked.** Search routing for all four modes on desktop and phone; results open without an account; sign-up links carry role and destination; cards inside the screen and clear of the search; scroll check zero failures; 77 links good; reduced motion still; every control takes keyboard focus.

**Found and fixed.** The hero layer only let links take clicks, so the first build's search could not be used with a mouse. Caught by the routing test.

**Not built (said so, not faked).** Personalised hero by visitor type (needs a decision on what we remember about visitors). Urgency from recent postings in the hero (conflicts with the Dec 20 call above). Live counts on the cards.

## Sixth pass: hero redesign (Dec 20, 2026, 4:45 PM, from Rishon's pasted brief). This overrides anything below about the hero.

**Asset check.** The old pictures could not carry it: one condo by day, or a dusk city with no construction site and no supply yard. One new still was generated (Higgsfield, 2 options, about 1.5 credits): a golden-hour district with a mid-rise, an office block, a retail plaza, houses, an active site with a crane, a supply yard, warehouses and the skyline. File: public/images/home-v2/hero.webp (1920 wide, 328 KB).

**What the first screen is now**
- Left: small label, "An entire industry. Connected.", the two-line value statement, "Explore opportunities" (jumps to the board) and "Create your free profile" (sign-up; hidden when signed in).
- Right: the district, kept clear. The dark wash covers only the left 46% and a strip behind the tiles.
- Bottom: "What are you looking for?" with six tiles: Find work (/rfps), Find contractors (/directory), Post a project (post flow or PM sign-up), Find suppliers (/suppliers), Get discovered (trade sign-up), Explore projects (/major-projects).
- No counters in the hero.

**Opening, about five seconds, plays once on load (time based, not scroll)**
0 s picture settles; 0.7 s properties light up; 2.1 s "Property managers post: RFPs and tenders"; 2.8 s "Contractors bid: Trades and builders"; 3.5 s "Suppliers deliver: Building materials"; 4.1 s the three are joined by lines. After that only small marks travelling along the lines and a slow ring on each pin keep moving. Cards are general and link to /rfps, /directory, /suppliers (never one tender or business).

**Into the story.** Scrolling pushes in on the mid-rise and dissolves into the room with the ceiling stain; everything after that is unchanged.

**Checked.** Scroll check zero failures on desktop and phone (run after the opening finishes); 75 links good; reduced motion shows a still hero with no scene; first frame has headline, value line and both buttons before anything animates.

**Known gaps.** With reduced motion or no scroll-timeline support the pins and cards are not drawn (picture, copy and tiles only). On tablets (900 to 1199 wide) the supplier pin sits partly behind the tiles. Phones hide the second sentence of the value statement.

**If we want it to move like film (not done, needs a yes):** one 5 s clip from this exact still, slow push-in with traffic, the crane turning and the streetcar passing, 1080p, looped forward and back; about 35 credits at 720p (49 left). Until then the motion is drawn, not filmed.

## Fifth pass (Dec 20, 2026, 2:45 PM, on Rishon's "Generate footage"). This overrides anything below that disagrees.

Four clips and four stills generated on Higgsfield (about 143 credits, about 49 left) and cut into the story, so the scale now widens instead of staying on one building:

| p | Shot | Headline |
|---|---|---|
| 0 | The building by day (still), then a push toward one window | An entire industry. Connected. |
| 0.5 to 1.5 | Inside one unit: a water stain on the ceiling, camera backing away (clip) | Behind every property is an opportunity. |
| 1.5 to 2.5 | Back outside: wireframe, lit systems, then three trade cards | Turn requirements into opportunities. |
| 2.5 to 3.5 | Roof crew (still), then the supply yard with a truck loading (clip) | Connect with the people who make it happen. |
| 3.5 to 4.5 | Technician (clip), then homes, a plaza, an office and warehouses from the air (clip) | From first bid to finished project. |
| 4.5 to 5.5 | The building at dusk (still), then the same building as one lit block in a whole district (clip) | Finished work builds a name. |
| 5.5 to 7 | CONNECTED with the city inside the letters, then through a letter to the city | One industry. Endless opportunities. |

- Clips are 720p, played forward then backward so the loop has no jump. Each loads only when its part of the scroll is near (a marker per clip), so first view fetches three pictures and one clip.
- Files: public/video/home-v2 (interior, yard, types, city, tech) and public/images/home-v2 (same names, used as the stills).
- Scroll check re-run: zero failures on desktop and phone. Frame rate while scrolling measured at 44 fps desktop and 60 fps phone on a machine with no graphics card.
- Not generated (credits): the building-systems cutaway, a second trade, separate clips per property type. The wireframe still stands in for the cutaway.
- Still cut by dissolve with a zoom, not true match cuts: roof crew to yard, yard to technician, technician to property types.

## Fourth pass (Dec 20, 2026, 1:49 PM brief): report. This overrides anything below that disagrees.

### Completed
- **Role picker.** "What brings you to PMRFP?" is now eight tabs (contractors, suppliers, property managers, condo boards, real estate, builders, homeowners, job seekers). Picking one changes the headline, pitch, benefits, places to look, the sign-up button and where sign-up lands. Each button carries the role and return path into the existing sign-up. Sign-up itself was not changed.
- **Marketplace shelves under the board,** real records only, each left out when it has nothing real: businesses you can hire (goal: trades list themselves), finished work from the repo-backed portfolio photos (goal: profile completion), suppliers and distributors (goal: supplier listings and sponsored placements), browse by trade (goal: weekly email sign-ups).
- **CONNECTED.** The mask outside the letters was solid black; it is now a dark tint, so the building stays visible behind the type. Zoom-through kept.
- The third-pass layering fixes are untouched and the same automated check still passes with zero failures.

### Tested
- 75 distinct links on the page: all return a page (0 failed). All eight sign-up links keep their return path in the sign-up page.
- 141 scroll positions forward, backward, 60 jumps, refresh, resize, desktop and phone: zero overlapping headlines, ghost buttons, off-screen cards or sideways scroll.
- Reduced motion: stacked sections, no video. Keyboard: tabs move with arrow keys.

### Remaining defects and limits
- **The story is still one building.** The brief asks for the scale to widen (one need, building systems, trades, suppliers, property types, city, marketplace). The current pictures cannot show that, and the brief says not to fake it with CSS, so it was not attempted. See the asset list.
- "Finished work" does not show locally (sample businesses have no real photos). It needs a look on real data.
- Local sample business profiles redirect to their trade page; real profiles open normally on live.
- Not run: real data, signed in, Safari and Firefox (they get the stacked version), a real phone, page speed numbers.
- Role tabs render the first role without JavaScript; the others need it.

### Assets to generate (exact list)
All 16:9, 1080p, 24 fps, 5 to 8 seconds, golden hour to dusk to match what exists, the same brick-and-glass building as the reference where it appears, no readable signage, no logos, no faces in close-up. Each clip should start or end on a frame that lines up with its neighbour (match cut by roofline or window grid).
1. **One requirement.** Inside a unit: water stain on a ceiling by a window. Camera pulls back out through the glass to the facade. Ends on the existing hero framing.
2. **Building systems.** The same building as a clean cutaway: risers, boiler room, roof plant, lit one by one. Starts on the hero framing.
3. **Trades.** Have it (roof crew, technician). Optional: a second trade at street level (glazier or mason on a swing stage).
4. **Suppliers and materials.** Supply yard at the same hour: pallets, a truck being loaded, camera rising. Ends looking toward the skyline.
5. **Property types.** Three short aerials with matching rooflines: a residential street, a retail plaza or office block, an industrial warehouse.
6. **The city.** Continues the dusk shot: pulls back and up until the building is one lit block among a whole district. This is also the footage for inside the letters.

Cost guide on Higgsfield at today's rates: about 35 credits per 5-second 720p clip. Clips 1, 2, 4, 5 (three), 6 are seven clips, about 245 credits; 192 are left. The four that matter most (1, 4, one of 5, 6) are about 140.

### Conversion tracking
Already recorded by the site, no change needed: `signup_viewed`, `signup_started`, `signup_step` (role), `signup_completed`, `onboarding_completed`, `rfp_posted`, `respond_to_job`, `upgrade_clicked`, `checkout_started`, `checkout_completed`.
Not recorded, and each needs Dev's SQL because the live table refuses new names: which role tab was picked, which home button was pressed, how far down the story a visitor got, and a "came from this home page" mark on the sign-up.

## Third pass (Dec 20, 2026, 1:13 PM brief): one thing on screen at a time, and general, not specific. This overrides anything below that disagrees.

**Owner's call:** the story no longer shows one tender, one business or one award. Cards are categories and kinds of members, and they lead to general pages (a trade on the board, the directory, suppliers, contract winners).

**Why headlines overlapped before:** each beat's window overlapped the next by a tenth of a step, so two headlines and two sets of buttons crossfaded. There is no GSAP here; it is one CSS scroll timeline.

**The fix, in layers on one clock (`--p`, 0 to 7):**
1. Camera plates.
2. Wireframe and lit systems, each system on its own window, gone before the cards land.
3. Cards, each hidden until its own window opens, then it flies in.
4. Headline and buttons: hero 0 to 0.5, beat n from n - 0.5 to n + 0.5, the word 5.5 to 7. Windows never overlap; each fades fully out inside its own window.
5. Site header (search, sign in, Join free), outside the stage, always there.

Anything off screen is `visibility: hidden` (no clicks, no focus, not read out). Links take clicks only once they are close to fully drawn. No script runs, so nothing initialises twice or needs cleanup, and any scroll position always gives the same frame.

**Copy:** Behind every property is an opportunity. / Turn requirements into opportunities. / Connect with the people who make it happen. / From first bid to finished project. / Finished work builds a name. / One industry. Endless opportunities. / Your next project. Your next client. Your next opportunity.

**Sign-up section:** each door now says what that member gets (contractors: find your next contract; suppliers: get discovered; and so on).

**Automated check** (Playwright, desktop 1440 and phone 375): 141 positions forward, the same 141 backward, 60 random jumps, a refresh mid-story and a resize. Zero overlapping headlines, zero ghosted or invisible clickable controls, zero cards or buttons off screen, zero sideways scroll, zero page errors, backward and jumps identical to forward.

## Refinement pass (Dec 20, 2026, second brief). Read this first; it replaces "Page order" and "How it moves" below.

The first version read as full-screen slides. This pass makes it one camera move over one building.

**Page order now:** the stage (hero, five beats, the word), then "What brings you to PMRFP?" (the sign-up section), then the live board, then the last sign-up line.

**The stage.** One screen stays put while the page scrolls under it for about 5 screens (was 6). One number, `--p`, runs 0 to 7 with the scroll (CSS scroll timeline on a registered property). Everything reads it, so nothing is timed separately and nothing takes over the wheel.

| p | Beat | What the camera does | What is on screen | Button |
|---|---|---|---|---|
| 0 | Hero | Day plate, still | Headline, three ways in (tenders, directory, post), live counts | Find opportunities |
| 0.4 to 1.5 | Need | Slow push in. Mint wireframe draws over the building, line by line. Six systems light up (roof, HVAC, glazing, masonry, electrical, grounds) | Each lit system is a real trade with its open-tender count, linked to that trade on the board | Post a project |
| 1.5 to 2.5 | RFP | Push continues, then through the facade | Up to three real open tenders fly out of the building into a tilted deck | Post an RFP free |
| 2.5 to 3.5 | Bids | Match cut: we arrive on the roof with the crew | The lead tender, with up to three real directory businesses connecting to it by line (same trade first) | Find work to bid |
| 3.5 to 4.5 | Work | Push past the crew to the technician at the unit (the one moving clip) | Copy only | Compare bids free |
| 4.5 to 5.5 | Reputation | Pull all the way back out to the opening view, now at dusk with the lights on | A real contract winner page: name, dollars, awards | See who wins contracts |
| 5.5 to 7 | CONNECTED | The dusk plate shows only through giant letters that pan across; the ten audiences run under them; then the camera goes through a letter and the whole building is back | "An entire industry, on one board." | See open tenders |

A five-step rail (Need, RFP, Bids, Work, Reputation) tracks where you are. "Skip to open tenders" is always there. The header with search, sign in and Join free never leaves.

**The sign-up section** groups ten audiences into three sides (they need work done, they do the work, they supply it). Every door is a page or sign-up path that exists today. Sign-up links carry the role and the place to return to (`?role=...&next=...`), which the existing sign-up already honours.

**Tracking.** No new event names were added, because the live table refuses new names until Dev runs SQL. The existing events already cover the list: `signup_started`, `signup_step` (role), `signup_completed`, `onboarding_completed`, `rfp_posted`, `respond_to_job`, `checkout_completed`. What is missing is "came from home-v2"; that needs one new field or event and Dev.

**Fallback.** No scroll timelines (Safari, Firefox today) or reduced motion on: the same beats as plain stacked sections with still pictures, the same buttons, no video.

**Weight on first view:** four pictures (about 0.7 MB) and one clip (0.4 MB). Five unused files from the first version were removed.

**Honest gaps.** The footage inside the letters is a still with a camera move, not a clip (a dusk clip is about 35 Higgsfield credits). Homeowners point at `/quote-check`, which is a small unlinked test. Distributors share the supplier directory. Not run: real data, signed in, Safari and Firefox, a slow phone, page speed numbers.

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
