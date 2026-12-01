# Taxonomy used by registration

Date: 2026-11-29.

## What exists and is reused

| Table | Columns | Used for |
|---|---|---|
| `trade_categories` | id, name, slug, parent_id, sort_order, active | Sign-up trade chips, onboarding categories, directory filters, lead email "Trades" or "Product categories" |
| `regions` | id, name, slug, province, parent_id, sort_order | Onboarding regions, lead email "Service regions" or "Sales markets" |
| `organization_categories` / `organization_regions` | organization_id + category or region id | The account's real choices, written at onboarding |

This branch adds no new category or region. The lead email reads the names from these tables, in `sort_order` then name order, so the admin sees the same words as the directory.
Slugs and ids are unchanged, so existing listings, filters and links keep working.

## Roles and wording

| `primary_role` | Kind | Email label | Category wording | Region wording |
|---|---|---|---|---|
| `trade` | Listing | Trade contractor | Trades | Service regions |
| `supplier` | Listing | Supplier | Product categories | Sales markets |
| `property_manager` | Buyer | Property manager, or General contractor (builder), or Landlord | (not shown) | (not shown) |
| `real_estate_agent` | Buyer | Real estate agent | (not shown) | (not shown) |
| `visitor`, `talent` (job seeker), `public_buyer`, admins | Not a lead | No email | | |

A supplier is never described with installer wording, so "Product categories" and "Sales markets" replace "Trades" and "Service regions".

## Known gaps (in `BACKLOG.md`)

1. **Suppliers share the trade list.** A plumbing supplier picks "Plumbing", the same as a plumber. The spec asks for a supplier product family and model (for example, distributor or manufacturer of water heaters). That needs a separate supplier taxonomy plus a column. A draft is in `proposals/`.
2. **No primary category.** An account with four trades has no "main" one, so the subject line shows the first by sort order plus "+3". A `primary_category_id` column would fix it (draft in `proposals/`).
3. **No objective.** Why the person joined (find work, find suppliers, hire, post tenders) has no storage. The email says "Not collected yet".
4. **No position.** The person's job title (owner, estimator, PM) has no storage.

## Rules for changing the taxonomy

- Add, never rename or reuse a slug. Old slugs are in links, saved searches and partner widgets.
- Mark a retired category `active = false` instead of deleting it.
- Any new table or column goes through Dev (D1 is changed by hand on the server) with the grants that `AGENTS.md` requires.
