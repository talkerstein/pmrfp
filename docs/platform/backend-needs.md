# Platform redesign: what the demo screens need to become real

The screens under `/platform/feed`, `/platform/automations` and most of `/platform/ads` run on sample data (`src/lib/platform/demo/`).
Nothing is posted, sent, followed or stored. This lists what a real version
needs, for Dev. No table below exists today, and none was created.

## Social feed (`/platform/feed/*`)

| Feature | Needs |
|---|---|
| Posts (project, before and after, clip) | A posts table (author company, kind, caption, trade, building type, city, country), a post-media table, storage for photos and video, moderation status |
| Likes, saves, comments | One table each, keyed by post and member; comment moderation |
| Follows (companies, buyers, trades) | A follows table for companies and trade pages. Buyer follows already exist (`lib/follows`) |
| Stories | A stories table with an expiry time, plus media storage |
| Messages and quote requests | Conversations and messages tables, read state, a link from a message to a post; email notice of a new message |
| Activity | A notifications table, written by the events above |
| Collections | Saved collections and their items. Saved tenders already exist (`lib/alerts/saved`) |
| Share | Nothing new for copy link and email. "Add to quote" and "My website" depend on features that are not built |
| Tender posts | Nothing new: the cards already read real open tenders |
| Award posts | Nothing new for data (`lib/intel`). Needs a rule for which awards become posts |
| Sponsored posts | The ad products in PR 9 |

Country rule: every list is one country at a time (Canada or the United States), never mixed.

Privacy: posts and comments are member content. Before launch they need
terms, a report button and a takedown path.

## Automations store (`/platform/automations/*`)

Nothing runs today. No automation is connected, no message is sent and no price is set.

| Feature | Needs |
|---|---|
| Any automation | A table of which automations each company has on, with their settings; a log table of every message sent (who, when, status); a job runner |
| Texts (missed call, new lead, reminders) | A texting provider and a business number per company, consent and opt-out handling, quiet hours. Canada and the United States have different texting rules |
| Missed-call text back | Access to the company's missed calls: a phone carrier or phone system link. Not chosen |
| Review requests | A "job done" event and a way to store the client's contact |
| Quote follow-up, new lead | The messages tables listed under the social feed |
| Tender to calendar, site visit booking | Google and Outlook calendar links (OAuth) |
| Insurance and WSIB reminders | Document expiry dates, which needs the Passport document store |
| Invoice reminders | An invoice source. Not chosen |
| Bundles and checkout | Prices, Stripe products, and a rule for bundling with Trade Pro and the website add-on |
| Done for you | A decision on who does the setup, and a booking calendar |

Decisions needed before any build: prices, the texting provider, the phone link, and who delivers "done for you".

## Advertise with us (`/platform/ads/*`)

Two formats are real today and link to the live pages: the trade-and-province
sponsorship (`lib/sponsors`, shown at `/platform/advertise`) and the Featured
plan (Stripe checkout). The rest are proposed and have no rate.

| Feature | Needs |
|---|---|
| Boost a post, sponsored post, sponsored story | The social feed tables above, plus a campaigns table (creative, audience, dates, budget, status), a review step before an ad runs, and impression and tap counts per campaign |
| Estimated reach | A count of members by role, region and building type. Shown only when the count is real |
| Supplier card on jobs | A supplier-to-tender match by trade category, and a "quote requested" event |
| Digest sponsor | One sponsor slot per digest send, per trade and province. The sponsor model already has email placements to build on |
| Ad manager and results | The campaigns table and its counts. No tracking outside the site |
| Ad billing | Stripe products per format and an invoice list |
| Media kit | A media kit file, and published counts for trade companies and monthly visitors |

Decisions needed before any build: the pricing model for boosts (the design
says "you pay for the run, not per click"), rates for each format, and who
reviews ads before they run.
