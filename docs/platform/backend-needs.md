# Platform redesign: what the demo screens need to become real

The screens under `/platform/feed` run on sample data (`src/lib/platform/demo/feed.ts`).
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
