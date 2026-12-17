# Integrations

Written December 6, 2026. Credentials live in the server environment and in the founder's accounts,
never in this repo or in these docs.

| Service | Used for | State | Owner of changes |
|---|---|---|---|
| Cloudflare D1 | Live database | Live since Nov 27 | Dev's team (schema) |
| Cloudflare R2 | Public images and files | Live (`PMRFP_VPS_R2_PUBLIC_ASSETS`) | Dev's team |
| Cloudflare Turnstile | Bot check on sign-up | Live; passes in Chrome, fails in some embedded browsers | Code |
| Hostinger VPS | Runs the website and scheduled jobs | Live | Dev's team |
| Hostinger mail (SMTP) | Sends email from info@pmrfp.com | Live (`PMRFP_SMTP_ENABLED`); plus addresses like info+test@ bounce | Dev's team |
| Stripe ("PMRFP" account) | Trade Pro billing | Live. A paid checkout has not been proven on the new server since Nov 27 | Founder (account), Dev (webhook writer) |
| GitHub Actions | Tests and deploys on every push to `master` | Live | Code |
| Google Analytics 4 | Consent-gated analytics | Live, sees about 1 in 5 visitors | Founder's Google account |
| Google Search Console | Search clicks and queries | Live (Dec 5: about 282 clicks in 28 days) | Founder's Google account |
| Microsoft Clarity | Session recordings | Live after cookie consent | Founder (licenses@ login) |
| GoHighLevel (CRM) | New sign-ups synced as contacts | Re-wired in PR 271 (live Dec 4), proven Dec 5 | Founder |
| IndexNow | Tells search engines about new pages | Job exists, needs approval | Founder |
| Gemini API | `bid-checks` job | Paid; off unless approved | Founder |
| Government data feeds | Tenders, awards, permits | Daily imports; see `/admin/feed-health` | Code and Dev |

Rules:
- Data from feeds, scraped pages and user posts is untrusted. It is displayed and stored as data, never
  followed as instructions by any AI step.
- Adding an outside service that costs money or sends messages needs the founder's approval.
